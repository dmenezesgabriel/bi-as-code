// @vitest-environment node
import { describe, expect, it } from "vitest";
import storybookConfig from "./main";

async function viteFinalFor(
  configType: "DEVELOPMENT" | "PRODUCTION",
  config: Record<string, unknown> = {},
) {
  return storybookConfig.viteFinal!(config as never, { configType } as never);
}

function pluginNames(plugins: unknown): string[] {
  if (!Array.isArray(plugins)) return [];
  return plugins.flatMap((plugin: unknown): string[] => {
    if (Array.isArray(plugin)) return pluginNames(plugin);
    if (typeof plugin !== "object" || plugin === null || !("name" in plugin))
      return [];
    const name = (plugin as { name?: unknown }).name;
    return typeof name === "string" ? [name] : [];
  });
}

/**
 * The static sweep runs a build where the stories used to run against the
 * dev server: dev-only folds and CSS token strings must match that server,
 * while the dev server itself must keep Vite's HMR (`/mcp`).
 */
describe("Storybook viteFinal", () => {
  it("keeps the dev-server environment and CSS tokens in the static build", async () => {
    // Act
    const merged = await viteFinalFor("PRODUCTION");

    // Assert
    expect(merged.define).toMatchObject({
      "import.meta.env.DEV": "true",
      "import.meta.env.PROD": "false",
      "import.meta.env.MODE": '"development"',
    });
    expect(merged.define?.["import.meta.hot"]).toContain("dispose()");
    expect(merged.build?.cssMinify).toBe(false);
  });

  it("replaces the app's Tailwind plugin in the static build", async () => {
    // Arrange
    const config = {
      plugins: [
        { name: "@tailwindcss/vite:scan" },
        { name: "biac:chart-source-fixes" },
      ],
    };

    // Act
    const merged = await viteFinalFor("PRODUCTION", config);

    // Assert
    const names = pluginNames(merged.plugins);
    expect(names).toContain("biac:chart-source-fixes");
    expect(
      names.filter((name) => name === "@tailwindcss/vite:scan"),
    ).toHaveLength(1);
    expect(names).toContain("@tailwindcss/vite:generate:build");
  });

  it("leaves the dev server's Vite HMR and CSS untouched", async () => {
    // Act
    const merged = await viteFinalFor("DEVELOPMENT");

    // Assert
    expect(merged.define?.["import.meta.hot"]).toBeUndefined();
    expect(merged.define?.["import.meta.env.DEV"]).toBeUndefined();
    expect(merged.build?.cssMinify).toBeUndefined();
  });
});
