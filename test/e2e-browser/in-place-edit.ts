import { readFileSync, writeFileSync } from "node:fs";
import {
  PAGE_SWAP_LOGGED_PATH,
  rewriteUntilServerLogs,
} from "../lib/write-until-logged.js";
import { expect } from "./dev-server.fixture.js";
import type { Page } from "@playwright/test";

/** The window property an in-place edit must not wipe. */
const PROBE = "__probe";

/**
 * Marks the live window. A full reload discards it, so its survival is how
 * a test proves the page updated in place rather than reloading.
 *
 * @example
 * await markPageProbe(page);
 * await rewriteProjectFile({ file, log, edit: (md) => `${md}\n` });
 * await expectProbeSurvived(page);
 */
export async function markPageProbe(page: Page): Promise<void> {
  await page.evaluate((key) => {
    (window as unknown as Record<string, string>)[key] = "kept";
  }, PROBE);
}

/** Asserts the window still holds `markPageProbe`'s marker. */
export async function expectProbeSurvived(page: Page): Promise<void> {
  expect(
    await page.evaluate(
      (key) => (window as unknown as Record<string, string | undefined>)[key],
      PROBE,
    ),
  ).toBe("kept");
}

export interface RewriteProjectFileOptions {
  /** Absolute path of the file the running dev server watches. */
  readonly file: string;
  /** The server's timestamped log, e.g. `biacDevMutable.log`. */
  readonly log: () => readonly string[];
  /** The file's bytes before the write, mapped to the bytes to write. */
  readonly edit: (original: string) => string;
  /** Defaults to the page manifest — a page edit swapped in place. */
  readonly loggedPath?: string;
}

/**
 * Rewrites a project file until `biac dev` logs the write, and returns the
 * bytes it had before. The retry and timeout live here so a caller cannot
 * write a file twice and restart the update it is about to await.
 *
 * @example
 * const original = await rewriteProjectFile({
 *   file: join(projectDir, "pages/weekly-review.md"),
 *   log: biacDevMutable.log,
 *   edit: (md) => md.replace("title: Weekly review\n", "$&cards: true\n"),
 * });
 */
export async function rewriteProjectFile(
  options: RewriteProjectFileOptions,
): Promise<string> {
  const original = readFileSync(options.file, "utf8");
  await rewriteUntilServerLogs({
    rewrite: () => writeFileSync(options.file, options.edit(original)),
    log: options.log,
    loggedPath: options.loggedPath ?? PAGE_SWAP_LOGGED_PATH,
    attemptMs: 3_000,
    timeoutMs: 20_000,
  });
  return original;
}
