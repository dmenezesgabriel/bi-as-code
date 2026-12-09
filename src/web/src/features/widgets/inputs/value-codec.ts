import type { FilterOptions } from "../../filters/filter";
import type { SelectValue } from "./types";

/**
 * The select inputs' URL codec, a port of evidence's `DropdownFilter`
 * serialize/deserialize: an array serializes as a JSON list
 * (`?channel=["a","b"]`), a lone string stays raw (`?region=West`), and
 * `undefined`/`""`/`[]` all collapse to `undefined` so the param is deleted
 * rather than parked empty. A string that would itself decode as JSON — one
 * starting `[` (an array) or `"` (a quoted value) — is written in the quoted
 * string form instead (`?region="%5B%22a%22%5D"`), so the round trip keeps a
 * string a string. Decoding follows the same two prefixes; anything else is
 * the raw string.
 *
 * @example
 * filters.ensure(id, { column: valueColumn, ...selectValueCodec });
 */
export const selectValueCodec = {
  serialize(value: SelectValue | undefined): string | undefined {
    if (value === undefined || value === "") return undefined;
    if (typeof value === "string") {
      return needsQuoting(value) ? JSON.stringify(value) : value;
    }
    return value.length > 0 ? JSON.stringify(value) : undefined;
  },
  deserialize(raw: string): string | string[] {
    const decoded = decodeJson(raw);
    if (decoded !== undefined) return decoded;
    return raw;
  },
} satisfies Pick<FilterOptions<SelectValue>, "serialize" | "deserialize">;

/** A lone string that would decode as JSON or an array without the escape. */
function needsQuoting(value: string): boolean {
  return value.startsWith("[") || value.startsWith('"');
}

/** The string or string array `raw` spells as JSON, when it is one of those. */
function decodeJson(raw: string): string | string[] | undefined {
  if (!raw.startsWith("[") && !raw.startsWith('"')) return undefined;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === "string") return parsed;
    if (Array.isArray(parsed) && parsed.every((v) => typeof v === "string")) {
      return parsed;
    }
  } catch {
    // Not JSON — the caller keeps the raw string.
  }
  return undefined;
}
