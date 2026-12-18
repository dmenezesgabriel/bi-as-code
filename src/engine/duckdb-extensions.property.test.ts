import { createHash } from "node:crypto";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { DuckDBExtensionFile } from "../contract/duckdb-extensions.js";
import { verifyDuckDBExtensionBytes } from "./duckdb-extensions.js";

function specFor(
  bytes: Uint8Array,
  sha256 = createHash("sha256").update(bytes).digest("hex"),
): DuckDBExtensionFile {
  return {
    name: "parquet",
    platform: "eh",
    path: "v1.4.3/wasm_eh/parquet.duckdb_extension.wasm",
    bytes: bytes.byteLength,
    sha256,
  };
}

/**
 * The checksum gate every shipped extension passes before it is served:
 * exact bytes are accepted, and any size or digest mismatch always throws
 * naming both the actual and expected values.
 */
describe("verifyDuckDBExtensionBytes invariants", () => {
  it("accepts any byte sequence whose spec was derived from it", () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 64 }), (bytes) => {
        expect(() =>
          verifyDuckDBExtensionBytes("parquet", bytes, specFor(bytes)),
        ).not.toThrow();
      }),
    );
  });

  it("rejects any size mismatch with actual and expected sizes in the message", () => {
    fc.assert(
      fc.property(
        fc.uint8Array({ maxLength: 32 }),
        fc.uint8Array({ maxLength: 32 }),
        (bytes, other) => {
          fc.pre(bytes.byteLength !== other.byteLength);
          const spec = specFor(other);

          expect(() =>
            verifyDuckDBExtensionBytes("parquet", bytes, spec),
          ).toThrow(
            `DuckDB extension parquet is ${bytes.byteLength} bytes, expected ${spec.bytes}`,
          );
        },
      ),
    );
  });

  it("rejects any digest mismatch with the offending hash and the expected one", () => {
    fc.assert(
      fc.property(
        fc.uint8Array({ maxLength: 32 }),
        fc.stringMatching(/^[0-9a-f]{64}$/),
        (bytes, expectedSha) => {
          const actual = createHash("sha256").update(bytes).digest("hex");
          fc.pre(actual !== expectedSha);
          const spec = specFor(bytes, expectedSha);

          expect(() =>
            verifyDuckDBExtensionBytes("parquet", bytes, spec),
          ).toThrow(`sha256 ${actual}, expected ${expectedSha}`);
        },
      ),
    );
  });
});
