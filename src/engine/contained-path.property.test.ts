import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { isAbsolute, relative, resolve } from "node:path";
import { decodePathname, resolveContained } from "./contained-path.js";

/**
 * A mounted directory serves only its own files — the rule every data,
 * media and page-source endpoint leans on. Two properties define it: a
 * pathname resolves to a file exactly when it stays under the root (the root
 * itself included, `/` included), and a malformed escape is a bad request
 * rather than an exception. A root of `/` is the case that regressed: its
 * own files must be inside it.
 */

const segment = fc.constantFrom(
  "a.csv",
  "b.md",
  "nested",
  "a b",
  "..",
  ".",
  "",
  ".hidden",
  "%2e%2e",
);

const pathname = fc
  .array(segment, { maxLength: 4 })
  .map((parts) => `/${parts.join("/")}`);

const root = fc.constantFrom("/", "/site", "/site/data", "/a/b");

/** Whether `pathname` stays inside `root`, by the OS's own resolution. */
const staysInside = (rootDir: string, path: string): boolean => {
  const base = resolve(rootDir);
  const target = resolve(base, `.${path}`);
  const fromBase = relative(base, target);
  return !fromBase.startsWith("..") && !isAbsolute(fromBase);
};

describe("resolveContained invariants", () => {
  it("resolves exactly the pathnames that stay under the root", () => {
    fc.assert(
      fc.property(root, pathname, (rootDir, path) => {
        const resolved = resolveContained(rootDir, path);
        if (staysInside(rootDir, path)) {
          expect(resolved).toBe(resolve(resolve(rootDir), `.${path}`));
        } else {
          expect(resolved).toBeNull();
        }
      }),
    );
  });

  it("keeps the root's own files when the root is /", () => {
    expect(resolveContained("/", "/a.csv")).toBe("/a.csv");
    expect(resolveContained("/", "/a b.csv")).toBe("/a b.csv");
    // Nothing escapes the filesystem root: `/..` is still `/`.
    expect(resolveContained("/", "/../etc/passwd")).toBe("/etc/passwd");
  });

  it("never lets a parent segment out of a nested root", () => {
    expect(resolveContained("/site/data", "/../x")).toBeNull();
    expect(resolveContained("/site/data", "/nested/a.csv")).toBe(
      "/site/data/nested/a.csv",
    );
  });
});

describe("decodePathname invariants", () => {
  it("never throws for any URL a request can carry", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 40 }), (url) => {
        expect(() => decodePathname(url)).not.toThrow();
      }),
    );
  });

  it("answers null exactly for a malformed escape", () => {
    fc.assert(
      fc.property(pathname, (path) => {
        const decoded = decodePathname(path);
        if (decoded === null) {
          expect(() => decodeURIComponent(path)).toThrow();
        } else {
          expect(decoded).toBe(decodeURIComponent(path.split(/[?#]/, 1)[0]!));
        }
      }),
    );
  });

  it("reports the malformed escape the preview server used to throw on", () => {
    expect(decodePathname("/%zz")).toBeNull();
    expect(decodePathname("/a%20b.md?t=1")).toBe("/a b.md");
  });
});
