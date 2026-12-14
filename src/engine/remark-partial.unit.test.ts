import { compile } from "@mdx-js/mdx";
import { describe, expect, it } from "vitest";
import { remarkPartial } from "./remark-partial.js";
import type { PartialFiles } from "./types.js";

/** Fragments held in memory, keyed by their path under `partials/`. */
class FakePartialFiles implements PartialFiles {
  readonly reads: string[] = [];

  constructor(private readonly files: Record<string, string>) {}

  async read(name: string): Promise<string | undefined> {
    this.reads.push(name);
    return this.files[name];
  }

  async list(): Promise<string[]> {
    return Object.keys(this.files);
  }
}

/** The compiled module of a page body, and the fragment names it read. */
async function compileBody(
  markdown: string,
  files: Record<string, string>,
): Promise<{ code: string; read: string[] }> {
  const partialFiles = new FakePartialFiles(files);
  const read: string[] = [];
  const code = String(
    await compile(markdown, {
      format: "mdx",
      remarkPlugins: [[remarkPartial, partialFiles, read]],
    }),
  );
  return { code, read };
}

describe("a page including a partial", () => {
  it("renders the fragment's prose where the tag stood", async () => {
    const { code } = await compileBody(
      '<Partial file="/partials/note.md" />\n',
      {
        "note.md": "Every figure is sample data.",
      },
    );

    expect(code).toContain("Every figure is sample data.");
  });

  it("renders the fragment's markdown, not its source text", async () => {
    const { code } = await compileBody(
      '<Partial file="/partials/note.md" />\n',
      {
        "note.md": "## Reading guide\n\n- one\n- two\n",
      },
    );

    expect(code).toContain("Reading guide");
    expect(code).toContain("_components.h2");
  });

  it("includes a fragment from a subdirectory", async () => {
    const { code } = await compileBody(
      '<Partial file="/partials/sections/footer.mdx" />\n',
      { "sections/footer.mdx": "Footer from a subdirectory." },
    );

    expect(code).toContain("Footer from a subdirectory.");
  });

  it("includes a fragment the fragment itself includes", async () => {
    const { code } = await compileBody(
      '<Partial file="/partials/outer.md" />\n',
      {
        "outer.md": 'Outer.\n\n<Partial file="/partials/inner.md" />\n',
        "inner.md": "Inner.",
      },
    );

    expect(code).toContain("Outer.");
    expect(code).toContain("Inner.");
  });

  it("reads a fragment once however many times it is included", async () => {
    const partialFiles = new FakePartialFiles({ "note.md": "Note." });
    const read: string[] = [];

    await compile(
      '<Partial file="/partials/note.md" />\n\n<Partial file="/partials/note.md" />\n',
      { format: "mdx", remarkPlugins: [[remarkPartial, partialFiles, read]] },
    );

    expect(read).toEqual(["note.md"]);
  });

  it("includes a fragment written inside markdown markup", async () => {
    const { code } = await compileBody(
      '> <Partial file="/partials/note.md" />\n',
      { "note.md": "Quoted note." },
    );

    expect(code).toContain("Quoted note.");
  });
});

describe("a partial reference that names nothing", () => {
  it("fails naming the file looked for and the closest one that exists", async () => {
    const failure = await compileBody(
      '<Partial file="/partials/note.md" />\n',
      { "notes.md": "Other." },
    ).catch((error: unknown) => error);

    expect(message(failure)).toContain(
      "Partial file partials/note.md not found",
    );
    expect(message(failure)).toContain("(did you mean /partials/notes.md?)");
  });

  it("fails a reference that does not start at partials/", async () => {
    const failure = await compileBody('<Partial file="note.md" />\n', {}).catch(
      (error: unknown) => error,
    );

    expect(message(failure)).toContain('file="note.md"');
    expect(message(failure)).toContain("/partials/<name>.md");
  });

  it("fails a tag with no file attribute", async () => {
    const failure = await compileBody("<Partial />\n", {}).catch(
      (error: unknown) => error,
    );

    expect(message(failure)).toContain("<Partial> has no file");
  });

  it("fails a file computed on the page", async () => {
    const failure = await compileBody("<Partial file={name} />\n", {
      "note.md": "Note.",
    }).catch((error: unknown) => error);

    expect(message(failure)).toContain("needs a literal file");
  });

  it("fails a tag carrying children", async () => {
    const failure = await compileBody(
      '<Partial file="/partials/note.md">extra</Partial>\n',
      { "note.md": "Note." },
    ).catch((error: unknown) => error);

    expect(message(failure)).toContain("takes no children");
  });

  it("fails a front-matter block in the fragment, naming what it declares", async () => {
    const failure = await compileBody(
      '<Partial file="/partials/note.md" />\n',
      { "note.md": "---\ntitle: Note\n---\nBody.\n" },
    ).catch((error: unknown) => error);

    expect(message(failure)).toContain("partials/note.md");
    expect(message(failure)).toContain("title");
    expect(message(failure)).toContain("body content only");
  });

  it("fails a fragment that parses with a syntax error, naming the fragment", async () => {
    const failure = await compileBody(
      '<Partial file="/partials/note.md" />\n',
      { "note.md": "A <Callout>\n" },
    ).catch((error: unknown) => error);

    expect(message(failure)).toContain("partials/note.md");
  });
});

describe("partials that include each other", () => {
  it("fails a fragment that includes itself, naming the chain", async () => {
    const failure = await compileBody('<Partial file="/partials/a.md" />\n', {
      "a.md": 'A.\n\n<Partial file="/partials/a.md" />\n',
    }).catch((error: unknown) => error);

    expect(message(failure)).toContain("Circular partial include");
    expect(message(failure)).toContain("/partials/a.md → /partials/a.md");
  });

  it("fails a cycle through three fragments, naming every hop", async () => {
    const failure = await compileBody('<Partial file="/partials/a.md" />\n', {
      "a.md": 'A.\n\n<Partial file="/partials/b.md" />\n',
      "b.md": 'B.\n\n<Partial file="/partials/c.md" />\n',
      "c.md": 'C.\n\n<Partial file="/partials/a.md" />\n',
    }).catch((error: unknown) => error);

    expect(message(failure)).toContain(
      "/partials/a.md → /partials/b.md → /partials/c.md → /partials/a.md",
    );
  });
});

function message(failure: unknown): string {
  return failure instanceof Error ? failure.message : String(failure);
}
