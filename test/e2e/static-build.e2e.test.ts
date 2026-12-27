import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  buildCli,
  buildProject,
  startBiacServer,
  type DevServer,
} from "../lib/dev-server.js";
import { corsPolicy, type CorsRequestInit } from "../lib/cors-policy.js";
import {
  DENY_ALL,
  framingPolicy,
  revalidatedFramingPolicy,
  withEmbedOrigins,
} from "../lib/framing-policy.js";
import { expectParquetMagicRange } from "../lib/parquet-range.js";
import { copyShippedProject } from "../lib/shipped-project.js";
import {
  cleanupProjects,
  makeTempProject,
  writeProjectFile,
} from "../lib/temp-project.js";

const biac = fileURLToPath(new URL("../../bin/biac", import.meta.url));
const LOADER_OUTPUT = "id,amount\n1,10\n";
const LOADER = `process.stdout.write(${JSON.stringify(LOADER_OUTPUT)});\n`;
const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

beforeAll(() => {
  // The e2e exercises the shipped artifact: bin/biac runs dist/cli, never src.
  buildCli();
}, 120_000);

afterAll(() => {
  cleanupProjects();
});

/** Runs `biac build` over a repaired project and asserts the shell landed. */
function expectBuildSucceeds(root: string): void {
  // execFileSync throws on a non-zero exit, so returning is the exit-0 check.
  execFileSync(process.execPath, [biac, "build", root], { encoding: "utf8" });
  expect(existsSync(join(root, "build", "index.html"))).toBe(true);
}

// The two-fonts/paper/font-stack assertions read one plain project's output.
let sharedPlainRoot: string | undefined;
function sharedPlainBuild(): string {
  if (sharedPlainRoot === undefined) {
    sharedPlainRoot = makeTempProject("biac-e2e-build-plain-");
    writeProjectFile(sharedPlainRoot, "pages/index.md", "# Plain\n");
    expectBuildSucceeds(sharedPlainRoot);
  }
  return sharedPlainRoot;
}

/** Every file under `build/` whose text contains `text`, as paths from it. */
function carriersOf(build: string, text: string): string[] {
  return readdirSync(build, { recursive: true, encoding: "utf8" }).filter(
    (name) =>
      statSync(join(build, name)).isFile() &&
      readFileSync(join(build, name), "utf8").includes(text),
  );
}

/** Every stylesheet the build wrote, concatenated. */
function builtCss(assets: string): string {
  return readdirSync(assets)
    .filter((name) => name.endsWith(".css"))
    .map((name) => readFileSync(join(assets, name), "utf8"))
    .join("");
}

describe("biac build", () => {
  it("builds the shipped project into <project>/build and names it", () => {
    const root = makeTempProject("biac-e2e-build-");
    copyShippedProject(root);

    // execFileSync throws on a non-zero exit, so returning is the exit-0 check.
    const stdout = execFileSync(process.execPath, [biac, "build", root], {
      encoding: "utf8",
    });

    expect(stdout).toContain(`wrote ${join(root, "build")}`);
    expect(existsSync(join(root, "build", "index.html"))).toBe(true);
  }, 120_000);

  it("exits 1 naming a failing data loader and its exit code", () => {
    const root = makeTempProject("biac-e2e-build-broken-");
    writeProjectFile(root, "pages/index.md", "# Broken loader\n");
    writeProjectFile(root, "data/broken.csv.js", "process.exit(3);\n");

    const run = spawnSync(process.execPath, [biac, "build", root], {
      encoding: "utf8",
    });

    expect(run.status).toBe(1);
    expect(run.stderr).toContain("data/broken.csv.js exited with code 3");
  }, 120_000);

  it("exits 1 naming a directories title whose folder holds no page", () => {
    const root = makeTempProject("biac-e2e-build-stale-folder-");
    writeProjectFile(root, "pages/nested/page.md", "# Nested\n");
    writeProjectFile(
      root,
      "biac.config.ts",
      'export default {\n  directories: { "pages/nestd": { title: "Planning" } },\n};\n',
    );

    const run = spawnSync(process.execPath, [biac, "build", root], {
      encoding: "utf8",
    });

    expect(run.status).toBe(1);
    expect(run.stderr).toContain(
      "Invalid biac.config.ts:2:18 — directories.pages/nestd: unknown key, expected one of pages/nested (did you mean pages/nested?)",
    );
  }, 120_000);

  it("exits 1 naming a broken internal link's page line and target, then builds once it is removed", () => {
    const root = makeTempProject("biac-e2e-build-broken-link-");
    writeProjectFile(root, "pages/index.md", "# Home\n");
    const indexFile = join(root, "pages", "index.md");
    const page = readFileSync(indexFile, "utf8");
    const brokenLine = page.split("\n").length;
    writeProjectFile(root, "pages/index.md", `${page}[gone](/no-such-page)\n`);

    const run = spawnSync(process.execPath, [biac, "build", root], {
      encoding: "utf8",
    });

    expect(run.status).toBe(1);
    expect(run.stderr).toContain(
      `pages/index.md:${brokenLine} → /no-such-page (no page serves this route)`,
    );
    expect(existsSync(join(root, "build"))).toBe(false);
    writeProjectFile(root, "pages/index.md", page);
    expectBuildSucceeds(root);
  }, 240_000);

  it("exits 1 naming a broken image's page line and path, then builds once its file exists", () => {
    const root = makeTempProject("biac-e2e-build-broken-image-");
    writeProjectFile(root, "pages/index.md", "# Home\n");
    const indexFile = join(root, "pages", "index.md");
    const page = readFileSync(indexFile, "utf8");
    const brokenLine = page.split("\n").length;
    writeProjectFile(
      root,
      "pages/index.md",
      `${page}![gone](/data/gone.png)\n`,
    );

    const run = spawnSync(process.execPath, [biac, "build", root], {
      encoding: "utf8",
    });

    expect(run.status).toBe(1);
    expect(run.stderr).toContain(
      "1 broken image — each must name a file biac serves:",
    );
    expect(run.stderr).toContain(
      `pages/index.md:${brokenLine} → /data/gone.png (no file at data/gone.png)`,
    );
    expect(existsSync(join(root, "build"))).toBe(false);
    writeProjectFile(root, "data/gone.png", PNG_SIGNATURE);
    expectBuildSucceeds(root);
  }, 240_000);

  it("writes the brand colours, palette, scale and fonts into build/index.html", () => {
    const root = makeTempProject("biac-e2e-build-brand-");
    writeProjectFile(root, "pages/index.md", "# Branded\n");
    writeProjectFile(
      root,
      "biac.config.ts",
      'export default { brand: { colors: { primary: { light: "#154886", dark: "#60a5fa" } }, palette: { light: ["#1e40af"] }, scale: { dark: ["#60a5fa"] }, fonts: { body: "serif" } } };\n',
    );

    execFileSync(process.execPath, [biac, "build", root], { encoding: "utf8" });

    const html = readFileSync(join(root, "build", "index.html"), "utf8");
    expect(html).toContain("--primary: #154886;");
    expect(html).toContain("--primary: #60a5fa;");
    expect(html).toContain("--chart-1: #1e40af;");
    expect(html).toContain("--chart-scale: #60a5fa;");
    expect(html).toContain("--body-font: var(--font-stack-serif);");
  }, 120_000);

  it("ships every font stack a brand can name in the built stylesheet", () => {
    const root = sharedPlainBuild();

    const assets = join(root, "build", "assets");
    const css = builtCss(assets);
    for (const token of ["--font-sans", "--font-serif", "--font-mono"]) {
      expect(css).toMatch(new RegExp(`${token}:\\s*\\S`));
    }
  }, 120_000);

  it("ships the paper rules the print tests rely on in the built stylesheet", () => {
    const root = sharedPlainBuild();

    const assets = join(root, "build", "assets");
    const css = builtCss(assets);
    // The minifier dropped a nested `@page` and the declarations beside it,
    // which printed without margins while the dev server looked right. The
    // sheet's size, its margins and the width a chart is drawn at are the
    // built artifact's contract.
    expect(css).toMatch(/@page\s*\{[^}]*size:\s*8\.5in 11in[^}]*\}/);
    expect(css).toMatch(/@page\s*\{[^}]*margin:\s*14mm 12mm[^}]*\}/);
    expect(css).toMatch(/--paper-content-width:\s*calc\(8\.5in - 24mm\)/);
    expect(css).toContain("print-color-adjust:exact");
  }, 120_000);

  it("ships the two self-hosted Geist faces as files the stylesheet names", () => {
    const root = sharedPlainBuild();

    const assets = join(root, "build", "assets");
    const names = readdirSync(assets);
    const built = (prefix: string): string => {
      const name = names.find(
        (candidate) =>
          candidate.startsWith(prefix) && candidate.endsWith(".woff2"),
      );
      if (!name)
        throw new Error(
          `expected ${prefix}*.woff2 in build/assets, got: ${names.join(", ")}`,
        );
      return name;
    };
    const geist = built("Geist-Variable-");
    const mono = built("GeistMono-Variable-");
    const vendored = (name: string): Buffer =>
      readFileSync(
        new URL(`../../src/web/src/assets/fonts/${name}`, import.meta.url),
      );
    // The built file is the vendored one, byte for byte — never a re-encode.
    expect(readFileSync(join(assets, geist))).toEqual(
      vendored("Geist-Variable.woff2"),
    );
    expect(readFileSync(join(assets, mono))).toEqual(
      vendored("GeistMono-Variable.woff2"),
    );

    const css = names
      .filter((name) => name.endsWith(".css"))
      .map((name) => readFileSync(join(assets, name), "utf8"))
      .join("");
    expect(css).toContain(geist);
    expect(css).toContain(mono);
  }, 120_000);

  it.each([
    [
      "a brand colour",
      "biac-e2e-build-brand-contrast-",
      '  brand: { colors: { background: { light: "#fdf6e3", dark: "#0a0a0a" } } },',
      "Invalid biac.config.ts:2:36 — brand.colors.background.light: #fdf6e3 against --chart-4 #cc79a7 measures 2.83:1, expected at least 3:1 (WCAG 2.2 SC 1.4.11) — change brand.colors.background.light",
    ],
    [
      "a palette colour",
      "biac-e2e-build-brand-palette-",
      '  brand: { palette: { light: ["#45a1bf"] } },',
      "Invalid biac.config.ts:2:31 — brand.palette.light[0]: #45a1bf against --background #ffffff measures 2.95:1, expected at least 3:1 (WCAG 2.2 SC 1.4.11) — change brand.palette.light[0]",
    ],
    [
      "a delta tone",
      "biac-e2e-build-brand-positive-",
      '  brand: { colors: { positive: { light: "#4ade80", dark: "#34d399" } } },',
      "Invalid biac.config.ts:2:34 — brand.colors.positive.light: #4ade80 against --background #ffffff measures 1.74:1, expected at least 4.5:1 (WCAG 2.2 SC 1.4.3) — change brand.colors.positive.light",
    ],
    [
      "a field surface",
      "biac-e2e-build-brand-field-",
      '  brand: { colors: { field: { light: "#f0f0f0", dark: "#171717" } } },',
      "Invalid biac.config.ts:2:31 — brand.colors.field.light: #f0f0f0 against --muted-foreground-faded #78716c measures 4.20:1, expected at least 4.5:1 (WCAG 2.2 SC 1.4.3) — change brand.colors.field.light",
    ],
  ])(
    "exits 1 naming %s under its contrast floor",
    (_what, prefix, brandLine, message) => {
      const root = makeTempProject(prefix);
      writeProjectFile(root, "pages/index.md", "# Branded\n");
      writeProjectFile(
        root,
        "biac.config.ts",
        `export default {\n${brandLine}\n};\n`,
      );

      const run = spawnSync(process.execPath, [biac, "build", root], {
        encoding: "utf8",
      });

      expect(run.status).toBe(1);
      expect(run.stderr).toContain(message);
    },
    120_000,
  );

  it("ships a page's front-matter brand in that page's own chunk", () => {
    const root = makeTempProject("biac-e2e-build-page-brand-");
    writeProjectFile(root, "pages/index.md", "# Home\n");
    writeProjectFile(
      root,
      "pages/branded.md",
      '---\nbrand:\n  palette:\n    dark: ["#60a5fa"]\n---\n# Branded\n',
    );

    execFileSync(process.execPath, [biac, "build", root], { encoding: "utf8" });

    const assets = join(root, "build", "assets");
    const carriers = readdirSync(assets).filter((name) =>
      readFileSync(join(assets, name), "utf8").includes("--chart-1: #60a5fa;"),
    );
    expect(carriers).toEqual([expect.stringMatching(/^branded-.*\.js$/)]);
    const html = readFileSync(join(root, "build", "index.html"), "utf8");
    expect(html).not.toContain("--chart-1: #60a5fa;");
  }, 120_000);

  it("ships translations resolved, without the i18next runtime", () => {
    const root = makeTempProject("biac-e2e-build-translations-");
    // Out of site search, whose chunk would carry the resolved title too:
    // this test counts the chunks the translations module ships in.
    writeProjectFile(
      root,
      "pages/index.md",
      "---\nindex: false\n---\n# {$translations.title}\n",
    );
    writeProjectFile(
      root,
      "translations.yaml",
      "en:\n  brand: Acme\n  title: $t(brand) weekly\nfr:\n  title: Hebdo\n",
    );

    execFileSync(process.execPath, [biac, "build", root], { encoding: "utf8" });

    const assets = join(root, "build/assets");
    const carriers = (text: string) =>
      readdirSync(assets).filter(
        (name) =>
          name.endsWith(".js") &&
          readFileSync(join(assets, name), "utf8").includes(text),
      );
    expect(carriers("Acme weekly")).toHaveLength(1);
    expect(carriers("Hebdo")).toEqual(carriers("Acme weekly"));
    expect(carriers("$t(brand)")).toEqual([]);
    expect(carriers("i18next")).toEqual([]);
  }, 120_000);

  it("fails the build on a malformed translations.yaml, naming its line", () => {
    const root = makeTempProject("biac-e2e-build-bad-translations-");
    writeProjectFile(root, "pages/index.md", "# {$translations.title}\n");
    writeProjectFile(root, "translations.yaml", "en:\n  title: T\n bad: 1\n");

    const run = () =>
      execFileSync(process.execPath, [biac, "build", root], {
        encoding: "utf8",
        stdio: "pipe",
      });

    expect(run).toThrow(/Invalid translations\.yaml:3:\d+/);
  }, 120_000);

  it("ships a query file only inside the chunk of the page that names it, directly or through another file", () => {
    const root = makeTempProject("biac-e2e-build-query-files-");
    writeProjectFile(root, "pages/index.md", "# Home\n");
    writeProjectFile(
      root,
      "pages/report.md",
      '# Report\n\n<Table data="/queries/totals" />\n',
    );
    writeProjectFile(
      root,
      "pages/share.md",
      "# Share\n\n```sql share\nselect * from {{/queries/outer}}\n```\n",
    );
    writeProjectFile(root, "queries/totals.sql", "select 'shipped-query'\n");
    writeProjectFile(
      root,
      "queries/outer.sql",
      "select * from {{/queries/inner}}\n",
    );
    writeProjectFile(root, "queries/inner.sql", "select 'nested-query'\n");
    writeProjectFile(root, "queries/unused.sql", "select 'never-shipped'\n");

    execFileSync(process.execPath, [biac, "build", root], { encoding: "utf8" });

    const build = join(root, "build");
    expect(carriersOf(build, "shipped-query")).toEqual([
      expect.stringMatching(/^assets\/report-.*\.js$/),
    ]);
    expect(carriersOf(build, "nested-query")).toEqual([
      expect.stringMatching(/^assets\/share-.*\.js$/),
    ]);
    expect(carriersOf(build, "never-shipped")).toEqual([]);
  }, 120_000);

  it("ships a partial's content inside the chunk of the page that includes it, and no copy of partials/", () => {
    const root = makeTempProject("biac-e2e-build-partials-");
    writeProjectFile(root, "pages/index.md", "# Home\n");
    writeProjectFile(
      root,
      "pages/report.md",
      '# Report\n\n<Partial file="/partials/note.md" />\n',
    );
    writeProjectFile(
      root,
      "partials/note.md",
      "Every figure on this page is sample data.\n",
    );
    writeProjectFile(root, "partials/unused.md", "Never included.\n");

    execFileSync(process.execPath, [biac, "build", root], { encoding: "utf8" });

    const build = join(root, "build");
    expect(
      carriersOf(build, "Every figure on this page is sample data."),
    ).toEqual([expect.stringMatching(/^assets\/report-.*\.js$/)]);
    expect(carriersOf(build, "Never included.")).toEqual([]);
    expect(existsSync(join(build, "partials"))).toBe(false);
  }, 120_000);

  it("ships a component's expanded body inside the chunk of the page that calls it, and no copy of components/", () => {
    const root = makeTempProject("biac-e2e-build-components-");
    writeProjectFile(root, "pages/index.md", "# Home\n");
    writeProjectFile(
      root,
      "pages/report.md",
      '# Report\n\n<KpiCard title="Revenue" />\n',
    );
    writeProjectFile(
      root,
      "components/KpiCard.md",
      "---\nattributes:\n  title:\n    type: string\n---\n\n## {{$title}}\n",
    );
    writeProjectFile(
      root,
      "components/Unused.md",
      "---\ndescription: Never called\n---\n\nNever called body.\n",
    );

    execFileSync(process.execPath, [biac, "build", root], { encoding: "utf8" });

    const build = join(root, "build");
    expect(carriersOf(build, "Revenue")).toEqual([
      expect.stringMatching(/^assets\/report-.*\.js$/),
    ]);
    expect(carriersOf(build, "Never called body.")).toEqual([]);
    expect(existsSync(join(build, "components"))).toBe(false);
  }, 120_000);

  it("exits 1 naming a page brand colour under its floor on the project brand", () => {
    const root = makeTempProject("biac-e2e-build-page-brand-contrast-");
    writeProjectFile(
      root,
      "biac.config.ts",
      'export default { brand: { colors: { primary: { light: "#154886", dark: "#60a5fa" } } } };\n',
    );
    writeProjectFile(
      root,
      "pages/index.md",
      '---\nbrand:\n  colors:\n    background: { light: "#3b5c99", dark: "#0a0a0a" }\n---\n# Home\n',
    );

    const run = spawnSync(process.execPath, [biac, "build", root], {
      encoding: "utf8",
    });

    expect(run.status).toBe(1);
    expect(run.stderr).toContain(
      "Invalid front-matter in pages/index.md — brand.colors.background.light: #3b5c99 against --primary #154886 measures 1.37:1, expected at least 3:1 (WCAG 2.2 SC 1.4.11) — change brand.colors.background.light",
    );
  }, 120_000);
});

describe("biac preview", () => {
  let root: string;
  let server: DevServer | undefined;

  beforeAll(() => {
    root = makeTempProject("biac-e2e-preview-");
    copyShippedProject(root);
    writeProjectFile(root, "data/gen.csv.js", LOADER);
    writeProjectFile(root, "data/shot.png", PNG_SIGNATURE);
    buildProject(root);
  }, 240_000);

  afterAll(() => {
    server?.kill();
  });

  it("serves the build: pages, ranged data reads, loader output, SPA fallback, clean SIGINT", async () => {
    server = await startBiacServer("preview", root);

    const page = await fetch(`${server.url}weekly-review`);
    expect(page.status).toBe(200);
    expect(page.headers.get("content-type")).toMatch(/^text\/html/);
    const shell = await page.text();
    expect(shell).toContain('id="root"');

    // duckdb-wasm reads parquet footers with ranged GETs; a 200 with the
    // whole file would break every parquet source in a static deploy.
    const parquet = join(root, "build", "data", "flights.parquet");
    const ranged = await fetch(`${server.url}data/flights.parquet`, {
      headers: { Range: "bytes=0-3" },
    });
    await expectParquetMagicRange(ranged, parquet);

    const generated = await fetch(`${server.url}data/gen.csv`);
    expect(generated.status).toBe(200);
    expect(generated.headers.get("content-type")).toBe("text/csv");
    expect(await generated.text()).toBe(LOADER_OUTPUT);
    // A page shows an image from data/ with the type a browser needs.
    const image = await fetch(`${server.url}data/shot.png`);
    expect(image.headers.get("content-type")).toBe("image/png");
    expect(Buffer.from(await image.arrayBuffer())).toEqual(PNG_SIGNATURE);
    // The loader source was never copied: its path falls through to the shell.
    const source = await fetch(`${server.url}data/gen.csv.js`);
    expect(await source.text()).toBe(shell);
    // So does a missing data file, typed as the shell it is.
    const missing = await fetch(`${server.url}data/nope.parquet`);
    expect(missing.headers.get("content-type")).toMatch(/^text\/html/);

    const unknown = await fetch(`${server.url}nope`);
    expect(unknown.status).toBe(200);
    expect(await unknown.text()).toBe(shell);

    const mcpGet = await fetch(`${server.url}mcp`);
    const mcpPost = await fetch(`${server.url}mcp`, { method: "POST" });
    expect(mcpGet.status).toBe(404);
    expect(mcpPost.status).toBe(404);

    expect(await server.stop()).toBe(0);
  }, 60_000);

  it("serves the exported widget module with a JavaScript media type and the spec baked", async () => {
    server = await startBiacServer("preview", root);

    const module = await fetch(`${server.url}widgets/revenue-by-region.js`);
    expect(module.status).toBe(200);
    expect(module.headers.get("content-type")).toMatch(/javascript/);
    const source = await module.text();
    expect(source).toContain("Revenue by region");
    // The engine rides beside the module as the SPA's emitted files, so a
    // host needs the module and that tree — a base64 payload would be the
    // 95 MB the module used to carry.
    expect(source).not.toContain("data:application/wasm;base64");
    const asset = /\.\.\/assets\/(duckdb-mvp-[^"']+\.wasm)/.exec(source)?.[1];
    expect(asset).toBeDefined();
    const wasm = await fetch(`${server.url}assets/${asset}`);
    expect(wasm.status).toBe(200);
    expect(wasm.headers.get("content-type")).toMatch(/wasm/);

    expect(await server.stop()).toBe(0);
  }, 60_000);

  // The SPA shell, a deep link through the SPA fallback, and a data file the build copies.
  const FRAMED_PATHS = ["", "weekly-review", "data/channels.csv"];

  function listOrigins(origins: readonly string[]): void {
    const config = readFileSync(join(root, "biac.config.ts"), "utf8");
    writeProjectFile(root, "biac.config.ts", withEmbedOrigins(config, origins));
  }

  async function framingPolicies(url: string): Promise<unknown[]> {
    return Promise.all(
      FRAMED_PATHS.map((path) => framingPolicy(`${url}${path}`)),
    );
  }

  it("denies every framer on the shell, a deep link and a data file when no origin is listed", async () => {
    server = await startBiacServer("preview", root);

    const policies = await framingPolicies(server.url);

    expect(policies).toEqual(FRAMED_PATHS.map(() => DENY_ALL));
    expect(await server.stop()).toBe(0);
  }, 60_000);

  it("keeps the policy on a 304, so a cached page is not framed under an earlier list", async () => {
    server = await startBiacServer("preview", root);

    const policies = await Promise.all(
      FRAMED_PATHS.map((path) =>
        revalidatedFramingPolicy(`${server!.url}${path}`),
      ),
    );

    expect(policies).toEqual(
      FRAMED_PATHS.map(() => ({ status: 304, ...DENY_ALL })),
    );
    expect(await server.stop()).toBe(0);
  }, 60_000);

  it("allows exactly the origins biac.config.ts lists", async () => {
    listOrigins(["http://localhost:8901"]);
    server = await startBiacServer("preview", root);

    const policies = await framingPolicies(server.url);

    expect(policies).toEqual(
      FRAMED_PATHS.map(() => ({
        csp: "frame-ancestors http://localhost:8901",
        xfo: "DENY",
      })),
    );
    expect(await server.stop()).toBe(0);
  }, 60_000);

  describe("the dataOrigins grant — /data/ reads, /widgets/ imports and /assets/ engine files", () => {
    const LISTED = "http://127.0.0.1:8901";
    const UNLISTED = "http://127.0.0.1:8902";
    const READS: [string, CorsRequestInit][] = [
      ["data/channels.csv", {}],
      ["data/flights.parquet", { headers: { Range: "bytes=0-3" } }],
      ["data/flights.parquet", { method: "HEAD" }],
      ["data/gen.csv", {}],
      ["widgets/revenue-by-region.js", { method: "HEAD" }],
    ];

    /** The wasm a host fetches when it imports the shipped module. */
    function engineAssetPath(): string {
      const module = readFileSync(
        join(root, "build", "widgets", "revenue-by-region.js"),
        "utf8",
      );
      const asset = /\.\.\/assets\/(duckdb-mvp-[^"']+\.wasm)/.exec(module)?.[1];
      if (!asset) throw new Error("the module names no duckdb wasm asset");
      return `assets/${asset}`;
    }

    /** Fetches `path` once, then revalidates by ETag: a 304 keeps the origin. */
    async function expectRevalidatedByEtag(path: string): Promise<void> {
      const url = `${server!.url}${path}`;
      const first = await fetch(url, { headers: { Origin: LISTED } });
      await first.arrayBuffer();

      const revalidated = await corsPolicy(url, LISTED, {
        headers: { "If-None-Match": first.headers.get("etag") ?? "" },
      });

      expect(revalidated).toMatchObject({ status: 304, allowOrigin: LISTED });
    }

    beforeAll(() => {
      const config = readFileSync(join(root, "biac.config.ts"), "utf8");
      writeProjectFile(
        root,
        "biac.config.ts",
        withEmbedOrigins(config, [LISTED], "dataOrigins"),
      );
    });

    it("echoes the listed origin on a file, a range, a HEAD, a loader output and the engine's assets", async () => {
      server = await startBiacServer("preview", root);

      const reads: [string, CorsRequestInit][] = [
        ...READS,
        [engineAssetPath(), {}],
      ];
      const policies = await Promise.all(
        reads.map(([path, init]) =>
          corsPolicy(`${server!.url}${path}`, LISTED, init),
        ),
      );

      expect(policies.map(({ status }) => status)).toEqual([
        200, 206, 200, 200, 200, 200,
      ]);
      for (const policy of policies) {
        expect(policy).toMatchObject({
          allowOrigin: LISTED,
          exposeHeaders: "Content-Range, Accept-Ranges",
        });
        expect(policy.vary).toContain("Origin");
      }
      expect(await server.stop()).toBe(0);
    }, 60_000);

    it("refuses an unlisted origin on a file, the widget module and its engine, and every origin on a page", async () => {
      server = await startBiacServer("preview", root);

      const unlisted = await corsPolicy(
        `${server.url}data/channels.csv`,
        UNLISTED,
      );
      const widget = await corsPolicy(
        `${server.url}widgets/revenue-by-region.js`,
        UNLISTED,
        { method: "HEAD" },
      );
      const engine = await corsPolicy(
        `${server.url}${engineAssetPath()}`,
        UNLISTED,
      );
      const page = await corsPolicy(`${server.url}weekly-review`, LISTED);

      expect(unlisted.allowOrigin).toBeNull();
      expect(widget.allowOrigin).toBeNull();
      expect(widget.vary).toBe("Origin");
      expect(engine.allowOrigin).toBeNull();
      expect(engine.vary).toContain("Origin");
      expect(page.allowOrigin).toBeNull();
      expect(await server.stop()).toBe(0);
    }, 60_000);

    it("keeps the allowed origin on a 304", async () => {
      server = await startBiacServer("preview", root);
      await expectRevalidatedByEtag("data/channels.csv");
      expect(await server.stop()).toBe(0);
    }, 60_000);

    it("keeps the allowed origin on the widget module's 304", async () => {
      server = await startBiacServer("preview", root);
      await expectRevalidatedByEtag("widgets/revenue-by-region.js");
      expect(await server.stop()).toBe(0);
    }, 60_000);
  });

  it("exits 1 naming an origin with a path at its line and column", () => {
    listOrigins(["https://example.com/path"]);

    const run = spawnSync(process.execPath, [biac, "preview", root], {
      encoding: "utf8",
    });

    expect(run.status).toBe(1);
    expect(run.stderr).toMatch(
      /Invalid biac\.config\.ts:\d+:\d+ — embed\.origins\[0\]: expected an origin "scheme:\/\/host\[:port\]" \(http or https, no path, no wildcard\), got "https:\/\/example\.com\/path"/,
    );
  });

  it("exits 1 naming the missing build and the fix", () => {
    const empty = makeTempProject("biac-e2e-preview-empty-");

    const run = spawnSync(process.execPath, [biac, "preview", empty], {
      encoding: "utf8",
    });

    expect(run.status).toBe(1);
    expect(run.stderr).toContain(join(empty, "build"));
    expect(run.stderr).toContain("run `biac build` first");
  });
});

describe("biac preview under a configured base", () => {
  const LISTED = "http://127.0.0.1:8901";
  let root: string;
  let server: DevServer | undefined;

  beforeAll(() => {
    root = makeTempProject("biac-e2e-preview-base-");
    copyShippedProject(root);
    // base is baked at build — vite emits asset URLs beneath it — so the
    // config names it before buildProject, with the dataOrigins grant.
    const config = readFileSync(join(root, "biac.config.ts"), "utf8");
    writeProjectFile(
      root,
      "biac.config.ts",
      config.replace(
        /\n};\s*$/,
        `\n  base: "/bi-as-code/",\n  embed: { dataOrigins: ${JSON.stringify([LISTED])} },\n};\n`,
      ),
    );
    buildProject(root);
  }, 240_000);

  afterAll(() => {
    server?.kill();
  });

  it("serves the shell, a deep link and ranged data reads under the base only", async () => {
    server = await startBiacServer("preview", root);
    const url = `${server.url}bi-as-code/`;

    const shell = await fetch(url);
    expect(shell.status).toBe(200);
    expect(await shell.text()).toContain('id="root"');

    const deepLink = await fetch(`${url}weekly-review`);
    expect(deepLink.status).toBe(200);
    expect(await deepLink.text()).toContain('id="root"');

    // vite answers the host root with a redirect into the base.
    const rootResponse = await fetch(server.url, { redirect: "manual" });
    expect(rootResponse.status).toBe(302);
    expect(rootResponse.headers.get("location")).toBe("/bi-as-code/");

    const ranged = await fetch(`${url}data/flights.parquet`, {
      headers: { Range: "bytes=0-3" },
    });
    expect(ranged.status).toBe(206);
    expect(ranged.headers.get("content-type")).toBe(
      "application/vnd.apache.parquet",
    );
    expect(await ranged.text()).toBe("PAR1");

    // Nothing answers outside the base: the root-absolute data URL 404s.
    const unprefixed = await fetch(`${server.url}data/flights.parquet`, {
      headers: { Range: "bytes=0-3" },
    });
    expect(unprefixed.status).toBe(404);

    expect(await server.stop()).toBe(0);
  }, 60_000);

  it("answers the dataOrigins grant under the base", async () => {
    server = await startBiacServer("preview", root);
    const url = `${server.url}bi-as-code/`;

    const file = await corsPolicy(`${url}data/channels.csv`, LISTED);
    const ranged = await corsPolicy(`${url}data/flights.parquet`, LISTED, {
      headers: { Range: "bytes=0-3" },
    });
    const widget = await corsPolicy(
      `${url}widgets/revenue-by-region.js`,
      LISTED,
      { method: "HEAD" },
    );
    const unlisted = await corsPolicy(
      `${url}data/channels.csv`,
      "http://127.0.0.1:8902",
    );
    const page = await corsPolicy(`${url}weekly-review`, LISTED);

    expect(file).toMatchObject({
      status: 200,
      allowOrigin: LISTED,
      exposeHeaders: "Content-Range, Accept-Ranges",
      vary: "Origin",
    });
    expect(ranged).toMatchObject({ status: 206, allowOrigin: LISTED });
    expect(widget.allowOrigin).toBe(LISTED);
    expect(unlisted.allowOrigin).toBeNull();
    expect(page.allowOrigin).toBeNull();
    expect(await server.stop()).toBe(0);
  }, 60_000);

  it("serves the self-hosted Geist face under the base, with the host origin's CORS grant", async () => {
    server = await startBiacServer("preview", root);
    const assets = join(root, "build", "assets");
    const css = builtCss(assets);
    // The base is baked into every asset URL in the built stylesheet.
    const href = /(\/bi-as-code\/assets\/Geist-Variable-[^)"']+\.woff2)/.exec(
      css,
    )?.[1];
    if (!href)
      throw new Error(
        `expected the built stylesheet to name the Geist face under /bi-as-code/, got: ${
          css.match(/url\([^)]+\.woff2\)/g)?.join(", ") ?? "no woff2 url"
        }`,
      );

    const face = await fetch(new URL(href, server.url), {
      headers: { Origin: LISTED },
    });

    expect(face.status).toBe(200);
    expect(face.headers.get("content-type")).toBe("font/woff2");
    expect(face.headers.get("access-control-allow-origin")).toBe(LISTED);
    expect((await face.arrayBuffer()).byteLength).toBe(69_488);
    expect(await server.stop()).toBe(0);
  }, 60_000);
});
