import { isRecord, rejectUnknownKeys } from "./config-shape.js";
import { normalizedDataPath } from "./data-path.js";
import { invalidSetting } from "./invalid-setting.js";
import type { RemoteSource, SourceMap } from "./types.js";

/** The fields one declared source carries. Not open: see {@link sourceMap}. */
const SOURCE_KEYS = ["url"];

/** What `sources.<name>.url` accepts, as every error names it. */
const SOURCE_URL_SHAPE = 'an absolute http(s) URL or a "data/…" .duckdb path';

/** A database file the site itself serves, which the browser attaches same-origin. */
const DATA_DATABASE = /\.duckdb$/i;

/**
 * The `sources` map of `biac.config.ts`: source name → the remote database
 * to attach under that name. Parsed once here — the browser receives the
 * validated map and never re-checks it — so a URL the browser cannot attach
 * fails while the config loads, naming the entry, the expected shape and the
 * value the author wrote.
 *
 * A source is one of two things, and the browser resolves both under the
 * deployment's base before it attaches:
 *
 * - an absolute `http(s)` URL — a database on another host, which must answer
 *   the site's origin with CORS headers. duckdb-wasm reads through the
 *   browser, which upgrades nothing and cannot send a request header, so a
 *   relative path, another scheme, or an endpoint demanding bearer auth has
 *   no way to work;
 * - a project-relative `data/…duckdb` file — the site's own database, served
 *   at `<base>/data/…` exactly as a `sql:` file is, so it reads the same way
 *   in `biac dev`, in `biac build` and in `biac preview`.
 *
 * A URL carrying user info is refused: in a tracked file that is a password,
 * and the environment is where it belongs.
 *
 * The entry is an object rather than a bare URL string so a second source
 * kind (a PostgreSQL source, a MotherDuck share) is an added field and an
 * added attach strategy, never a change to every reader of the map.
 *
 * @example
 * sourceMap({ warehouse: { url: "https://data.example.com/w.duckdb" } }, "biac.config.ts");
 * // → { warehouse: { url: "https://data.example.com/w.duckdb" } }
 * sourceMap({ warehouse: { url: "./data/w.duckdb" } }, "biac.config.ts");
 * // → { warehouse: { url: "data/w.duckdb" } }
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
  // A null prototype keeps every declared name an own property: a source
  // called `__proto__` is a legal catalog name, and on a plain object the
  // assignment would set the prototype and drop the declaration instead.
  const sources: Record<string, RemoteSource> = Object.create(null);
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

/** The URL, validated: an absolute `http(s)` URL without user info, or a `data/` database file. */
function readSourceUrl(name: string, value: unknown, location: string): string {
  const field = `sources.${name}.url`;
  if (typeof value !== "string") {
    throw invalidSetting(
      location,
      field,
      'a string URL or a "data/…" path',
      value,
    );
  }
  const parsed = parseAttachable(value);
  if (parsed === null) return readDataDatabase(name, value, location);
  if (parsed.username !== "" || parsed.password !== "") {
    throw invalidSetting(location, field, "a URL without user info", value);
  }
  return value;
}

/** A `data/` database file, normalized; an author error when it is not one. */
function readDataDatabase(
  name: string,
  value: string,
  location: string,
): string {
  const local = normalizedDataPath(value);
  if (local === null || !DATA_DATABASE.test(local)) {
    throw invalidSetting(
      location,
      `sources.${name}.url`,
      SOURCE_URL_SHAPE,
      value,
    );
  }
  return local;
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
