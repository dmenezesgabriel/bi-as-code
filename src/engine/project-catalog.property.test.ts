import fc from "fast-check";
import { afterEach, describe, expect, it } from "vitest";
import { makeCatalog, settle } from "../../test/lib/project-catalog.js";
import { cleanupProjects } from "../../test/lib/temp-project.js";

afterEach(() => {
  cleanupProjects();
});

async function assertContained(
  arbitrary: fc.Arbitrary<string>,
  listed: ReadonlySet<string>,
  read: (candidate: string) => Promise<string>,
  values: ReadonlyMap<string, string> = new Map(),
  numRuns = 25,
): Promise<void> {
  await fc.assert(
    fc.asyncProperty(arbitrary, async (candidate) => {
      const outcome = await settle(() => read(candidate));
      if (listed.has(candidate)) {
        expect(outcome.ok).toBe(true);
        if (!outcome.ok) return;
        expect(outcome.value).not.toContain("SECRET");
        const value = values.get(candidate);
        if (value !== undefined) expect(outcome.value).toBe(value);
        return;
      }
      expect(outcome.ok).toBe(false);
      if (!outcome.ok) {
        expect(outcome.message).toContain(JSON.stringify(candidate));
        expect(outcome.message).not.toContain("SECRET");
      }
    }),
    { numRuns },
  );
}

const segment = fc.constantFrom(
  "",
  ".",
  "..",
  "%2e%2e",
  "..%2Fsecret",
  "a",
  "index",
  "weekly",
  "secret",
  "nested",
);

const route = fc
  .array(segment, { maxLength: 4 })
  .map((parts) => `/${parts.join("/")}`);

const querySegment = fc.constantFrom(
  "",
  ".",
  "..",
  "%2e%2e",
  "..%2Fsecret",
  "queries",
  "known",
  "secret",
  "known.sql",
);

const queryName = fc
  .array(querySegment, { maxLength: 4 })
  .map((parts) => parts.join("/"));

const sourceSegment = fc.constantFrom(
  "",
  ".",
  "..",
  "%2e%2e",
  "..%2Fsecret",
  "data",
  "known",
  "known_source",
  "known.csv",
  "secret",
  "secret.csv",
);

const sourceName = fc
  .array(sourceSegment, { maxLength: 4 })
  .map((parts) => parts.join("/"));

describe("project catalog page containment", () => {
  it("resolves exactly the listed routes and never reads outside pages/", async () => {
    const catalog = makeCatalog({
      "pages/index.md": "# Home\n",
      "pages/a.md": "# A\n",
      "pages/weekly.md": "# Weekly\n",
      "secret.md": "SECRET\n",
    });
    const expected = new Map([
      ["/", "# Home\n"],
      ["/a", "# A\n"],
      ["/weekly", "# Weekly\n"],
    ]);

    await assertContained(
      route,
      new Set(expected.keys()),
      (candidate) => catalog.readPage(candidate),
      expected,
      30,
    );
  });
});

describe("project catalog source containment", () => {
  it("resolves exactly listed source names and never reads outside data/", async () => {
    const catalog = makeCatalog({
      "biac.config.ts": `export default {
        sql: { known: "data/known.csv" },
        sources: { known_source: { url: "https://example.com/a.duckdb" } }
      };\n`,
      "data/known.csv": "a\n1\n",
      "secret.csv": "SECRET\n",
    });
    const expectedSources = new Set([
      "known",
      "known_source",
      "data/known.csv",
    ]);

    await assertContained(sourceName, expectedSources, (candidate) =>
      catalog.readSource(candidate),
    );
  });
});

describe("project catalog query containment", () => {
  it("resolves exactly listed query names and never reads outside queries/", async () => {
    const catalog = makeCatalog({
      "pages/index.md": "# Home\n\n```sql known\nselect 1 as n\n```\n",
      "queries/known.sql": "select 'known' as who\n",
      "secret.sql": "SECRET\n",
    });
    const expected = new Map([
      ["known", "select 1 as n"],
      ["/queries/known", "select 'known' as who\n"],
    ]);

    await assertContained(
      queryName,
      new Set(expected.keys()),
      (candidate) => catalog.readQuery(candidate),
      expected,
    );
  });
});
