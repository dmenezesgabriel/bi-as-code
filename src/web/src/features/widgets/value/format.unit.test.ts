import { describe, expect, it } from "vitest";
import { formatMonthDay, formatValue, unformattedText } from "./format";
import { FormatError, type FormatRange } from "./types";

// 2025-03-01 15:04:05 UTC — a DuckDB cell's wall-clock arrives encoded as
// UTC, so the date presets read its UTC parts on every host's clock.
const DATE = new Date(Date.UTC(2025, 2, 1, 15, 4, 5));

describe("formatValue — number presets", () => {
  it.each<[string, number, string]>([
    ["num0", 1234.56, "1,235"],
    ["num1", 1234.56, "1,234.6"],
    ["num2", 1234.56, "1,234.56"],
    ["num0k", 4800, "5k"],
    ["num1k", 4800, "4.8k"],
    ["num2k", 4844, "4.84k"],
    ["num0m", 5_000_000, "5M"],
    ["num1m", 1_234_567, "1.2M"],
    ["num2m", 1_234_567, "1.23M"],
    ["num0b", 1_200_000_000, "1B"],
    ["num1b", 1_200_000_000, "1.2B"],
    ["num1t", 3_400_000_000_000, "3.4T"],
    ["id", 1234, "1234"],
    ["id", 1234.7, "1235"],
    ["mult0", 2, "2x"],
    ["mult1", 1.56, "1.6x"],
    ["mult2", 1.567, "1.57x"],
    ["sci", 12345, "1.23E4"],
    ["sci", 0.00012345, "1.23E-4"],
  ])("fmt=%s on %s → %s", (code, value, expected) => {
    expect(formatValue(value, code)).toBe(expected);
  });
});

describe("formatValue — usd presets", () => {
  it.each<[string, number, string]>([
    ["usd0", 1234.56, "$1,235"],
    ["usd1", 1234.56, "$1,234.6"],
    ["usd2", 1234.56, "$1,234.56"],
    ["usd0k", 4800, "$5k"],
    ["usd1k", 4800, "$4.8k"],
    ["usd2k", 4844, "$4.84k"],
    ["usd0m", 5_000_000, "$5M"],
    ["usd1m", 1_234_567, "$1.2M"],
    ["usd2m", 1_234_567, "$1.23M"],
    ["usd0b", 1_200_000_000, "$1B"],
    ["usd1b", 1_200_000_000, "$1.2B"],
    ["usd1t", 3_400_000_000_000, "$3.4T"],
  ])("fmt=%s on %s → %s", (code, value, expected) => {
    expect(formatValue(value, code)).toBe(expected);
  });
});

describe("formatValue — pct and bytes presets", () => {
  it.each<[string, number, string]>([
    ["pct0", 0.5, "50%"],
    ["pct1", 0.056, "5.6%"],
    ["pct2", 0.0567, "5.67%"],
    ["pct3", 0.05678, "5.678%"],
    ["bytes", 512, "512 B"],
    ["bytes", 1536, "1.5 kB"],
    ["bytes", 2_500_000, "2.5 MB"],
    ["bytes", 3_000_000_000, "3.0 GB"],
    ["bytes", 4_000_000_000_000, "4.0 TB"],
    ["bytes", -1536, "-1.5 kB"],
  ])("fmt=%s on %s → %s", (code, value, expected) => {
    expect(formatValue(value, code)).toBe(expected);
  });
});

describe("unformattedText", () => {
  it("reads a Date as its UTC calendar day and anything else as its string", () => {
    const cells = [DATE, 2014, "North"];

    const texts = cells.map(unformattedText);

    expect(texts).toEqual(["2025-03-01", "2014", "North"]);
  });
});

describe("formatValue — date presets", () => {
  it.each<[string, string]>([
    ["date", "2025-03-01"],
    ["shortdate", "Mar 1/25"],
    ["longdate", "March 1, 2025"],
    ["mdy", "3/1/2025"],
    ["dmy", "1/3/2025"],
    ["hms", "3:04:05 PM"],
  ])("fmt=%s on 2025-03-01 15:04:05 → %s", (code, expected) => {
    expect(formatValue(DATE, code)).toBe(expected);
  });

  it("hms renders the 12-hour clock with AM", () => {
    expect(formatValue(new Date(Date.UTC(2025, 2, 1, 3, 4, 5)), "hms")).toBe(
      "3:04:05 AM",
    );
  });
});

describe("formatMonthDay", () => {
  it("names the month and day a date axis ticks on", () => {
    expect(formatMonthDay(DATE)).toBe("Mar 1");
  });

  it("adds the year only when the caller asks for it", () => {
    expect(formatMonthDay(DATE, true)).toBe("Mar 1, 2025");
  });

  it("reads the UTC calendar day, whatever the viewer's zone", () => {
    expect(formatMonthDay(new Date(Date.UTC(2025, 0, 1)))).toBe("Jan 1");
  });
});

describe("formatValue — auto-scale on bare num/usd/pct", () => {
  it.each<[string, number, string]>([
    ["num", 9.99, "9.99"],
    ["num", 99.9, "99.9"],
    ["num", 999, "999"],
    // 4000 (not 1000) is the k threshold — 3,999 stays unscaled.
    ["num", 3999, "3,999"],
    ["num", 4000, "4k"],
    ["num", 999_999, "1,000k"],
    ["num", 1_000_000, "1.0M"],
    ["num", 1_230_000_000, "1.2B"],
    ["num", 1_000_000_000_000, "1.0T"],
    ["num", -4200, "-4k"],
    ["num", 0, "0"],
    ["usd", 999, "$999"],
    ["usd", 5000, "$5k"],
    ["usd", 1_234_567, "$1.2M"],
    ["usd", -1_500_000, "-$1.5M"],
    ["usd", 0, "$0"],
    ["pct", 0.05, "5.00%"],
    ["pct", 0.5, "50.0%"],
    ["pct", 1, "100%"],
    ["pct", 5, "500%"],
    ["pct", -0.05, "-5.00%"],
  ])("fmt=%s on %s → %s", (code, value, expected) => {
    expect(formatValue(value, code)).toBe(expected);
  });

  it.each<[string, string]>([
    ["usd1m", "$0"],
    ["num0k", "0"],
    ["usd0k", "$0"],
  ])(
    "explicit unit code %s on 0 collapses to the base zero preset → %s",
    (code, expected) => {
      expect(formatValue(0, code)).toBe(expected);
    },
  );
});

describe("formatValue — auto-scale against a range", () => {
  it.each<[string | undefined, number, FormatRange, string]>([
    ["num", 3.14, { min: 0, max: 9 }, "3.14"],
    ["num", 42.5, { min: 0, max: 50 }, "42.5"],
    ["num", 42.5, { min: 0, max: 100 }, "43"],
    ["num", 500, { min: 0, max: 1000 }, "500"],
    ["num", 5000, { min: 0, max: 10_000 }, "5k"],
    ["num", 1_500_000, { min: 0, max: 5_000_000 }, "1.5M"],
    ["num", 2_500_000_000, { min: 0, max: 5_000_000_000 }, "2.5B"],
    ["num", 2_500_000_000_000, { min: 0, max: 5_000_000_000_000 }, "2.5T"],
    // One unit per axis/column: values below the k threshold follow the range.
    ["num", 3000, { min: 0, max: 7000 }, "3k"],
    ["num", 3700, { min: 0, max: 6000 }, "4k"],
    ["num", 12, { min: 0, max: 5_000_000 }, "0.0M"],
    // All-negative range scales by its largest magnitude, not by `max`.
    ["num", -500, { min: -5000, max: -100 }, "-1k"],
    ["usd", 999, { min: 0, max: 5000 }, "$1k"],
    ["pct", 0.5, { min: 0, max: 0.05 }, "50.00%"],
    [undefined, 3000, { min: 0, max: 7000 }, "3k"],
  ])("fmt=%s on %s within %o → %s", (code, value, range, expected) => {
    // Act
    const formatted = formatValue(value, code, range);

    // Assert
    expect(formatted).toBe(expected);
  });

  it.each<[string, string]>([
    ["num", "0"],
    ["usd", "$0"],
    ["pct", "0%"],
  ])(
    "zero under a range collapses to the %s zero preset → %s",
    (code, expected) => {
      expect(formatValue(0, code, { min: 0, max: 7000 })).toBe(expected);
    },
  );

  it("an all-zero range resolves to the zero preset", () => {
    expect(formatValue(0, "usd", { min: 0, max: 0 })).toBe("$0");
  });

  it.each<[string, number, string]>([
    ["num0", 3000, "3,000"],
    ["sci", 0, "0.00E0"],
  ])(
    "explicit preset %s on %s ignores the range → %s",
    (code, value, expected) => {
      expect(formatValue(value, code, { min: 0, max: 7_000_000 })).toBe(
        expected,
      );
    },
  );

  it.each<[unknown, string]>([
    [DATE, "2025-03-01"],
    ["hello", "hello"],
  ])("a non-numeric value %s ignores the range → %s", (value, expected) => {
    expect(formatValue(value, undefined, { min: 0, max: 7000 })).toBe(expected);
  });
});

describe("formatValue — auto-scale against a whole-number range", () => {
  it.each<[string | undefined, number, FormatRange, string]>([
    [undefined, 5, { min: 0, max: 25, whole: true }, "5"],
    ["num", 7, { min: 0, max: 9, whole: true }, "7"],
    ["usd", 40, { min: 0, max: 60, whole: true }, "$40"],
    // Past the k threshold the scaled presets already carry no decimals.
    [undefined, 3000, { min: 0, max: 7000, whole: true }, "3k"],
    ["num", 1_500_000, { min: 0, max: 5_000_000, whole: true }, "1.5M"],
    // A fractional range keeps the decimals its magnitude calls for.
    [undefined, 5, { min: 0, max: 25 }, "5.0"],
    [undefined, 5, { min: 0, max: 25, whole: false }, "5.0"],
    // Percents of whole numbers are still fractions of one.
    ["pct", 0.5, { min: 0, max: 0.9, whole: true }, "50.0%"],
  ])("fmt=%s on %s within %o → %s", (code, value, range, expected) => {
    // Act
    const formatted = formatValue(value, code, range);

    // Assert
    expect(formatted).toBe(expected);
  });
});

describe("formatValue — auto-scale for a value read with no axis beside it", () => {
  it.each<[string | undefined, number, FormatRange, string]>([
    // The k unit keeps a decimal: `3.7k`, not a `4k` that no tick corrects.
    [
      undefined,
      3700,
      { min: 0, max: 6100, whole: true, standalone: true },
      "3.7k",
    ],
    ["usd", 4800, { min: 0, max: 6100, standalone: true }, "$4.8k"],
    // Without the flag the k unit still rounds to the axis' whole steps.
    [undefined, 3700, { min: 0, max: 6100, whole: true }, "4k"],
    // Below the k threshold nothing changes.
    [undefined, 95, { min: 0, max: 140, whole: true, standalone: true }, "95"],
    ["num", 1_500_000, { min: 0, max: 5_000_000, standalone: true }, "1.5M"],
  ])("fmt=%s on %s within %o → %s", (code, value, range, expected) => {
    // Act
    const formatted = formatValue(value, code, range);

    // Assert
    expect(formatted).toBe(expected);
  });
});

describe("formatValue — auto-scale for a value read as an exact figure", () => {
  it.each<[string | undefined, number, FormatRange, string]>([
    // No unit, so neighbouring values stay distinct: `6,043`, not `6k`.
    [undefined, 6043, { min: 6043, max: 6300, unscaled: true }, "6,043"],
    ["usd", 6043, { min: 6043, max: 6300, unscaled: true }, "$6,043"],
    ["num", 1_234_567, { min: 0, max: 2e6, unscaled: true }, "1,234,567"],
    // Decimals still follow the range's magnitude.
    [undefined, 32.14, { min: 32.14, max: 34.9, unscaled: true }, "32.1"],
    [undefined, 32, { min: 32, max: 35, whole: true, unscaled: true }, "32"],
  ])("fmt=%s on %s within %o → %s", (code, value, range, expected) => {
    // Act
    const formatted = formatValue(value, code, range);

    // Assert
    expect(formatted).toBe(expected);
  });
});

describe("formatValue — defaults when fmt is unset", () => {
  it.each<[unknown, string]>([
    [DATE, "2025-03-01"],
    [1234.56, "1,235"],
    [1234567n, "1.2M"],
    [1234n, "1,234"],
    ["hello", "hello"],
    [null, "–"],
    [undefined, "–"],
  ])("value %s → %s", (value, expected) => {
    expect(formatValue(value)).toBe(expected);
  });

  it("returns – for a missing cell even when fmt is set", () => {
    expect(formatValue(null, "usd")).toBe("–");
  });
});

describe("formatValue — value coercion", () => {
  it("formats bigint through scaled presets via Number coercion", () => {
    expect(formatValue(1234n, "num0k")).toBe("1k");
  });

  it("keeps bigint exact on unscaled presets", () => {
    expect(formatValue(12345678901234567890n, "id")).toBe(
      "12345678901234567890",
    );
  });

  it("coerces numeric strings", () => {
    expect(formatValue("1234.56", "usd")).toBe("$1,235");
  });
});

describe("formatValue — errors", () => {
  it("throws FormatError on an unknown code, naming it and the valid set", () => {
    expect(() => formatValue(1, "bogus")).toThrowError(FormatError);
    expect(() => formatValue(1, "bogus")).toThrowError(/"bogus"/);
    expect(() => formatValue(1, "bogus")).toThrowError(/num0/);
  });

  it("carries the offending code on the error", () => {
    try {
      formatValue(1, "bogus");
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(FormatError);
      expect((error as FormatError).code).toBe("bogus");
    }
  });

  it.each<[unknown, string]>([
    [DATE, "usd"],
    [DATE, "num"],
    [DATE, "bytes"],
    [42, "date"],
    [5n, "hms"],
    ["abc", "usd"],
    ["1,234", "usd"],
    [true, "usd"],
  ])("throws FormatError for value %s with fmt=%s", (value, code) => {
    expect(() => formatValue(value, code)).toThrowError(FormatError);
  });

  it("throws FormatError for an invalid Date", () => {
    expect(() => formatValue(new Date("bogus"), "date")).toThrowError(
      /invalid Date/,
    );
  });
});
