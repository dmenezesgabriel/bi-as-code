import { describe, expect, it } from "vitest";
import {
  decodeSnapshotCell,
  decodeSnapshotRows,
  encodeSnapshotCell,
  encodeSnapshotRows,
} from "./query-snapshots.js";

describe("snapshot cell codec", () => {
  it("keeps bare primitives unchanged", () => {
    for (const value of [null, true, false, 0, 12.5, "text", ""]) {
      expect(encodeSnapshotCell(value)).toBe(value);
      expect(decodeSnapshotCell(encodeSnapshotCell(value))).toBe(value);
    }
  });

  it("round-trips dates as Date instances with the same instant", () => {
    const encoded = encodeSnapshotCell(new Date("2026-12-27T10:00:00Z"));
    expect(encoded).toEqual(["$d", Date.UTC(2026, 11, 27, 10)]);
    const decoded = decodeSnapshotCell(encoded);
    expect(decoded).toBeInstanceOf(Date);
    expect((decoded as Date).toISOString()).toBe("2026-12-27T10:00:00.000Z");
  });

  it("round-trips non-finite numbers, bigints, arrays, structs and binary", () => {
    const values = [
      Number.NaN,
      Infinity,
      -Infinity,
      -0,
      9007199254740993n,
      [1, new Date(0)],
      { nested: { ok: true }, list: [1, 2] },
      new Uint8Array([1, 2, 3]),
    ];
    for (const value of values) {
      const decoded = decodeSnapshotCell(encodeSnapshotCell(value));
      expect(decoded).toEqual(value);
      if (typeof value === "number" && Number.isNaN(value)) {
        expect(Number.isNaN(decoded as number)).toBe(true);
      }
      if (Object.is(value, -0)) expect(Object.is(decoded, -0)).toBe(true);
    }
    expect(
      decodeSnapshotCell(encodeSnapshotCell(new Date("invalid"))),
    ).toBeInstanceOf(Date);
  });

  it("round-trips whole rows, including a Date column", () => {
    const rows = [
      { day: new Date(Date.UTC(2025, 0, 1)), close: 12.5, label: "A" },
      { day: null, close: null, label: null },
    ];
    const decoded = decodeSnapshotRows(encodeSnapshotRows(rows));
    expect(decoded).toEqual(rows);
    expect(decoded[0]?.day).toBeInstanceOf(Date);
  });

  it("never lets a list cell masquerade as a tag", () => {
    const list = ["$d", 0];
    const decoded = decodeSnapshotCell(encodeSnapshotCell(list));
    expect(decoded).toEqual(["$d", 0]);
    expect(decoded).not.toBeInstanceOf(Date);
  });

  it("rejects values it cannot encode", () => {
    expect(() => encodeSnapshotCell(() => undefined)).toThrow(
      /Cannot encode snapshot cell/,
    );
  });

  it("rejects an unknown tag with its value and the expected tags", () => {
    expect(() => decodeSnapshotCell(["$x", 1])).toThrow(/\$x/);
    expect(() => decodeSnapshotCell(["$x", 1])).toThrow(/\$d, \$n, \$b/);
  });
});
