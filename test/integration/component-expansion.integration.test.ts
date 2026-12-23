import { createProcessor } from "@mdx-js/mdx";
import fc from "fast-check";
import type { Nodes, Root } from "mdast";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { walkNodes } from "../lib/mdast-nodes.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { ComponentAttributes } from "../../src/engine/component-attribute-schema.js";
import {
  expandComponent,
  type ComponentCallSite,
} from "../../src/engine/component-expansion.js";

/**
 * Expansion's SQL positions, proved by the engine that runs them: a value a
 * component puts into a single-quoted literal comes back as exactly the text
 * the call site passed — whatever it holds — and one put into a
 * double-quoted identifier names exactly that. An `E'…'` escape string is the
 * same promise with one more escape: its backslashes double too. A position
 * that cannot hold a value refuses the compile instead, so the invariant over
 * arbitrary strings is "exact or refused, never wrong SQL".
 */

const processor = createProcessor({ format: "mdx" });

/** One declared string attribute, required, as a call site passes it. */
const DECLARED: ComponentAttributes = {
  v: { type: "string", required: true },
};

/**
 * Arbitrary text, in graphemes: a project file is UTF-8, so a value the
 * author can write is a sequence of whole characters.
 */
const text = fc.string({ unit: "grapheme", maxLength: 24 });

/**
 * A real DuckDB for the assertions. The engine's node build answers the same
 * way the browser's does, which is what makes it the judge of a quote rule;
 * this test opens it directly because the engine may not import the browser
 * package's fixture.
 */
interface RowEngine {
  rows(sql: string): Record<string, unknown>[];
  firstColumn(sql: string): string;
  close(): void;
}

const require = createRequire(join(process.cwd(), "package.json"));

async function openEngine(): Promise<RowEngine> {
  const dist = dirname(
    require.resolve("@duckdb/duckdb-wasm/dist/duckdb-node-blocking.cjs"),
  );

  const duckdb = require(join(dist, "duckdb-node-blocking.cjs"));
  const engine = await duckdb.createDuckDB(
    {
      mvp: { mainModule: join(dist, "duckdb-mvp.wasm") },
      eh: { mainModule: join(dist, "duckdb-eh.wasm") },
    },
    new duckdb.VoidLogger(),
    duckdb.NODE_RUNTIME,
  );
  await engine.instantiate();
  engine.open({ query: {} });
  const connection = engine.connect();
  return {
    rows: (sql: string) =>
      connection
        .query(sql)
        .toArray()
        .map((row: { toJSON(): Record<string, unknown> }) => row.toJSON()),
    // A column called `__proto__` sets a prototype rather than a key in the
    // row's JSON, so the name is read from the statement's schema instead.
    firstColumn: (sql: string) =>
      connection.query(sql).schema.fields[0]?.name ?? "",
    close: () => connection.close(),
  };
}

let db: RowEngine;

beforeAll(async () => {
  db = await openEngine();
});

afterAll(() => {
  db.close();
});

/** What expanding the body's one sql fence produced, or why it stopped. */
type Expanded =
  | { readonly ok: true; readonly sql: string }
  | { readonly ok: false; readonly reason: string };

function expansionOf(source: string, value: string): Expanded {
  const body = processor.parse(source) as Root;
  const callSite: ComponentCallSite = {
    tag: "KpiCard",
    ordinal: 1,
    values: { v: value },
    file: "components/KpiCard.md",
    fail: (message: string): never => {
      throw new Error(message);
    },
  };
  try {
    expandComponent(body, DECLARED, callSite);
    return { ok: true, sql: fenceValue(body) };
  } catch (error) {
    return { ok: false, reason: (error as Error).message };
  }
}

function fenceValue(tree: Nodes): string {
  let value = "";
  walkNodes(tree, (node) => {
    if (node.type === "code" && node.lang === "sql") value = node.value;
  });
  return value;
}

/** The one column name of the single row `sql` answers. */
function columnName(sql: string): string {
  return db.firstColumn(sql);
}

/**
 * The property one fence template owes: every value it writes comes back
 * exactly from real DuckDB, or the compile refuses the value instead.
 */
function holdsExactly(
  template: string,
  expected: (value: string) => string,
  numRuns: number,
): void {
  fc.assert(
    fc.property(text, (value) => {
      const expanded = expansionOf(template, value);
      if (!expanded.ok) return;

      expect(db.rows(expanded.sql)).toEqual([{ v: expected(value) }]);
    }),
    { numRuns },
  );
}

describe("a value a component writes into sql", () => {
  it("comes back exactly as written inside a single-quoted literal", () => {
    holdsExactly("```sql rows\nselect '{{$v}}' as v\n```\n", (v) => v, 40);
  });

  it("names exactly itself inside a double-quoted identifier", () => {
    fc.assert(
      fc.property(text, (value) => {
        const expanded = expansionOf(
          '```sql rows\nselect 1 as "{{$v}}"\n```\n',
          value,
        );
        if (!expanded.ok) return;

        expect(columnName(expanded.sql)).toBe(value);
      }),
      { numRuns: 40 },
    );
  });

  it("names a column that shadows an object prototype key", () => {
    const expanded = expansionOf(
      '```sql rows\nselect 1 as "{{$v}}"\n```\n',
      "__proto__",
    );

    expect(expanded.ok && columnName(expanded.sql)).toBe("__proto__");
  });

  it("comes back exactly inside a dollar-quoted string", () => {
    holdsExactly(
      "```sql rows\nselect $$ {{$v}} $$ as v\n```\n",
      (value) => ` ${value} `,
      20,
    );
  });

  it("comes back exactly inside an escape string", () => {
    holdsExactly("```sql rows\nselect E'{{$v}}' as v\n```\n", (v) => v, 40);
  });

  it("keeps a backslash and a quote from ending an escape string", () => {
    const value = "a\\'; drop";
    const expanded = expansionOf(
      "```sql rows\nselect E'{{$v}}' as v\n```\n",
      value,
    );

    expect(expanded.ok && db.rows(expanded.sql)).toEqual([{ v: value }]);
  });

  it("stays the SQL it was written as outside any literal", () => {
    const expanded = expansionOf(
      "```sql rows\nselect {{$v}} as v from (select 7 as total)\n```\n",
      "total",
    );

    expect(expanded.ok && db.rows(expanded.sql)).toEqual([{ v: 7 }]);
  });

  it("is refused only for a value the position genuinely cannot hold", () => {
    const refused = [
      expansionOf("```sql rows\nselect $$ {{$v}} $$ as v\n```\n", "a$$b").ok,
      expansionOf("```sql rows\nselect '{{$v}}' as v\n```\n", "a\u0000b").ok,
      expansionOf('```sql rows\nselect 1 as "{{$v}}"\n```\n', "").ok,
    ];
    const kept = ["O'Brien", "it's a 'quote'", "a\nb", "$$", "a$q$b"].map(
      (value) => expansionOf('```sql rows\nselect "{{$v}}"\n```\n', value).ok,
    );

    expect(refused).toEqual([false, false, false]);
    expect(kept).toEqual([true, true, true, true, true]);
  });
});
