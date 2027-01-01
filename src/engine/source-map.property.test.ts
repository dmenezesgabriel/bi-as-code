import { normalize } from "node:path/posix";
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { sourceMap } from "./source-map.js";

/**
 * One rule defines a declared source: whatever survives parsing is a database
 * the browser can reach — an absolute, http(s) URL without user info, or a
 * project-relative `data/…duckdb` path that resolves under the deployment's
 * base — and everything else is a located error naming the entry. The rule
 * matters because the parsed map crosses to the browser and is used to build
 * SQL.
 */

const LOCATION = "biac.config.ts";

/** The docs deployment's base, so a resolved path is checked below a prefix. */
const BASE = "https://site.example.com/bi-as-code/";

const name = fc.string({ minLength: 1, maxLength: 20 }).filter((s) => s !== "");

const host = fc.constantFrom("example.com", "127.0.0.1:8901", "s3.example.net");

const path = fc.constantFrom(
  "/w.duckdb",
  "/nested/w.duckdb",
  "/w.duckdb?X-Amz-Signature=abc",
  "/w.duckdb?token=a%20b",
  "/a b/w.duckdb",
);

const acceptedUrl = fc
  .tuple(fc.constantFrom("http", "https"), host, path)
  .map(([scheme, h, p]) => `${scheme}://${h}${p}`);

const acceptedDataPath = fc
  .tuple(
    fc.constantFrom("", "./", "././"),
    fc.constantFrom("w.duckdb", "raw/orders.duckdb"),
  )
  .map(([prefix, rest]) => `${prefix}data/${rest}`);

/** What the contract allows, stated without the parser: a source the browser can reach. */
function attachable(value: string): boolean {
  if (/^data\/[^/].*\.duckdb$/i.test(normalize(value))) return true;
  try {
    const url = new URL(value);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      url.username === "" &&
      url.password === ""
    );
  } catch {
    return false;
  }
}

describe("sourceMap invariants", () => {
  it("returns any accepted URL unchanged and absolute, without user info", () => {
    fc.assert(
      fc.property(name, acceptedUrl, (sourceName, url) => {
        const parsed = sourceMap({ [sourceName]: { url } }, LOCATION);

        expect(parsed[sourceName]).toEqual({ url });
        const resolved = new URL(parsed[sourceName]!.url);
        expect(["http:", "https:"]).toContain(resolved.protocol);
        expect(resolved.username).toBe("");
        expect(resolved.password).toBe("");
      }),
    );
  });

  it("normalizes an accepted data path, and it resolves inside the site base", () => {
    fc.assert(
      fc.property(name, acceptedDataPath, (sourceName, value) => {
        const parsed = sourceMap({ [sourceName]: { url: value } }, LOCATION);
        const declared = parsed[sourceName]!.url;

        expect(declared).toBe(normalize(value));
        expect(declared.startsWith("data/")).toBe(true);
        expect(new URL(declared, BASE).href.startsWith(BASE)).toBe(true);
      }),
    );
  });

  it("keeps every declared name, mapped to its own URL", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(name, { minLength: 1, maxLength: 6 }),
        fc.array(fc.oneof(acceptedUrl, acceptedDataPath), {
          minLength: 6,
          maxLength: 6,
        }),
        (names, urls) => {
          const spec = Object.fromEntries(
            names.map((sourceName, index) => [
              sourceName,
              { url: normalize(urls[index]!) },
            ]),
          );

          // A JavaScript object reorders integer-like keys, so the contract is
          // that every name stays paired with its own URL, not the order.
          expect(sourceMap(spec, LOCATION)).toEqual(spec);
        },
      ),
    );
  });

  it("rejects everything it cannot attach, naming the entry and the value", () => {
    fc.assert(
      fc.property(
        fc.constantFrom("warehouse", "sales", "a_b"),
        fc.oneof(
          fc.constant(""),
          fc.constant("//example.com/w.duckdb"),
          fc.constant("/data/w.duckdb"),
          fc.constant("../data/w.duckdb"),
          fc.constant("data/warehouse.csv"),
          fc.constant("ftp://example.com/w.duckdb"),
          fc.constant("javascript:alert(1)"),
          fc.constant("https://user:pass@example.com/w.duckdb"),
          fc.string({ maxLength: 12 }).filter((value) => !attachable(value)),
        ),
        (sourceName, url) => {
          const attempt = (): unknown =>
            sourceMap({ [sourceName]: { url } }, LOCATION);

          // Test assertion interpolates one of three fixed source names.
          // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp
          expect(attempt).toThrow(new RegExp(`sources\\.${sourceName}\\.url`));
          expect(attempt).toThrow(/expected /);
        },
      ),
    );
  });
});
