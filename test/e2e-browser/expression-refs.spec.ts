import {
  collectConsoleErrors,
  expect,
  firstRowCells,
  resultTables,
  test,
} from "./dev-server.fixture.js";

/**
 * A widget's `data` written as an MDX expression is read by the compile, not
 * by the browser: the page module carries the string a string ref would
 * carry, so the three tables on `pages/expression-refs.md` render without a
 * `ReferenceError` — the fence the page declares, the `queries/` file the
 * expression names, and the same file named as a string.
 */
test("a data expression renders its rows like the string form", async ({
  page,
  biacDev,
}) => {
  const errors = collectConsoleErrors(page);
  await page.goto(`${biacDev.url}expression-refs`);

  const tables = resultTables(page);
  await expect(tables).toHaveCount(3);
  // The page's own fence, named with an expression.
  expect(await firstRowCells(tables.nth(0))).toEqual(["West", "140"]);
  // The queries/ file, named with an expression, beside the same file named
  // as a string: one file, two spellings, one set of rows.
  expect(await firstRowCells(tables.nth(1))).toEqual(["West", "140", "6,100"]);
  expect(await firstRowCells(tables.nth(2))).toEqual(
    await firstRowCells(tables.nth(1)),
  );
  expect(errors).toEqual([]);
});
