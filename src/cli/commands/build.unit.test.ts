import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { build, parseBuildArgs } from "./build.js";
import type { ExportedWidgetModule } from "../../engine/widget-exports.js";
import { expectPagesViteConfig } from "../../../test/lib/pages-vite-config.js";

const {
  viteBuild,
  widgetExportsFromPages,
  ensureShell,
  materializeShell,
  copyShellToRoutes,
} = vi.hoisted(() => ({
  viteBuild: vi.fn(),
  widgetExportsFromPages: vi.fn<() => ExportedWidgetModule[]>(() => []),
  ensureShell: vi.fn(async () => ({
    dir: "/cache/shell/key",
    engineAssets: new Map<string, string>(),
  })),
  materializeShell: vi.fn(async () => undefined),
  copyShellToRoutes: vi.fn(async () => undefined),
}));

vi.mock("vite", () => ({ build: viteBuild }));
vi.mock("../../engine/shell-build.js", () => ({
  ensureShell,
  materializeShell,
}));
vi.mock("../../engine/build-route-pages.js", () => ({
  copyShellToRoutes,
}));
vi.mock("../../engine/widget-exports.js", () => ({
  widgetExportsFromPages,
  widgetEntrySource: (
    module: { name: string },
    runtime: Record<string, string>,
  ) => `entry:${module.name}:${runtime.mountWidget}`,
}));

afterEach(() => {
  vi.restoreAllMocks();
  viteBuild.mockReset();
  widgetExportsFromPages.mockReset();
  widgetExportsFromPages.mockImplementation(() => []);
  ensureShell.mockClear();
  materializeShell.mockClear();
  copyShellToRoutes.mockClear();
});

describe("parseBuildArgs", () => {
  it("defaults to the current directory", () => {
    expect(parseBuildArgs([])).toEqual({ projectRoot: process.cwd() });
  });

  it("resolves a positional project root", () => {
    expect(parseBuildArgs(["site"]).projectRoot).toBe(`${process.cwd()}/site`);
  });

  it("rejects more than one project root, naming the command", () => {
    expect(() => parseBuildArgs(["a", "b"])).toThrow("biac build");
  });

  it("rejects unknown flags", () => {
    expect(() => parseBuildArgs(["--out", "x"])).toThrow();
  });
});

describe("build", () => {
  it("ensures the prebuilt shell, then builds only the project module into <project>/build", async () => {
    viteBuild.mockResolvedValue(undefined);
    vi.spyOn(console, "log").mockImplementation(() => undefined);

    await build(["site"]);

    expect(ensureShell).toHaveBeenCalledWith({
      webConfig: expect.stringMatching(/src[/\\]web[/\\]vite\.config\.ts$/),
      base: "/",
      bundledExtensions: expect.any(Boolean),
    });
    const config = viteBuild.mock.calls[0]![0];
    expectPagesViteConfig(config);
    expect(config.build.outDir).toBe(join(process.cwd(), "site", "build"));
    expect(config.build.emptyOutDir).toBe(true);
    expect(config.build.rollupOptions.input).toMatch(
      /src[/\\]web[/\\]src[/\\]project-entry\.ts$/,
    );
    expect(config.build.rollupOptions.preserveEntrySignatures).toBe("strict");
    expect(config.build.rollupOptions.output.entryFileNames).toBe(
      "assets/project.js",
    );
    expect(
      config.build.rollupOptions.output.codeSplitting.groups.map(
        (group: { name: string }) => group.name,
      ),
    ).toEqual(["jsx-runtime"]);
    expect(materializeShell).toHaveBeenCalled();
    expect(copyShellToRoutes).toHaveBeenCalled();
  });

  it("prints the output directory once the bundle is written", async () => {
    viteBuild.mockResolvedValue(undefined);
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);

    await build(["site"]);

    expect(log).toHaveBeenCalledWith(
      expect.stringContaining(join(process.cwd(), "site", "build")),
    );
  });
});

describe("build — widget modules", () => {
  const revenueByRegion = {
    name: "revenue-by-region",
    file: "pages/orders-dashboard.md",
    spec: {
      widget: "BarChart",
      props: {},
      sqlBlocks: [],
      sqlTables: {},
      cards: true,
    },
  };

  it("runs no second build when no page declares an export", async () => {
    viteBuild.mockResolvedValue(undefined);
    vi.spyOn(console, "log").mockImplementation(() => undefined);

    await build(["site"]);

    expect(viteBuild).toHaveBeenCalledTimes(1);
  });

  it("sweeps the exports after the SPA build, whose vite error names a broken page", async () => {
    viteBuild.mockResolvedValue(undefined);
    vi.spyOn(console, "log").mockImplementation(() => undefined);

    await build(["site"]);

    expect(viteBuild.mock.invocationCallOrder[0]!).toBeLessThan(
      widgetExportsFromPages.mock.invocationCallOrder[0]!,
    );
  });

  it("emits one library-mode build beside the SPA, into build/ without emptying it", async () => {
    viteBuild.mockResolvedValue(undefined);
    widgetExportsFromPages.mockReturnValue([revenueByRegion]);
    vi.spyOn(console, "log").mockImplementation(() => undefined);

    await build(["site"]);

    expect(viteBuild).toHaveBeenCalledTimes(2);
    const config = viteBuild.mock.calls[1]![0];
    expect(config.base).toBe("");
    expect(config.define).toEqual({
      "process.env.NODE_ENV": '"production"',
      "global.process.env.NODE_ENV": '"production"',
      "globalThis.process.env.NODE_ENV": '"production"',
      "process.env": "{}",
      "global.process.env": "{}",
      "globalThis.process.env": "{}",
    });
    expect(config.build.outDir).toBe(join(process.cwd(), "site", "build"));
    expect(config.build.emptyOutDir).toBe(false);
    expect(config.build.assetsDir).toBe("assets");
    const entry = config.build.lib.entry["revenue-by-region"];
    expect(Object.keys(config.build.lib.entry)).toEqual(["revenue-by-region"]);
    expect(config.build.lib.formats).toEqual(["es"]);
    expect(entry).toMatch(/revenue-by-region\.js$/);
    expect(config.build.rollupOptions.output).toEqual({
      entryFileNames: "widgets/[name].js",
      chunkFileNames: "widgets/[name]-[hash].js",
      assetFileNames: "assets/[name]-[hash][extname]",
    });
  });

  it("logs each emitted widget module's path", async () => {
    viteBuild.mockResolvedValue(undefined);
    widgetExportsFromPages.mockReturnValue([revenueByRegion]);
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);

    await build(["site"]);

    expect(log).toHaveBeenCalledWith(
      expect.stringContaining(join("widgets", "revenue-by-region.js")),
    );
  });
});
