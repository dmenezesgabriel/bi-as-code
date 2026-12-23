import { afterEach, describe, expect, it } from "vitest";
import {
  cleanupProjects,
  makeTempProject,
  writeProjectFiles,
} from "../../test/lib/temp-project.js";
import {
  componentContributions,
  componentSources,
} from "./component-contributions.js";
import { diskComponentFiles } from "./disk-component-files.js";
import type { ComponentFiles } from "./types.js";

/** A project holding `files`, keyed by path under `components/`. */
function projectOf(files: Record<string, string>): ComponentFiles {
  const root = makeTempProject("biac-components-");
  writeProjectFiles(
    root,
    Object.fromEntries(
      Object.entries(files).map(([path, body]) => [`components/${path}`, body]),
    ),
  );
  return diskComponentFiles(root);
}

/** Discovers the components of a project holding `files`, keyed by path under `components/`. */
function contributionsOf(files: Record<string, string>) {
  return componentContributions(projectOf(files));
}

/** The error a project's components fail discovery with. */
async function failureOf(files: Record<string, string>) {
  try {
    await contributionsOf(files);
  } catch (error) {
    return error as Error & { loc?: { file?: string } };
  }
  throw new Error(
    `expected ${Object.keys(files).join(", ")} to fail discovery, but it passed`,
  );
}

afterEach(cleanupProjects);

describe("the page tags a project's components/ directory contributes", () => {
  it("names a component tag after its filename stem", async () => {
    const contributions = await contributionsOf({ "KpiCard.md": "---\n" });

    expect(contributions).toEqual([
      {
        kind: "page-tag",
        name: "KpiCard",
        file: "components/KpiCard.md",
        attributes: {},
      },
    ]);
  });

  it("carries the description and the declared attributes", async () => {
    const body = [
      "---",
      "description: A KPI with a label",
      "attributes:",
      "  data:",
      "    type: query",
      "    required: true",
      "  title:",
      "    type: string",
      "    default: Revenue",
      "---",
      "",
      "Body.",
      "",
    ].join("\n");

    const [contribution] = await contributionsOf({ "KpiCard.md": body });

    expect(contribution).toMatchObject({
      description: "A KPI with a label",
      attributes: {
        data: { type: "query", required: true },
        title: { type: "string", required: false, default: "Revenue" },
      },
    });
  });

  it("reads a .mdx component the same way", async () => {
    const contributions = await contributionsOf({ "Revenue.mdx": "---\n" });

    expect(contributions[0]).toMatchObject({
      name: "Revenue",
      file: "components/Revenue.mdx",
    });
  });

  it("lists the tags in name order", async () => {
    const contributions = await contributionsOf({
      "Revenue.mdx": "---\n",
      "KpiCard.md": "---\n",
    });

    expect(contributions.map((entry) => entry.name)).toEqual([
      "KpiCard",
      "Revenue",
    ]);
  });

  it("contributes nothing when the project has no components/ directory", async () => {
    expect(await contributionsOf({})).toEqual([]);
  });

  it("contributes nothing for a component with no front-matter", async () => {
    const contributions = await contributionsOf({ "KpiCard.md": "# Hi\n" });

    expect(contributions[0]).toEqual({
      kind: "page-tag",
      name: "KpiCard",
      file: "components/KpiCard.md",
      attributes: {},
    });
  });
});

describe("the body a component contributes to the include stage", () => {
  /** The sources of a project holding `files`, keyed by path under `components/`. */
  function sourcesOf(files: Record<string, string>) {
    const root = makeTempProject("biac-components-");
    writeProjectFiles(
      root,
      Object.fromEntries(
        Object.entries(files).map(([path, body]) => [
          `components/${path}`,
          body,
        ]),
      ),
    );
    return componentSources(diskComponentFiles(root));
  }

  it("splices the body with its front matter gone", async () => {
    const [source] = await sourcesOf({
      "KpiCard.md": "---\ndescription: A KPI\n---\n\n## {{$title}}\n",
    });

    expect(source?.body.trim()).toBe("## {{$title}}");
  });

  it("keeps the body on the lines the author sees, so an error can name its line", async () => {
    const [source] = await sourcesOf({
      "KpiCard.md": "---\ndescription: A KPI\n---\n## {{$titel}}\n",
    });

    expect(source?.body).toBe("\n\n\n## {{$titel}}\n");
  });

  it("carries the same declaration the registry publishes", async () => {
    const [source] = await sourcesOf({
      "KpiCard.md":
        "---\nattributes:\n  title:\n    type: string\n---\nBody.\n",
    });

    expect(source).toMatchObject({
      kind: "page-tag",
      name: "KpiCard",
      file: "components/KpiCard.md",
      attributes: { title: { type: "string", required: false } },
    });
  });
});

describe("a component file that cannot be a page tag", () => {
  it("fails a filename that is not PascalCase", async () => {
    const failure = await failureOf({ "kpi_card.md": "---\n" });

    expect(failure.message).toMatch(
      /components\/kpi_card\.md: tag name "kpi_card" — expected a capital letter followed by letters or digits, e\.g\. components\/KpiCard\.md/,
    );
  });

  it("fails a component in a nested directory", async () => {
    const failure = await failureOf({ "deep/KpiCard.md": "---\n" });

    expect(failure.message).toMatch(
      /components\/deep\/KpiCard\.md: a component lives directly in components\/ — move it to components\/KpiCard\.md/,
    );
  });

  it("fails two files with one stem, naming both", async () => {
    const failure = await failureOf({
      "KpiCard.md": "---\n",
      "KpiCard.mdx": "---\n",
    });

    expect(failure.message).toMatch(
      /components\/KpiCard\.mdx: tag "KpiCard" is already provided by components\/KpiCard\.md/,
    );
  });

  it("fails a name that shadows a built-in page tag", async () => {
    const failure = await failureOf({ "Table.md": "---\n" });

    expect(failure.message).toMatch(
      /components\/Table\.md: tag "Table" is a built-in page tag — expected a name outside the built-in list/,
    );
  });

  it("fails an unknown front-matter key with the closest allowed one", async () => {
    const failure = await failureOf({
      "KpiCard.md": "---\nattribute:\n  value:\n    type: string\n---\n",
    });

    expect(failure.message).toMatch(
      /components\/KpiCard\.md: unknown front-matter key "attribute" — allowed keys: description, attributes \(did you mean attributes\?\)/,
    );
  });

  it("explains that a component declares no type:", async () => {
    const failure = await failureOf({
      "KpiCard.md": "---\ntype: component\n---\n",
    });

    expect(failure.message).toMatch(
      /components\/KpiCard\.md: unknown front-matter key "type" — a component is a file in components\/, so it declares no type/,
    );
  });

  it("fails a description that is not a string", async () => {
    const failure = await failureOf({
      "KpiCard.md": "---\ndescription: 3\n---\n",
    });

    expect(failure.message).toMatch(
      /components\/KpiCard\.md: description: 3 — expected a string/,
    );
  });

  it("fails a malformed attribute declaration, naming the component", async () => {
    const failure = await failureOf({
      "KpiCard.md": "---\nattributes:\n  value:\n    type: column\n---\n",
    });

    expect(failure.message).toMatch(
      /components\/KpiCard\.md: attribute "value" declares type "column" — expected one of string, number, boolean, query/,
    );
  });

  it("locates a front-matter syntax error at its line and column", async () => {
    const failure = await failureOf({
      "KpiCard.md": "---\ndescription: a: b\n---\n",
    });

    expect(failure.message).toMatch(
      /Invalid front-matter in components\/KpiCard\.md:2:14/,
    );
    expect(failure.loc).toMatchObject({
      file: "components/KpiCard.md",
      line: 2,
      column: 14,
    });
  });

  it("locates a discovery error at the component file", async () => {
    const failure = await failureOf({ "kpi_card.md": "---\n" });

    expect(failure.loc).toEqual({ file: "components/kpi_card.md" });
  });
});
