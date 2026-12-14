import { describe, expect, it } from "vitest";
import { sourceMap } from "./source-map.js";

const LOCATION = "biac.config.ts";

describe("sourceMap", () => {
  it("yields an empty map when no source is declared", () => {
    expect(sourceMap(undefined, LOCATION)).toEqual({});
    expect(sourceMap({}, LOCATION)).toEqual({});
  });

  it("maps a source name to its validated URL", () => {
    const sources = sourceMap(
      { warehouse: { url: "https://data.example.com/warehouse.duckdb" } },
      LOCATION,
    );

    expect(sources).toEqual({
      warehouse: { url: "https://data.example.com/warehouse.duckdb" },
    });
  });

  it("keeps a signed URL's query string, which is the credential", () => {
    const signed =
      "https://bucket.example.com/w.duckdb?X-Amz-Signature=abc123&X-Amz-Expires=900";

    expect(sourceMap({ warehouse: { url: signed } }, LOCATION)).toEqual({
      warehouse: { url: signed },
    });
  });

  it("accepts a plain http URL, which a dev source can be", () => {
    expect(
      sourceMap({ local: { url: "http://127.0.0.1:8901/w.duckdb" } }, LOCATION),
    ).toEqual({ local: { url: "http://127.0.0.1:8901/w.duckdb" } });
  });

  it("throws naming the location and shape when sources is not a mapping", () => {
    expect(() =>
      sourceMap("https://data.example.com/w.duckdb", LOCATION),
    ).toThrow(/Invalid biac\.config\.ts — sources: expected .*got /);
  });

  it("throws naming the entry when it is a bare string", () => {
    expect(() =>
      sourceMap({ warehouse: "https://example.com/w.duckdb" }, LOCATION),
    ).toThrow(/sources\.warehouse: expected an object with a url field/);
  });

  it("throws naming an empty source name", () => {
    expect(() =>
      sourceMap({ "": { url: "https://example.com/w.duckdb" } }, LOCATION),
    ).toThrow(/sources: expected a non-empty source name, got ""/);
  });

  it("throws naming the value when url is not a string", () => {
    expect(() => sourceMap({ warehouse: { url: 42 } }, LOCATION)).toThrow(
      /sources\.warehouse\.url: expected a string URL or a "data\/…" path, got 42/,
    );
  });

  it("accepts a project-relative data path, normalized for the site base", () => {
    expect(
      sourceMap({ warehouse: { url: "./data/warehouse.duckdb" } }, LOCATION),
    ).toEqual({ warehouse: { url: "data/warehouse.duckdb" } });
  });

  it("refuses a relative path outside data/, or a file that is not a database", () => {
    const shape =
      /expected an absolute http\(s\) URL or a "data\/…" \.duckdb path/;

    expect(() =>
      sourceMap({ warehouse: { url: "../data/w.duckdb" } }, LOCATION),
    ).toThrow(shape);
    expect(() =>
      sourceMap({ warehouse: { url: "/data/w.duckdb" } }, LOCATION),
    ).toThrow(shape);
    expect(() =>
      sourceMap({ warehouse: { url: "data/warehouse.csv" } }, LOCATION),
    ).toThrow(shape);
  });

  it("refuses a scheme the browser cannot attach", () => {
    const shape =
      /expected an absolute http\(s\) URL or a "data\/…" \.duckdb path/;

    expect(() =>
      sourceMap({ warehouse: { url: "ftp://example.com/w.duckdb" } }, LOCATION),
    ).toThrow(shape);
    expect(() =>
      sourceMap({ warehouse: { url: "javascript:alert(1)" } }, LOCATION),
    ).toThrow(shape);
  });

  it("refuses user info, which is a password in a tracked file", () => {
    expect(() =>
      sourceMap(
        { warehouse: { url: "https://user:pass@example.com/w.duckdb" } },
        LOCATION,
      ),
    ).toThrow(
      /sources\.warehouse\.url: expected a URL without user info, got "https:\/\/user:pass@example\.com\/w\.duckdb"/,
    );
  });

  it("throws for a key an entry does not have, naming the key", () => {
    expect(() =>
      sourceMap(
        { warehouse: { url: "https://example.com/w.duckdb", token: "secret" } },
        LOCATION,
      ),
    ).toThrow(/sources\.warehouse\.token: unknown key, expected one of url/);
  });

  it("keeps a source named __proto__ as an own entry", () => {
    const spec = JSON.parse('{"__proto__": {"url": "data/w.duckdb"}}');

    const sources = sourceMap(spec, LOCATION);

    expect(Object.keys(sources)).toEqual(["__proto__"]);
    expect(sources["__proto__"]).toEqual({ url: "data/w.duckdb" });
  });

  it("labels errors with the declaring source", () => {
    expect(() => sourceMap({ warehouse: { url: 42 } }, "pages/a.md")).toThrow(
      /Invalid pages\/a\.md — sources\.warehouse\.url/,
    );
  });
});
