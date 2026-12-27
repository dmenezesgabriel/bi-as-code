import { describe, expect, it } from "vitest";
import { staticHostPlugins } from "./static-plugins.js";

describe("staticHostPlugins", () => {
  it("returns the framing, data, widget, engine CORS, data media-type and compression plugins in that order", () => {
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
      "biac:preview-compression",
      "biac:preview-mcp-absent",
    ]);
  });

  it("mounts a 404 for /mcp on the static host", () => {
    const plugin = staticHostPlugins("/sales/", "/site/build", {
      origins: [],
      dataOrigins: [],
    }).at(-1)!;
    const hook = plugin.configurePreviewServer;
    if (typeof hook !== "function") throw new Error("expected a preview hook");
    const handlers: Array<(req: unknown, res: unknown) => void> = [];
    let mountedPath = "";
    hook.call(
      {} as never,
      {
        middlewares: {
          use: (
            path: string,
            handler: (req: unknown, res: unknown) => void,
          ) => {
            mountedPath = path;
            handlers.push(handler);
          },
        },
      } as never,
    );

    expect(plugin.name).toBe("biac:preview-mcp-absent");
    expect(mountedPath).toBe("/sales/mcp");
    const status: { code?: number; body?: string } = {};
    const res = {
      set statusCode(code: number) {
        status.code = code;
      },
      setHeader: () => undefined,
      end: (body?: string) => {
        status.body = body;
      },
    };
    handlers[0]!({}, res);
    expect(status).toEqual({ code: 404, body: "Not found" });
  });
});
