import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  symlinkSync,
  utimesSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { build } from "@/cli/commands/build.js";
import { createPagePipelineCounts } from "@/engine/page-pipeline-journal.js";
import {
  cleanupProjects,
  cleanupProjectsExcept,
  makeTempProject,
  writeProjectFile,
} from "../lib/temp-project.js";

// A string only the page source contains — finding it in an emitted chunk
// proves the page compiled into the bundle, not just the SPA shell.
const PAGE_MARKER = "static-build-marker-7f3a";
const CSV = "id,region,amount\n1,West,10\n2,East,20\n";

// The SPA entry's budget, checked after every build. Measured 2026-12-13
// at 223,797 bytes raw / 70,338 gzip with the vendor chunks below
// (193,702 / 61,757 on 2026-12-12, before the map's projections, option
// builder and source hook joined the entry); the ceilings leave room for
// feature work without letting a library land back in the entry unnoticed.
const ENTRY_RAW_BUDGET = 350_000;
const ENTRY_GZIP_BUDGET = 120_000;
// Entry plus every vendor chunk a page loads up front: the whole initial
// JS graph. A static vendor split moves bytes out of the entry, so this is
// what keeps the total honest until route-level loading owns it. Measured
// 2026-12-13 at 1,898,311 with every chart family the widget map registers
// (1,849,505 before the map: the `MapChart` and `GeoComponent` registration,
// the two projections, the option builder, the source hook and the region
// interactor cost +48,806). Measured 2026-12-19 at 1,920,571: the WebMCP
// table registry, page provider and sort/pagination tool definitions that
// `DataTable` imports added 22,260. Measured 2026-12-19 again at 1,928,363
// after the WebMCP search tool, the awaitable page-search index and the
// search box's registration (+7,792). The ceiling is that graph plus the
// prior ~21.7 kB of room for the next chart family, not slack for a
// library, which would add hundreds of kB.
const INITIAL_JS_BUDGET = 1_950_000;
const VENDOR_CHUNKS = ["echarts", "duckdb", "react-vendor", "ui-vendor"];
const PARQUET_STUB = Buffer.from([0x50, 0x41, 0x52, 0x31, 0xde, 0xad]);

// The loader imports a helper beside it, and every run appends one line to
// runs.log under the project root (its cwd) so a test can count runs.
const HELPER = 'export const rows = "id,amount\\n1,10\\n";\n';
const LOADER_OUTPUT = "id,amount\n1,10\n";
const COUNTING_LOADER = `
import { appendFileSync } from "node:fs";
import { rows } from "./lib/rows.js";
appendFileSync("runs.log", "run\\n");
process.stdout.write(rows);
`;

const repoRoot = fileURLToPath(new URL("../../", import.meta.url));
const sharedRoots = new Set<string>();

afterEach(() => {
  vi.restoreAllMocks();
  cleanupProjectsExcept(sharedRoots);
});

afterAll(() => {
  cleanupProjects();
});

/** Every file under `outDir`, however deep, whose bytes contain `needle`. */
function buildFilesContaining(outDir: string, needle: string): string[] {
  return readdirSync(outDir, { recursive: true, encoding: "utf8" }).filter(
    (name) => {
      const file = join(outDir, name);
      return statSync(file).isFile() && readFileSync(file).includes(needle);
    },
  );
}

function assetsContaining(outDir: string, needle: string): string[] {
  return buildFilesContaining(join(outDir, "assets"), needle).filter((name) =>
    name.endsWith(".js"),
  );
}

/**
 * A temp project with one page at `pageSource` (the marker page by default),
 * and `build`'s progress log silenced — every test here asserts on the
 * output, never on the log.
 */
function markerProject(pageSource = `# ${PAGE_MARKER}\n`): string {
  const root = makeTempProject();
  writeProjectFile(root, "pages/index.md", pageSource);
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  return root;
}

/** Builds `root` and returns its output dir. */
async function buildInto(root: string): Promise<string> {
  await build([root]);
  return join(root, "build");
}

/** The error a build rejects with; a build that resolves is itself a failure. */
async function buildFailure(root: string): Promise<unknown> {
  try {
    await build([root]);
  } catch (error) {
    return error;
  }
  throw new Error(`build(${root}) resolved; expected it to reject`);
}

// Read-only assertions over the default marker project share one build.
let sharedMarkerRoot: string | undefined;
async function sharedMarkerBuild(): Promise<string> {
  if (sharedMarkerRoot === undefined) {
    const root = markerProject();
    sharedRoots.add(root);
    sharedMarkerRoot = await buildInto(root);
  }
  return sharedMarkerRoot;
}

describe("biac build", () => {
  it("writes the SPA shell and compiled page chunks to <project>/build", async () => {
    // Out of site search, whose chunk would carry the marker too: this
    // test counts the page's own chunk.
    const root = markerProject(`---\nindex: false\n---\n# ${PAGE_MARKER}\n`);
    const outDir = await buildInto(root);
    const html = readFileSync(join(outDir, "index.html"), "utf8");
    expect(html).toContain("__BIAC_THEME__");
    expect(html).toContain('id="root"');
    expect(assetsContaining(outDir, PAGE_MARKER)).toHaveLength(1);
    // The manifest's dev-only HMR accept list spells page ids out as
    // literals; their absence proves the `import.meta.hot` block was dropped.
    expect(assetsContaining(outDir, "virtual:biac-page/")).toEqual([]);
    // The dev-only query console is gated the same way, and this string lives
    // only in its page: no console chunk may reach a build.
    expect(assetsContaining(outDir, "No statement has run.")).toEqual([]);
  }, 120_000);

  it("keeps the entry chunk within its budget and the heavy libraries in their own chunks", async () => {
    const outDir = await sharedMarkerBuild();
    const html = readFileSync(join(outDir, "index.html"), "utf8");
    const entry = /src="\/assets\/(index-[^"]+\.js)"/.exec(html)?.[1];
    expect(entry).toBeDefined();
    const entryBytes = readFileSync(join(outDir, "assets", entry!));

    expect(entryBytes.byteLength).toBeLessThanOrEqual(ENTRY_RAW_BUDGET);
    expect(gzipSync(entryBytes).byteLength).toBeLessThanOrEqual(
      ENTRY_GZIP_BUDGET,
    );

    const assets = readdirSync(join(outDir, "assets"));
    for (const chunk of VENDOR_CHUNKS) {
      expect(assets.some((name) => name.startsWith(`${chunk}-`))).toBe(true);
    }

    // The entry alone proves nothing if the bytes merely moved: the sum of
    // everything the page loads up front is the number a reader waits on.
    // The duckdb workers and per-page chunks are not in that graph.
    const upfront = [
      entry!,
      ...VENDOR_CHUNKS.map((chunk) =>
        assets.find(
          (name) =>
            name.startsWith(`${chunk}-`) &&
            name.endsWith(".js") &&
            // The duckdb workers share the prefix but are not in the
            // initial graph: they start with the engine, after first query.
            !name.includes(".worker-"),
        ),
      ),
    ];
    const initialJs = upfront
      .filter((name): name is string => name !== undefined)
      .map((name) => statSync(join(outDir, "assets", name)).size)
      .reduce((total, size) => total + size, 0);
    expect(initialJs).toBeLessThanOrEqual(INITIAL_JS_BUDGET);
  }, 120_000);

  it("ships no effect runtime — the browser's data port is promises", async () => {
    const outDir = await sharedMarkerBuild();
    // Effect's dist carries its module ids as strings; one in an emitted
    // chunk means the runtime the SPA dropped is back in the browser.
    expect(assetsContaining(outDir, "effect/Effect")).toEqual([]);
    expect(
      readdirSync(join(outDir, "assets")).filter((name) =>
        name.startsWith("effect-"),
      ),
    ).toEqual([]);
  }, 120_000);

  it("ships no highlighter runtime and no grammar chunks — the fence is compiled", async () => {
    const root = markerProject(
      "```sql\nselect 1 -- highlighted-at-compile\n```\n",
    );
    const outDir = await buildInto(root);
    const assets = readdirSync(join(outDir, "assets")).filter((name) =>
      name.endsWith(".js"),
    );
    // Shiki in the client resolved every bundled grammar as its own lazy
    // chunk — 300+ files in build/assets, most of them never requested.
    expect(
      assets.filter((name) =>
        /^(cpp|emacs-lisp|wolfram|typescript|python)-/.test(name),
      ),
    ).toEqual([]);
    // The fence ships tokenized: its spans carry the theme's css variables,
    // and the code text reaches the page as token text.
    const pageChunk = assetsContaining(outDir, "var(--shiki-token-");
    expect(pageChunk.length).toBeGreaterThan(0);
    expect(buildFilesContaining(outDir, "highlighted-at-compile")).toHaveLength(
      1,
    );
  }, 120_000);

  it("ships the search documents as their own chunk, not in the entry", async () => {
    const root = markerProject(`# Home\n\n${PAGE_MARKER}\n`);
    const outDir = await buildInto(root);
    const html = readFileSync(join(outDir, "index.html"), "utf8");
    const entry = /src="\/assets\/([^"]+\.js)"/.exec(html)?.[1];
    const chunks = assetsContaining(outDir, PAGE_MARKER);
    // One page chunk, one search-documents chunk; neither is the entry.
    expect(chunks).toHaveLength(2);
    expect(entry).toBeDefined();
    expect(chunks).not.toContain(entry);
    // The search library loads with the documents, on first focus.
    expect(assetsContaining(outDir, "MiniSearch: ")).not.toContain(entry);
  }, 120_000);

  it("ships no page editor and no page-source client", async () => {
    // The editor and its write path exist only under `biac dev`: a static
    // host has no endpoint to save to, so neither CodeMirror's bytes nor
    // the endpoint's URL may reach the output. vitest runs with
    // NODE_ENV=test, so this build has `import.meta.env.DEV` true — the
    // exclusion must not depend on it.
    const outDir = await sharedMarkerBuild();
    expect(buildFilesContaining(outDir, "codemirror")).toEqual([]);
    expect(buildFilesContaining(outDir, "/__biac/page-source/")).toEqual([]);
  }, 120_000);

  it("ships no agent bridge or run_query handler", async () => {
    const outDir = await sharedMarkerBuild();
    for (const needle of [
      "Unknown agent bridge method",
      "biac:agent-request",
      "biac:agent-response",
      "biac:agent-ready",
      "__biac_limited_query",
    ]) {
      expect(buildFilesContaining(outDir, needle)).toEqual([]);
    }
  }, 120_000);

  it("copies data/ byte-identical into build/data, nested dirs included", async () => {
    const root = markerProject("# Data\n");
    writeProjectFile(root, "data/orders.csv", CSV);
    writeProjectFile(root, "data/nested/deep/stub.parquet", PARQUET_STUB);

    const outData = join(await buildInto(root), "data");
    expect(readFileSync(join(outData, "orders.csv"), "utf8")).toBe(CSV);
    expect(readFileSync(join(outData, "nested/deep/stub.parquet"))).toEqual(
      PARQUET_STUB,
    );
  }, 120_000);

  it("emits asset URLs under the configured base and copies data/ unchanged", async () => {
    const root = projectWithBase('"/bi-as-code"');
    const outDir = await buildInto(root);
    const html = readFileSync(join(outDir, "index.html"), "utf8");
    expect(html).toMatch(/src="\/bi-as-code\/assets\/[^"]+\.js"/);
    expect(html).toContain('href="/bi-as-code/favicon.svg"');
    expect(readFileSync(join(outDir, "data", "orders.csv"), "utf8")).toBe(CSV);
  }, 120_000);

  it("answers every route with its own index.html, byte-identical to the shell", async () => {
    const root = markerProject("# Home\n");
    writeProjectFile(root, "pages/weekly-review.md", "# Weekly\n");
    writeProjectFile(root, "pages/nested/allocation.md", "# Allocated\n");

    const outDir = await buildInto(root);
    const shell = readFileSync(join(outDir, "index.html"));
    expect(readFileSync(join(outDir, "weekly-review", "index.html"))).toEqual(
      shell,
    );
    expect(
      readFileSync(join(outDir, "nested", "allocation", "index.html")),
    ).toEqual(shell);
    expect(readFileSync(join(outDir, "404.html"))).toEqual(shell);
  }, 120_000);

  it("fails on a page under a reserved first segment, naming the page and the segment", async () => {
    const root = markerProject("# Home\n");
    writeProjectFile(root, "pages/data/notes.md", "# Notes\n");

    const failure = await buildFailure(root);

    expect(String(failure)).toMatch(
      /Reserved route "\/data\/notes" from "pages\/data\/notes\.md" — the build output owns the first segment "data"/,
    );
    expect(existsSync(join(root, "build", "index.html"))).toBe(false);
  }, 120_000);

  it("fails on a link to a route no page serves, naming the page line and the target", async () => {
    const root = markerProject("# Home\n\n[gone](/no-such-page)\n");

    const failure = await buildFailure(root);

    expect(String(failure)).toMatch(/pages\/index\.md:3 → \/no-such-page/);
    expect(existsSync(join(root, "build"))).toBe(false);
  }, 120_000);

  it("keeps the copies' asset refs root-absolute under the configured base", async () => {
    const root = markerProject("# Home\n");
    writeProjectFile(root, "pages/weekly-review.md", "# Weekly\n");
    writeProjectFile(
      root,
      "biac.config.ts",
      'export default { base: "/bi-as-code/" };\n',
    );

    const copy = readFileSync(
      join(await buildInto(root), "weekly-review", "index.html"),
      "utf8",
    );
    expect(copy).toMatch(/src="\/bi-as-code\/assets\/[^"]+\.js"/);
  }, 120_000);

  it("fails on a page that does not compile, naming the page", async () => {
    const root = markerProject("# Hi\n\n<Callout\n");

    const failure = await buildFailure(root);

    expect(String(failure)).toMatch(/pages\/index\.md/);
    expect(existsSync(join(root, "build", "index.html"))).toBe(false);
  }, 120_000);

  it("fails on a page naming a filter with the editor's URL key, at the attribute", async () => {
    const root = markerProject(
      '# Hi\n\n<Table data="orders" filters="edit" />\n',
    );

    const failure = await buildFailure(root);

    expect(String(failure)).toMatch(
      /pages\/index\.md:3:22[^]*Reserved filter id "edit" on <Table filters>/,
    );
    expect(existsSync(join(root, "build", "index.html"))).toBe(false);
  }, 120_000);

  it("fails on a page whose icon is not in the catalog, naming the page and the closest name", async () => {
    const root = markerProject("---\nicon: calender\n---\n# Hi\n");

    const failure = await buildFailure(root);

    expect(String(failure)).toMatch(
      /Invalid front-matter in pages\/index\.md — icon: expected one of .*, got "calender" \(did you mean calendar\?\)/,
    );
    expect(existsSync(join(root, "build", "index.html"))).toBe(false);
  }, 120_000);

  it("fails on an unknown biac.config.ts key, naming it and the accepted ones", async () => {
    const root = markerProject("# Hi\n");
    writeProjectFile(
      root,
      "biac.config.ts",
      'export default { pagewidth: "full" };\n',
    );

    await expect(build([root])).rejects.toThrow(
      "Invalid biac.config.ts:1:18 — pagewidth: unknown key, expected one of title, theme, nav, sql, sources, interpreters",
    );
    expect(existsSync(join(root, "build", "index.html"))).toBe(false);
  }, 120_000);

  it("builds without a data/ directory and emits no build/data", async () => {
    const root = markerProject("# No data\n");
    const outDir = await buildInto(root);

    expect(existsSync(join(outDir, "index.html"))).toBe(true);
    expect(existsSync(join(outDir, "data"))).toBe(false);
  }, 120_000);

  it("compiles each page once, shares one reference pass and one component read, and verifies extensions once", async () => {
    const root = makeTempProject("biac-counts-");
    writeProjectFile(root, "pages/index.md", "# Home\n");
    writeProjectFile(root, "pages/two.md", "# Two\n");
    writeProjectFile(
      root,
      "components/KpiCard.md",
      "---\ndescription: kpi\n---\n\nA card.\n",
    );
    writeProjectFile(root, "pages/three.md", "# Three\n\n<KpiCard />\n");
    const extensions = join(root, "node_modules/@biac");
    mkdirSync(extensions, { recursive: true });
    symlinkSync(
      join(repoRoot, "node_modules/@biac/duckdb-extensions"),
      join(extensions, "duckdb-extensions"),
      "dir",
    );
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const counts = createPagePipelineCounts();

    await build([root], { counts });

    expect(counts).toEqual({
      pageCompiles: 3,
      referencePasses: 3,
      pageDiscoveries: 1,
      componentSourcePasses: 1,
      extensionVerifications: 1,
    });
  }, 120_000);
});

function projectWithBase(base: string): string {
  const root = makeTempProject();
  writeProjectFile(root, "pages/index.md", "# Prefixed\n");
  writeProjectFile(root, "data/orders.csv", CSV);
  writeProjectFile(
    root,
    "biac.config.ts",
    `export default { base: ${base} };\n`,
  );
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  return root;
}

function projectWithLoader(): string {
  const root = makeTempProject();
  writeProjectFile(root, "pages/index.md", "# Loaders\n");
  writeProjectFile(root, "data/gen.csv.js", COUNTING_LOADER);
  writeProjectFile(root, "data/lib/rows.js", HELPER);
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  return root;
}

function loaderRuns(root: string): number {
  const log = join(root, "runs.log");
  return existsSync(log) ? readFileSync(log, "utf8").split("\n").length - 1 : 0;
}

describe("biac build — data loaders", () => {
  it("writes a loader's stdout at its target and ships no loader source", async () => {
    const root = projectWithLoader();

    await build([root]);

    const outData = join(root, "build", "data");
    expect(readFileSync(join(outData, "gen.csv"), "utf8")).toBe(LOADER_OUTPUT);
    expect(buildFilesContaining(outData, "")).toEqual(["gen.csv"]);
  }, 120_000);

  it("fails naming the loader and its exit code, before writing the site", async () => {
    const root = projectWithLoader();
    writeProjectFile(root, "data/broken.csv.js", "process.exit(3);\n");

    await expect(build([root])).rejects.toThrow(
      /data\/broken\.csv\.js exited with code 3/,
    );
    expect(existsSync(join(root, "build", "index.html"))).toBe(false);
  }, 120_000);

  it("reuses a fresh output and re-runs a loader edited since", async () => {
    const root = projectWithLoader();
    await build([root]);
    await build([root]);
    const runsWhileFresh = loaderRuns(root);
    writeProjectFile(
      root,
      "data/gen.csv.js",
      COUNTING_LOADER.replace("write(rows)", 'write("id\\n2\\n")'),
    );
    const later = new Date(Date.now() + 5_000);
    utimesSync(join(root, "data/gen.csv.js"), later, later);

    await build([root]);

    expect(runsWhileFresh).toBe(1);
    expect(loaderRuns(root)).toBe(2);
    const output = join(root, "build", "data", "gen.csv");
    expect(readFileSync(output, "utf8")).toBe("id\n2\n");
  }, 120_000);

  it("runs and keeps private the languages biac.config.ts adds, and ships the ones it disables", async () => {
    const root = markerProject("# Loaders\n");
    writeProjectFile(
      root,
      "biac.config.ts",
      'export default { interpreters: { ".pl": ["perl"], ".py": null } };\n',
    );
    writeProjectFile(root, "data/gen.csv.pl", 'print "id\\n7\\n";\n');
    writeProjectFile(root, "data/py.csv.py", 'print("id")\n');

    const outDir = await buildInto(root);

    const outData = join(outDir, "data");
    expect(readFileSync(join(outData, "gen.csv"), "utf8")).toBe("id\n7\n");
    expect(buildFilesContaining(outData, "").sort()).toEqual([
      "gen.csv",
      "py.csv.py",
    ]);
    expect(assetsContaining(outDir, process.execPath)).toEqual([]);
  }, 120_000);
});

describe("biac build — query snapshots", () => {
  it("embeds build-time rows for a static CSV page and leaves a templated page live", async () => {
    const root = markerProject("# Snapshots\n");
    writeProjectFile(root, "data/orders.csv", "id,amount\n1,10\n2,20\n");
    writeProjectFile(
      root,
      "pages/static.md",
      [
        "---",
        "title: Static",
        "sql:",
        "  orders: data/orders.csv",
        "---",
        "# Static SNAPSTATIC",
        "",
        "```sql totals",
        "select count(*) * 987654321 as magic from orders",
        "```",
        "",
        '<BigValue data="totals" column="magic" />',
      ].join("\n"),
    );
    writeProjectFile(
      root,
      "pages/aggregate.md",
      [
        "---",
        "title: Aggregate",
        "sql:",
        "  orders: data/orders.csv",
        "---",
        "# Aggregate SNAPAGG",
        "",
        "```sql hist",
        "select amount from orders",
        "```",
        "",
        '<Histogram data="hist" value="amount" />',
      ].join("\n"),
    );
    writeProjectFile(
      root,
      "pages/dynamic.md",
      [
        "---",
        "title: Dynamic",
        "sql:",
        "  orders: data/orders.csv",
        "---",
        "# Dynamic SNAPDYNAMIC",
        "",
        "```sql rows",
        "select * from orders where id = {{params.id}}",
        "```",
        "",
        '<Table data="rows" />',
      ].join("\n"),
    );

    const outDir = await buildInto(root);

    const pageChunks = (needle: string) =>
      assetsContaining(outDir, needle).filter(
        (file) => !file.startsWith("_virtual_biac-search-"),
      );
    const staticChunks = pageChunks("SNAPSTATIC");
    expect(staticChunks).toHaveLength(1);
    expect(
      readFileSync(join(outDir, "assets", staticChunks[0]!), "utf8"),
    ).toContain("initialSnapshots");
    expect(assetsContaining(outDir, "1975308642")).toEqual(staticChunks);
    const dynamicChunks = pageChunks("SNAPDYNAMIC");
    expect(dynamicChunks).toHaveLength(1);
    expect(
      readFileSync(join(outDir, "assets", dynamicChunks[0]!), "utf8"),
    ).not.toContain("initialSnapshots");
    const aggregateChunks = pageChunks("SNAPAGG");
    expect(aggregateChunks).toHaveLength(1);
    expect(
      readFileSync(join(outDir, "assets", aggregateChunks[0]!), "utf8"),
    ).not.toContain("initialSnapshots");
    expect(assetsContaining(outDir, "querySnapshots:!0")).toHaveLength(1);
  }, 120_000);
});
