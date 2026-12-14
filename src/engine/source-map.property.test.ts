import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { sourceMap } from "./source-map.js";

/**
 * One rule defines a declared source: whatever survives parsing is a URL the
 * browser can attach — absolute, http(s), and free of user info — and
 * everything else is a located error naming the entry. The rule matters
 * because the parsed map crosses to the browser and is used to build SQL.
 */

const LOCATION = "biac.config.ts";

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

  it("keeps every declared name, mapped to its own URL", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(name, { minLength: 1, maxLength: 6 }),
        fc.array(acceptedUrl, { minLength: 6, maxLength: 6 }),
        (names, urls) => {
          const spec = Object.fromEntries(
            names.map((sourceName, index) => [
              sourceName,
              { url: urls[index]! },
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
          fc.constant("data/w.duckdb"),
          fc.constant("//example.com/w.duckdb"),
          fc.constant("ftp://example.com/w.duckdb"),
          fc.constant("javascript:alert(1)"),
          fc.constant("https://user:pass@example.com/w.duckdb"),
          fc.string({ maxLength: 12 }),
        ),
        (sourceName, url) => {
          const attempt = (): unknown =>
            sourceMap({ [sourceName]: { url } }, LOCATION);

          expect(attempt).toThrow(new RegExp(`sources\\.${sourceName}\\.url`));
          expect(attempt).toThrow(/expected /);
        },
      ),
    );
  });
});
