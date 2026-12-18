import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  DUCKDB_EXTENSION_REVISION,
  duckdbExtensionRepositoryPath,
} from "@contract/duckdb-extensions";
import { extensionRepositoryUrl } from "./extension-boot";

/**
 * The repository URL is always one directory under the given base — with or
 * without a trailing slash, under a root or nested base path — and always
 * ends with the revision segment that makes the served files immutable.
 */
describe("extensionRepositoryUrl invariants", () => {
  it("resolves the same revision path under any base, slash or no slash", () => {
    fc.assert(
      fc.property(
        fc.array(fc.stringMatching(/^[a-z0-9-]{1,8}$/), { maxLength: 4 }),
        (segments) => {
          const path = segments.length ? `/${segments.join("/")}` : "";
          const expected = `https://site.example.com${path}/${duckdbExtensionRepositoryPath()}`;

          expect(
            extensionRepositoryUrl(`https://site.example.com${path}`),
          ).toBe(expected);
          expect(
            extensionRepositoryUrl(`https://site.example.com${path}/`),
          ).toBe(expected);
          expect(expected.endsWith(`/${DUCKDB_EXTENSION_REVISION}`)).toBe(true);
          expect(expected.endsWith("/")).toBe(false);
        },
      ),
    );
  });
});
