import { describe, expect, it } from "vitest";
import { staticHostPlugins } from "./static-plugins.js";

describe("staticHostPlugins", () => {
  it("returns the framing, data, widget, engine CORS and data media-type plugins in that order", () => {
    const plugins = staticHostPlugins("/", "/site/build", {
      origins: [],
      dataOrigins: [],
    });

    expect(plugins.map((plugin) => plugin.name)).toEqual([
      "biac:preview-framing-policy",
      "biac:preview-data-cors",
      "biac:preview-module-cors",
      "biac:preview-engine-cors",
      "biac:preview-extensions-cors",
      "biac:preview-data-media-types",
    ]);
  });
});
