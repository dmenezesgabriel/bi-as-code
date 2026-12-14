import { describe, expect, it } from "vitest";
import { dataUrl } from "./data-url";

describe("dataUrl", () => {
  it("resolves a project data path under the deployment's base", () => {
    expect(dataUrl("data/orders.csv", "https://site.example.com/biac/")).toBe(
      "https://site.example.com/biac/data/orders.csv",
    );
  });

  it("adds the trailing slash a slash-less base needs", () => {
    expect(dataUrl("data/w.duckdb", "https://site.example.com/biac")).toBe(
      "https://site.example.com/biac/data/w.duckdb",
    );
  });

  it("leaves an absolute URL reachable as it is", () => {
    expect(
      dataUrl("https://cdn.example.com/w.duckdb", "https://site.example.com/"),
    ).toBe("https://cdn.example.com/w.duckdb");
  });

  it("keeps a signed URL's query string, which is the credential", () => {
    expect(
      dataUrl(
        "https://cdn.example.com/w.duckdb?X-Amz-Signature=abc",
        "https://site.example.com/",
      ),
    ).toBe("https://cdn.example.com/w.duckdb?X-Amz-Signature=abc");
  });
});
