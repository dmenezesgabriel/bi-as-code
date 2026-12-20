import { describe, expect, it } from "vitest";
import { parsePpm } from "./pdf-page-raster.js";

/** A P6 file: header, then one byte per channel, row by row. */
function ppm(width: number, height: number, pixels: readonly number[]): Buffer {
  return Buffer.concat([
    Buffer.from(`P6\n${width} ${height}\n255\n`, "latin1"),
    Buffer.from(pixels),
  ]);
}

describe("parsePpm", () => {
  it("reads the sheet's size and colours from a P6 file", () => {
    const sheet = parsePpm(ppm(2, 1, [255, 0, 0, 255, 255, 255]));

    expect(sheet.width).toBe(2);
    expect(sheet.height).toBe(1);
    expect(sheet.colourAt(0, 0)).toBe("#ff0000");
    expect(sheet.colourAt(1, 0)).toBe("#ffffff");
  });

  it("names the expected shape when the pixel data is short", () => {
    const truncated = ppm(2, 1, [255, 0, 0]);

    expect(() => parsePpm(truncated)).toThrow(/3 of 6 bytes for 2x1/);
  });

  it("rejects a header that is not binary RGB", () => {
    expect(() => parsePpm(Buffer.from("P3\n1 1\n255\n0 0 0\n"))).toThrow(
      /not a P6 PPM/,
    );
  });

  it("names the coordinates when asked outside the sheet", () => {
    const sheet = parsePpm(ppm(1, 1, [0, 0, 0]));

    expect(() => sheet.colourAt(1, 0)).toThrow(/\(1, 0\) is outside 1x1/);
  });
});
