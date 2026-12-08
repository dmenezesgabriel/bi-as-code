import { describe, expect, it } from "vitest";
import storybookConfig from "./main";
import { APP_CACHE_DIR, STORYBOOK_CACHE_DIR } from "./vite-cache";

/**
 * Two Vite instances share `src/web` as their root: `bin/biac dev` and
 * Storybook. Their dep caches must be separate directories, or stopping one
 * mid-optimize leaves a `deps_temp_*` the other discards on its next start.
 */
describe("the Storybook Vite cache", () => {
  it("is an absolute path under the repo's .cache, outside the app's node_modules/.vite", () => {
    expect(STORYBOOK_CACHE_DIR.startsWith("/")).toBe(true);
    expect(
      STORYBOOK_CACHE_DIR.endsWith("node_modules/.cache/storybook-vite"),
    ).toBe(true);
    expect(STORYBOOK_CACHE_DIR.startsWith(`${APP_CACHE_DIR}/`)).toBe(false);
  });

  it("reaches the config Storybook actually starts Vite with", async () => {
    const merged = await storybookConfig.viteFinal!({}, {
      configType: "DEVELOPMENT",
    } as never);

    expect(merged.cacheDir).toBe(STORYBOOK_CACHE_DIR);
  });
});
