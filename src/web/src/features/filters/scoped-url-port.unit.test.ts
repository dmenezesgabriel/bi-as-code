import { describe, expect, it } from "vitest";
import { FakeFilterUrlPort } from "./fake-url-port";
import { scopedUrlPort } from "./scoped-url-port";

describe("scopedUrlPort", () => {
  it("hides the shadowed params and keeps every other", () => {
    const port = scopedUrlPort(new FakeFilterUrlPort("?region=West&q=zzz"), [
      "region",
    ]);

    expect(port.read()?.searchParams.get("region")).toBeNull();
    expect(port.read()?.searchParams.get("q")).toBe("zzz");
  });

  it("drops every write, so a scoped value never reaches the URL", () => {
    const inner = new FakeFilterUrlPort("?q=zzz");
    const port = scopedUrlPort(inner, ["region"]);
    const url = port.read()!;
    url.searchParams.set("region", "North");

    port.write(url);

    expect(inner.written).toEqual([]);
    expect(inner.read()?.searchParams.get("region")).toBeNull();
  });

  it("copies per read, so hiding never reaches the underlying URL", () => {
    const inner = new FakeFilterUrlPort("?region=West");

    scopedUrlPort(inner, ["region"]).read();

    expect(inner.read()?.searchParams.get("region")).toBe("West");
  });

  it("reads undefined when there is no URL to scope", () => {
    expect(scopedUrlPort(new FakeFilterUrlPort(), []).read()).toBeUndefined();
  });
});
