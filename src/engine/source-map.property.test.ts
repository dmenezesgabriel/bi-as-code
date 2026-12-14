import { normalize } from "node:path/posix";
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { sourceMap } from "./source-map.js";
import type { DeclaredSource } from "./types.js";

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

const postgresHost = fc.constantFrom(
  "db.example.com",
  "127.0.0.1:54329",
  "warehouse.internal",
);

const postgresDatabase = fc.constantFrom("/warehouse", "/sales_2026", "/a%20b");

const postgresUserinfo = fc.constantFrom("", "postgres:secret@", "analyst@");

const acceptedPostgresUrl = fc
  .tuple(
    fc.constantFrom("postgres", "postgresql"),
    postgresUserinfo,
    postgresHost,
    postgresDatabase,
  )
  .map(
    ([scheme, userinfo, hostname, database]) =>
      `${scheme}://${userinfo}${hostname}${database}`,
  );

const postgresSchema = fc.string({ minLength: 1, maxLength: 20 });

/** A token that cannot be confused with ordinary config text. */
const secretToken = fc
  .string({ minLength: 6, maxLength: 16, unit: "grapheme-ascii" })
  .map((value) => `k${value.replace(/[^A-Za-z0-9]/g, "x")}k`);

/** A source name, including the prototype-sensitive key. */
const anySourceName = fc.oneof(fc.constant("__proto__"), name);

/** The URL of a source the test parsed as a browser source. */
function browserUrlOf(source: DeclaredSource | undefined): string {
  if (source === undefined || "postgres" in source) {
    throw new Error(
      `expected a browser source with url, got ${JSON.stringify(source)}`,
    );
  }
  return source.url;
}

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
        const resolved = new URL(browserUrlOf(parsed[sourceName]));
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
        const declared = browserUrlOf(parsed[sourceName]);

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

          expect(attempt).toThrow(new RegExp(`sources\\.${sourceName}\\.url`));
          expect(attempt).toThrow(/expected /);
        },
      ),
    );
  });

  it("accepts any postgres url unchanged, defaulting or preserving the schema", () => {
    fc.assert(
      fc.property(
        anySourceName,
        acceptedPostgresUrl,
        fc.option(postgresSchema, { nil: undefined }),
        (sourceName, url, explicitSchema) => {
          const postgres =
            explicitSchema === undefined
              ? { url }
              : { url, schema: explicitSchema };

          const parsed = sourceMap({ [sourceName]: { postgres } }, LOCATION);

          expect(parsed[sourceName]).toEqual({
            postgres: { url, schema: explicitSchema ?? "public" },
          });
        },
      ),
    );
  });

  it("keeps every declared postgres name, including __proto__, paired with its declaration", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(anySourceName, { minLength: 1, maxLength: 4 }),
        fc.array(acceptedPostgresUrl, { minLength: 4, maxLength: 4 }),
        (names, urls) => {
          const spec = Object.fromEntries(
            names.map((sourceName, index) => [
              sourceName,
              { postgres: { url: urls[index]! } },
            ]),
          );

          const parsed = sourceMap(spec, LOCATION);

          expect(Object.keys(parsed).sort()).toEqual([...names].sort());
          for (const sourceName of names) {
            expect(parsed[sourceName]).toEqual({
              postgres: {
                url: urls[names.indexOf(sourceName)]!,
                schema: "public",
              },
            });
          }
        },
      ),
    );
  });

  it("rejects postgres urls outside postgres(s) with host and database, naming the field", () => {
    const invalid = fc.constantFrom(
      "",
      "postgres://db.example.com",
      "postgres:///warehouse",
      "postgres://db.example.com/",
      "https://db.example.com/warehouse",
      "not a url",
    );

    fc.assert(
      fc.property(
        fc.constantFrom("warehouse", "sales", "a_b"),
        invalid,
        (sourceName, url) => {
          const attempt = (): unknown =>
            sourceMap({ [sourceName]: { postgres: { url } } }, LOCATION);

          expect(attempt).toThrow(
            new RegExp(`sources\\.${sourceName}\\.postgres\\.url`),
          );
          expect(attempt).toThrow(/expected /);
        },
      ),
    );
  });

  it("redacts postgres credentials from every error message", () => {
    fc.assert(
      fc.property(
        fc.constantFrom("warehouse", "sales"),
        secretToken,
        secretToken,
        (sourceName, username, password) => {
          const userinfo = `${username}:${password}@db.example.com`;
          const attempts = [
            () =>
              sourceMap(
                {
                  [sourceName]: {
                    postgres: { url: `postgres://${userinfo}` },
                  },
                },
                LOCATION,
              ),
            () =>
              sourceMap(
                {
                  [sourceName]: {
                    postgres: {
                      url: `https://${userinfo}/warehouse`,
                    },
                  },
                },
                LOCATION,
              ),
            () =>
              sourceMap(
                {
                  [sourceName]: {
                    url: "data/w.duckdb",
                    postgres: {
                      url: `postgres://${userinfo}/warehouse`,
                    },
                  },
                },
                LOCATION,
              ),
            () =>
              sourceMap(
                {
                  [sourceName]: `postgres://${userinfo}/warehouse`,
                },
                LOCATION,
              ),
          ];

          for (const attempt of attempts) {
            expect(attempt).toThrow(/<redacted>@db\.example\.com/);
            expect(() => attempt()).not.toThrow(
              new RegExp(`${username}|${password}`),
            );
          }
        },
      ),
    );
  });
});
