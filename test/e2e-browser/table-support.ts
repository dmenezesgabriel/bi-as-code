import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Locator, Page } from "@playwright/test";

/**
 * Clicks a table's Download CSV button and returns the saved file's name and
 * lines. The BOM stays on the first line; CSV rows end in `\r\n`.
 *
 * @example
 * const { filename, lines } = await downloadCsv(page, table);
 */
export async function downloadCsv(
  page: Page,
  table: Locator,
): Promise<{ filename: string; lines: string[] }> {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    table.getByRole("button", { name: "Download CSV" }).click(),
  ]);
  const text = readFileSync(await download.path(), "utf8");
  return { filename: download.suggestedFilename(), lines: text.split("\r\n") };
}

/**
 * The `order_date` column of the shipped fixture, read back rather than
 * hardcoded: the generator anchors the quarter to the regen week, so
 * absolute-range assertions derive their window from the data itself.
 */
export function readOrderDates(projectDir: string): string[] {
  const csv = readFileSync(join(projectDir, "data/orders.csv"), "utf8");
  const lines = csv.trim().split("\n");
  const column = lines[0]!.split(",").indexOf("order_date");
  return lines.slice(1).map((line) => line.split(",")[column]!);
}

/** Local-date ISO arithmetic — the same form `type="date"` fields hold. */
export function addDaysIso(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00`);
  date.setDate(date.getDate() + days);
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${m}-${d}`;
}
