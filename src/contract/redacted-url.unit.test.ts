import { describe, expect, it } from "vitest";
import { redactedUrl } from "./redacted-url.js";

describe("redactedUrl", () => {
  it("drops a query string, and the signature in it, from a signed URL", () => {
    expect(
      redactedUrl(
        "https://data.example.com/w.duckdb?X-Amz-Signature=abc123&X-Amz-Date=x",
      ),
    ).toBe("https://data.example.com/w.duckdb?<redacted>");
  });

  it("drops user info and keeps scheme, host and path", () => {
    expect(
      redactedUrl("https://user:secret@data.example.com/w.duckdb?token=abc"),
    ).toBe("https://data.example.com/w.duckdb?<redacted>");
  });

  it("keeps a URL that carries no query string as it is", () => {
    expect(redactedUrl("https://data.example.com/w.duckdb")).toBe(
      "https://data.example.com/w.duckdb",
    );
  });

  it("leaves a data/ relative path unchanged", () => {
    expect(redactedUrl("data/w.duckdb")).toBe("data/w.duckdb");
  });
});
