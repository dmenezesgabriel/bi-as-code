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

const secretCredential = fc
  .array(fc.constantFrom("A", "B", "C", "1", "2", "3"), {
    minLength: 4,
    maxLength: 16,
  })
  .map((parts) => `SEC${parts.join("")}`);

describe("project catalog URL redaction", () => {
  it("never returns a declared source's query credential in a result or error", async () => {
    await fc.assert(
      fc.asyncProperty(secretCredential, async (secret) => {
        const catalog = makeCatalog({
          "biac.config.ts": `export default {
            sql: { shared: "data/shared.csv" },
            sources: {
              shared: { url: "https://example.com/a.duckdb?X-Amz-Signature=${secret}" },
              other: { url: "https://example.com/b.duckdb?token=${secret}" }
            }
          };\n`,
          "data/shared.csv": "a\n1\n",
        });

        const listed = JSON.stringify(await catalog.listSources());
        const read = await catalog.readSource("other");
        const ambiguous = await settle(() => catalog.readSource("shared"));

        expect(listed).not.toContain(secret);
        expect(listed).toContain("https://example.com/a.duckdb?<redacted>");
        expect(listed).toContain("https://example.com/b.duckdb?<redacted>");
        expect(read).not.toContain(secret);
        expect(read).toContain("https://example.com/b.duckdb?<redacted>");
        expect(ambiguous.ok).toBe(false);
        if (ambiguous.ok) return;
        expect(ambiguous.message).not.toContain(secret);
        expect(ambiguous.message).toContain(
          "https://example.com/a.duckdb?<redacted>",
        );
      }),
      { numRuns: 20 },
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
