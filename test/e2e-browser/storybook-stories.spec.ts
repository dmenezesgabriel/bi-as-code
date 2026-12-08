import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";

/* eslint-disable sonarjs/no-empty-collection -- KNOWN_NOISE and
 * INTENTIONAL_ERROR_STATE_STORIES are allowlists that start empty by
 * design: entries appear only when real noise or an error-state story
 * is observed, and the comments on each demand a dated justification. */

// Regression guard for every colocated story: a component whose render or
// play function throws (a provider a story forgot to wrap itself in, an
// uncaught promise rejection, a React error boundary) always lands on the
// console even when the story's own UI looks "fine" at a glance. The sweep
// visits every story's iframe so a failure is attributed to its story id.
const STORYBOOK_URL = process.env.BIAC_STORYBOOK_URL ?? "http://localhost:6175";

interface StoryIndexEntry {
  id: string;
  type?: string;
}

// One entry in `window.__STORYBOOK_PREVIEW__.storyRenders` — see
// collectStoryConsoleErrors for what the phases mean to this sweep.
interface PreviewStoryRender {
  id: string;
  phase?: string;
}

// Console errors that are framework noise rather than component bugs —
// each entry needs a comment naming the day it was observed and what fires
// it, or the allowlist quietly masks a real regression.
const KNOWN_NOISE: RegExp[] = [];

// Stories that deliberately exercise an error path — Chrome logs a console
// error for the failed condition itself (independent of whether the
// component handled it correctly), so excluding by id keeps that expected
// noise from masking a real, *unintended* error on some other story.
const INTENTIONAL_ERROR_STATE_STORIES = new Set<string>();

// A story's goto → finished takes ~2s warm; the ceiling has to cover a cold
// vite compile plus a play chaining several 4s findBy waits (asyncUtilTimeout
// in .storybook/preview.tsx), so it must outlast a play's slowest legitimate
// run rather than reporting "never reached terminal" over a real error still
// in flight. It doubles as the suite's per-story pacing.
const PER_STORY_BUDGET_MS = 30_000;

// The sweep is two files' worth of read-only work against one shared
// Storybook, so it is sharded: each shard is a plain Playwright test, which
// is what lets both workers of the tier pick one up. Ten and five keep a
// shard near a minute while leaving the index cheap to fetch per shard.
const STORY_SHARDS = 10;
const DOCS_SHARDS = 5;

/**
 * The shard's share of `items`, by position: every shard grows with the
 * catalogue, so no count is written down that a new story would invalidate.
 *
 * @example
 * shardOf(["a", "b", "c", "d"], 2, 1); // ["b", "d"]
 */
function shardOf<T>(items: readonly T[], shards: number, index: number): T[] {
  return items.filter((_, position) => position % shards === index);
}

// Tests in one file run in a single worker by default; the story and docs
// shards are independent, read-only visits, so they may fill both workers.
test.describe.configure({ mode: "parallel" });

/**
 * Visit one story's iframe and collect every unexpected console error or
 * uncaught exception from navigation until the story's render reaches a
 * terminal phase — so play-function failures count.
 *
 * The render loop lives on `window.__STORYBOOK_PREVIEW__.storyRenders`
 * (one entry per render, `id` is the story id, `phase` walks
 * preparing → … → playing → completing → completed → afterEach → finished).
 * A play failure reaches the console via renderException's logger.error while
 * the phase is still heading to "finished", so waiting for the terminal phase
 * keeps the listeners attached through the play — the readiness signal the
 * rest of the assertion is built on.
 */
async function collectStoryConsoleErrors(
  page: Page,
  id: string,
): Promise<string[]> {
  return collectConsoleErrorsDuring(page, (messages) =>
    visitStory(page, id, messages),
  );
}

/** Every unexpected console error or uncaught exception `visit` provokes. */
async function collectConsoleErrorsDuring(
  page: Page,
  visit: (messages: string[]) => Promise<void>,
): Promise<string[]> {
  const messages: string[] = [];
  const onConsole = (msg: { type(): string; text(): string }): void => {
    if (
      msg.type() === "error" &&
      !KNOWN_NOISE.some((noise) => noise.test(msg.text()))
    ) {
      messages.push(msg.text());
    }
  };
  const onPageError = (err: Error): void => {
    messages.push(err.message);
  };
  page.on("console", onConsole);
  page.on("pageerror", onPageError);
  await visit(messages);
  page.off("console", onConsole);
  page.off("pageerror", onPageError);
  return messages;
}

async function visitStory(
  page: Page,
  id: string,
  messages: string[],
): Promise<void> {
  await page.goto(`${STORYBOOK_URL}/iframe.html?id=${id}&viewMode=story`);
  try {
    await page.waitForFunction(
      (storyId) => {
        const renders = (
          globalThis as typeof globalThis & {
            __STORYBOOK_PREVIEW__?: {
              storyRenders?: PreviewStoryRender[];
            };
          }
        ).__STORYBOOK_PREVIEW__?.storyRenders;
        const phase = renders?.find((r) => r.id === storyId)?.phase;
        return phase === "finished" || phase === "aborted";
      },
      id,
      { timeout: PER_STORY_BUDGET_MS },
    );
  } catch {
    messages.push(
      `render never reached a terminal phase within ${PER_STORY_BUDGET_MS}ms`,
    );
  }
}

/**
 * Visit one MDX docs page's iframe until its content has rendered. Docs pages
 * have no render phase to wait on: addon-docs mounts `.sbdocs-content` once
 * the MDX module and every story it imports resolved, so a broken import
 * never draws it. A canvas with `inline: false` is a nested story iframe, and
 * its console reaches this page too.
 */
async function visitDocsPage(
  page: Page,
  id: string,
  messages: string[],
): Promise<void> {
  await page.goto(`${STORYBOOK_URL}/iframe.html?id=${id}&viewMode=docs`);
  try {
    await page
      .locator(".sbdocs-content h1")
      .first()
      .waitFor({ timeout: PER_STORY_BUDGET_MS });
  } catch {
    messages.push(
      `docs content never rendered within ${PER_STORY_BUDGET_MS}ms`,
    );
  }
  const rawTableRows = await countRawTablePipeParagraphs(page);
  if (rawTableRows > 0) {
    messages.push(`raw GFM table pipes in ${rawTableRows} paragraph(s)`);
  }
}

/**
 * Redirect the story iframes a docs page embeds to the same URL with
 * `embed=true`, which is how Storybook is told not to autoplay them (the
 * frame must see the flag in its own `location`, so the request is redirected
 * rather than rewritten). The plays of up to sixteen sibling frames otherwise
 * run at once, and under that contention a typed value, a focus or a popup
 * count misses its assertion at random — a failure of the crowd, not of a
 * story, which the per-story sweep already runs one at a time.
 */
async function skipPlaysInEmbeddedStoryFrames(page: Page): Promise<void> {
  await page.route(
    (url) =>
      url.pathname.endsWith("/iframe.html") &&
      url.searchParams.get("viewMode") === "story",
    (route) => {
      const url = new URL(route.request().url());
      if (url.searchParams.get("embed") === "true") return route.fallback();
      url.searchParams.set("embed", "true");
      return route.fulfill({
        status: 302,
        headers: { location: url.toString() },
      });
    },
  );
}

/**
 * Paragraphs on a docs page that are a Markdown table row printed as text.
 * MDX has no GFM tables unless addon-docs is handed `remark-gfm`; without
 * it a `| a | b |` table lands in a `<p>` instead of a `<table>`.
 */
async function countRawTablePipeParagraphs(page: Page): Promise<number> {
  return page
    .locator(".sbdocs-content p")
    .evaluateAll(
      (paragraphs) =>
        paragraphs.filter((paragraph) =>
          /^\|.*\|/.test((paragraph.textContent ?? "").trim()),
        ).length,
    );
}

/** The index entries of one `type`, by id. */
async function indexEntryIds(
  request: APIRequestContext,
  type: "story" | "docs",
): Promise<string[]> {
  const indexResponse = await request.get(`${STORYBOOK_URL}/index.json`);
  expect(indexResponse.ok()).toBe(true);
  const index = (await indexResponse.json()) as {
    entries: Record<string, StoryIndexEntry>;
  };
  return Object.values(index.entries)
    .filter((entry) => (entry.type ?? "story") === type)
    .map((entry) => entry.id);
}

/**
 * localStorage AND sessionStorage would survive page.goto inside one context,
 * and real plays write both (theme lives in localStorage, the sidebar's
 * desktop-open flag in sessionStorage) — a story that toggles a persisted
 * preference would end with state that changes how the next story renders. A
 * standalone visit starts on empty storage; clearing on every navigation
 * keeps the sweep equivalent to it.
 */
async function clearStoredPreferences(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });
}

/** Sweeps every id and returns one failure line per story that logged an error. */
async function sweepStories(
  page: Page,
  ids: readonly string[],
): Promise<string[]> {
  const failures: string[] = [];
  for (const id of ids) {
    if (INTENTIONAL_ERROR_STATE_STORIES.has(id)) continue;
    const messages = await collectStoryConsoleErrors(page, id);
    if (messages.length > 0) failures.push(`${id}: ${messages.join(" | ")}`);
  }
  return failures;
}

test.describe("storybook stories", () => {
  for (let shard = 0; shard < STORY_SHARDS; shard++) {
    test(`every story in shard ${shard + 1}/${STORY_SHARDS} renders without an unexpected console error or uncaught exception`, async ({
      page,
      request,
    }) => {
      const ids = shardOf(
        await indexEntryIds(request, "story"),
        STORY_SHARDS,
        shard,
      );
      expect(ids.length).toBeGreaterThan(0);
      // Each shard's budget grows with its own story count rather than the
      // fixed per-test timeout.
      test.setTimeout(30_000 + ids.length * PER_STORY_BUDGET_MS);

      await clearStoredPreferences(page);
      expect(await sweepStories(page, ids)).toEqual([]);
    });
  }

  for (let shard = 0; shard < DOCS_SHARDS; shard++) {
    test(`every MDX docs page in shard ${shard + 1}/${DOCS_SHARDS} renders without an unexpected console error or uncaught exception`, async ({
      page,
      request,
    }) => {
      const ids = shardOf(
        await indexEntryIds(request, "docs"),
        DOCS_SHARDS,
        shard,
      );
      expect(ids.length).toBeGreaterThan(0);
      test.setTimeout(30_000 + ids.length * PER_STORY_BUDGET_MS);

      await clearStoredPreferences(page);
      await skipPlaysInEmbeddedStoryFrames(page);
      const failures: string[] = [];
      for (const id of ids) {
        const messages = await collectConsoleErrorsDuring(page, (sink) =>
          visitDocsPage(page, id, sink),
        );
        if (messages.length > 0)
          failures.push(`${id}: ${messages.join(" | ")}`);
      }
      expect(failures).toEqual([]);
    });
  }
});
