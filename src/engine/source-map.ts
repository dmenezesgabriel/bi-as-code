import { isRecord, rejectUnknownKeys } from "./config-shape.js";
import { invalidSetting } from "./invalid-setting.js";
import type { RemoteSource, SourceMap } from "./types.js";

/** The fields one declared source carries. Not open: see {@link sourceMap}. */
const SOURCE_KEYS = ["url"];

/**
 * The `sources` map of `biac.config.ts`: source name → the remote database
 * to attach under that name. Parsed once here — the browser receives the
 * validated map and never re-checks it — so a URL the browser cannot attach
 * fails while the config loads, naming the entry, the expected shape and the
 * value the author wrote.
 *
 * Only an absolute `http(s)` URL is attachable: duckdb-wasm reads through
 * the browser, which upgrades nothing and cannot send a request header, so a
 * relative path, another scheme, or an endpoint demanding bearer auth has no
 * way to work. A URL carrying user info is refused as well — in a tracked
 * file that is a password, and the environment is where it belongs.
 *
 * The entry is an object rather than a bare URL string so a second source
 * kind (a PostgreSQL source, a MotherDuck share) is an added field and an
 * added attach strategy, never a change to every reader of the map.
 *
 * @example
 * sourceMap({ warehouse: { url: "https://data.example.com/w.duckdb" } }, "biac.config.ts");
 * // → { warehouse: { url: "https://data.example.com/w.duckdb" } }
 */
export function sourceMap(spec: unknown, location: string): SourceMap {
  if (spec === undefined) return {};
  if (!isRecord(spec)) {
    throw invalidSetting(
      location,
      "sources",
      "a mapping of source name → an object with a url field",
      spec,
    );
  }
  const sources: Record<string, RemoteSource> = {};
  for (const [name, entry] of Object.entries(spec)) {
    sources[name] = readSource(name, entry, location);
  }
  return sources;
}

/** One entry, validated: `{ url }` and nothing else. */
function readSource(
  name: string,
  entry: unknown,
  location: string,
): RemoteSource {
  if (!name) {
    throw invalidSetting(location, "sources", "a non-empty source name", name);
  }
  if (!isRecord(entry)) {
    throw invalidSetting(
      location,
      `sources.${name}`,
      "an object with a url field",
      entry,
    );
  }
  rejectUnknownKeys(entry, SOURCE_KEYS, ["sources", name]);
  return { url: readSourceUrl(name, entry.url, location) };
}

/** The URL, validated: a string that parses as absolute `http(s)` with no user info. */
function readSourceUrl(name: string, value: unknown, location: string): string {
  const field = `sources.${name}.url`;
  if (typeof value !== "string") {
    throw invalidSetting(location, field, "a string URL", value);
  }
  const parsed = parseAttachable(value);
  if (parsed === null) {
    throw invalidSetting(location, field, "an absolute http(s) URL", value);
  }
  if (parsed.username !== "" || parsed.password !== "") {
    throw invalidSetting(location, field, "a URL without user info", value);
  }
  return value;
}

/** The URL as the browser would parse it, or `null` when no browser could attach it. */
function parseAttachable(value: string): URL | null {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }
  return parsed.protocol === "http:" || parsed.protocol === "https:"
    ? parsed
    : null;
}
