import { describe, expect, it } from "vitest";
import { getWebMcpContext } from "./webmcp-context";

const fakeContext = {
  registerTool: async () => undefined,
};

describe("getWebMcpContext", () => {
  it("returns undefined when no document exists", () => {
    expect(getWebMcpContext(undefined)).toBeUndefined();
  });

  it("returns undefined when the browser has no modelContext", () => {
    expect(getWebMcpContext({})).toBeUndefined();
  });

  it("returns undefined when modelContext has no registerTool function", () => {
    expect(getWebMcpContext({ modelContext: {} })).toBeUndefined();
    expect(
      getWebMcpContext({ modelContext: { registerTool: "yes" } }),
    ).toBeUndefined();
  });

  it("returns the live modelContext so registerTool keeps its receiver", () => {
    const target = { modelContext: fakeContext };

    expect(getWebMcpContext(target)).toBe(fakeContext);
  });
});
