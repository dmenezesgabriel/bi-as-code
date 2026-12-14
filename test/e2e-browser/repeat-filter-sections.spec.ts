import type { Locator, Page } from "@playwright/test";
import {
  collectConsoleErrors,
  expect,
  resultTables,
  test,
  urlParam,
} from "./dev-server.fixture.js";

/**
 * The `<Repeat>` over a filter's values, driven as a reader does on
 * nested/allocation: each picked channel gets its own labelled section over
 * its own one-row table, clearing the picks leaves no section and brings the
 * `<If>` notice back, and a URL-seeded reload paints the sections without a
 * click — never the unfiltered table first.
 */

const PICKED = ["Direct", "Partner"] as const;

/** The repeat's sections: one per picked value, named by its label. */
function sections(page: Page) {
  return page.getByRole("region");
}

/** The notice `<If filter="channel" condition="no_value">` shows. */
function pickNotice(page: Page) {
  return page.getByRole("note").filter({ hasText: "Pick a channel" });
}

/** Opens nested/allocation and returns its Channel field once its options load. */
async function openAllocation(page: Page, url: string): Promise<Locator> {
  await page.goto(url);
  const channel = page.getByRole("combobox", { name: "Channel" });
  await expect(channel).toBeEnabled();
  return channel;
}

/** Picks `names` in the Channel multi-select, returning the field with the popup dismissed. */
async function pickChannels(
  page: Page,
  channel: Locator,
  names: readonly string[],
): Promise<Locator> {
  await channel.click();
  for (const name of names) {
    await page.getByRole("option", { name }).click();
  }
  // Escape must land on the field input: a document-level press can fall
  // between the popup's focus targets while the pick re-renders.
  await channel.press("Escape");
  return channel;
}

/** One state the page painted: the repeat's sections and the live tables' rows. */
interface Paint {
  readonly sections: number;
  readonly rows: number;
}

/**
 * Records every state the page paints, one entry per DOM mutation batch —
 * how many repeat sections exist and how many live table rows are on screen
 * — so a seeded reload can prove it never drew rows before the sections.
 *
 * @example
 * await recordPaints(page);
 * await page.goto(url);
 * const paints = await readPaints(page);
 */
async function recordPaints(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const paints: Paint[] = [];
    (window as unknown as { __paints: Paint[] }).__paints = paints;
    const record = () => {
      paints.push({
        sections: document.querySelectorAll("section[aria-labelledby]").length,
        rows: document.querySelectorAll("table:has(th button) tbody tr").length,
      });
    };
    new MutationObserver(record).observe(document, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  });
}

/** The states `recordPaints` collected. */
async function readPaints(page: Page): Promise<Paint[]> {
  return page.evaluate(
    () => (window as unknown as { __paints: Paint[] }).__paints,
  );
}

test("each picked channel gets its own section, and clearing removes them", async ({
  page,
  biacDev,
}) => {
  test.slow();
  const errors = collectConsoleErrors(page);
  const channel = await openAllocation(page, `${biacDev.url}nested/allocation`);

  // At rest the page is the whole mix under the notice that explains it.
  await expect(sections(page)).toHaveCount(0);
  await expect(pickNotice(page)).toBeVisible();
  await expect(resultTables(page).locator("tbody tr")).toHaveCount(3);

  await pickChannels(page, channel, PICKED);
  expect(urlParam(page, "channel")).toBe(JSON.stringify(PICKED));

  const direct = page.getByRole("region", { name: "Direct" });
  const partner = page.getByRole("region", { name: "Partner" });
  await expect(sections(page)).toHaveCount(2);
  await expect(direct.locator("tbody tr")).toHaveCount(1);
  await expect(direct).toContainText("Direct");
  await expect(direct).not.toContainText("Partner");
  await expect(partner.locator("tbody tr")).toHaveCount(1);
  await expect(partner).toContainText("Partner");
  await expect(partner).not.toContainText("Direct");
  // The sections replace the whole-mix table rather than repeating it.
  await expect(resultTables(page)).toHaveCount(2);
  await expect(pickNotice(page)).toHaveCount(0);

  for (const name of PICKED) {
    await page.getByRole("button", { name: `Remove ${name}` }).click();
  }

  await expect(sections(page)).toHaveCount(0);
  await expect(pickNotice(page)).toBeVisible();
  await expect(resultTables(page).locator("tbody tr")).toHaveCount(3);
  await expect.poll(() => urlParam(page, "channel")).toBeNull();
  expect(errors).toEqual([]);
});

test("a reload of the picked channels paints their sections, never the unfiltered table", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await recordPaints(page);

  await page.goto(
    `${biacDev.url}nested/allocation/?channel=${encodeURIComponent(JSON.stringify(PICKED))}`,
  );

  await expect(sections(page)).toHaveCount(2);
  await expect(page.getByRole("region", { name: "Direct" })).toContainText(
    "Direct",
  );
  await expect(page.getByRole("region", { name: "Partner" })).toContainText(
    "Partner",
  );

  // No painted state held table rows before the sections existed: the repeat
  // reads the URL-seeded pick on the first render, not after a query.
  const paints = await readPaints(page);
  expect(paints.some((paint) => paint.sections === PICKED.length)).toBe(true);
  expect(
    paints.filter((paint) => paint.sections === 0 && paint.rows > 0),
  ).toEqual([]);
  expect(errors).toEqual([]);
});
