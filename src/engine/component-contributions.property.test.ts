import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { PAGE_COMPONENT_TAGS } from "../contract/page-tags.js";
import { componentContributions } from "./component-contributions.js";
import type { ComponentFiles } from "./types.js";

/**
 * Discovery is the registration of a page tag, so three rules hold for every
 * project, not just the ones in the fixture: a component never takes a
 * built-in tag's name (the two vocabularies stay disjoint), the list a page is
 * offered is sorted and unique, and a well-formed project is never rejected.
 */

/** `components/` held in memory, keyed by path under the directory. */
class FakeComponentFiles implements ComponentFiles {
  constructor(private readonly files: Record<string, string>) {}

  async read(name: string): Promise<string | undefined> {
    return this.files[name];
  }

  async list(): Promise<string[]> {
    return Object.keys(this.files).sort();
  }
}

const validStem = fc
  .tuple(
    fc.constantFrom("Kpi", "Revenue", "Sales", "Card", "A"),
    fc.array(fc.constantFrom("Card", "Spark", "Total", "2"), { maxLength: 2 }),
  )
  .map(([head, tail]) => head + tail.join(""));

// Built-in names, author mistakes and arbitrary text: whatever generation
// produces, a name that reaches a page must be outside the built-in list.
const stem = fc.oneof(
  validStem,
  fc.constantFrom("Table", "BigValue", "Note", "Row", "If"),
  fc.constantFrom("kpi_card", "kpi-card", "KPI", "_Kpi"),
  fc.string({ maxLength: 3 }),
);

const componentPath = fc
  .tuple(stem, fc.constantFrom(".md", ".mdx"))
  .map(([name, extension]) => `${name}${extension}`);

/** Valid front matter, so a rejected project is always rejected for its name alone. */
function bodyOf(path: string): string {
  return `---\ndescription: ${path}\n---\n\nBody.\n`;
}

function filesOf(paths: readonly string[]): FakeComponentFiles {
  return new FakeComponentFiles(
    Object.fromEntries(paths.map((path) => [path, bodyOf(path)])),
  );
}

/** The contributions a project yields, or undefined when discovery rejects it. */
async function discovered(paths: readonly string[]) {
  try {
    return await componentContributions(filesOf(paths));
  } catch (error) {
    expect(error).toBeInstanceOf(Error);
    return undefined;
  }
}

describe("what a project's components/ directory can contribute", () => {
  it("never contributes a built-in page tag's name", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uniqueArray(componentPath, { maxLength: 6 }),
        async (paths) => {
          const contributions = await discovered(paths);

          for (const contribution of contributions ?? []) {
            expect(PAGE_COMPONENT_TAGS as readonly string[]).not.toContain(
              contribution.name,
            );
          }
        },
      ),
    );
  });

  it("contributes a sorted, unique list whose file matches its name", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uniqueArray(componentPath, { maxLength: 6 }),
        async (paths) => {
          const contributions = await discovered(paths);

          if (contributions === undefined) return;
          const names = contributions.map((entry) => entry.name);
          expect(names).toEqual([...names].sort());
          expect(new Set(names).size).toBe(names.length);
          for (const contribution of contributions) {
            expect(
              contribution.file.replace(/^components\/|\.mdx?$/g, ""),
            ).toBe(contribution.name);
          }
        },
      ),
    );
  });

  it("never rejects a project of well-formed, distinct component files", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uniqueArray(fc.tuple(validStem, fc.constantFrom(".md", ".mdx")), {
          maxLength: 6,
          selector: ([name]) => name,
        }),
        async (entries) => {
          const contributions = await discovered(
            entries.map(([name, extension]) => `${name}${extension}`),
          );

          expect(contributions?.map((entry) => entry.name).sort()).toEqual(
            entries.map(([name]) => name).sort(),
          );
        },
      ),
    );
  });
});
