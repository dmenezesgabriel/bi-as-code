import { expect } from "vitest";

/**
 * The config contract both `biac dev` and `biac build` must hand vite: the
 * SPA's own config file, with the pages pipeline mounted as a named plugin.
 * One assertion so a change to the pipeline's plugin name or config path
 * fails both commands together, not one at a time.
 *
 * @example
 * expectPagesViteConfig(createServer.mock.calls[0]![0]);
 */
export function expectPagesViteConfig(config: {
  configFile?: string;
  plugins: { name: string }[];
}): void {
  expect(config.configFile).toMatch(/src[/\\]web[/\\]vite\.config\.ts$/);
  expect(config.plugins.map((plugin) => plugin.name)).toEqual(
    expect.arrayContaining(["biac:pages"]),
  );
}
