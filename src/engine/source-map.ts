import { isRecord, rejectUnknownKeys } from "./config-shape.js";
import { normalizedDataPath } from "./data-path.js";
import { invalidSetting } from "./invalid-setting.js";
import { isPostgresUrl, redactUrlUserinfo } from "./postgres-url.js";
import type {
  DeclaredSource,
  DeclaredSourceMap,
  PostgresSource,
} from "./types.js";

/** The fields one declared source carries. Not open: see {@link sourceMap}. */
const SOURCE_KEYS = ["url", "postgres"];
const POSTGRES_KEYS = ["url", "schema"];

/** What `sources.<name>.url` accepts, as every error names it. */
const SOURCE_URL_SHAPE = 'an absolute http(s) URL or a "data/…" .duckdb path';
const POSTGRES_URL_SHAPE =
  "an absolute postgres:// or postgresql:// URL with host and database path";

/** A database file the site itself serves, which the browser attaches same-origin. */
const DATA_DATABASE = /\.duckdb$/i;

/**
 * The `sources` map of `biac.config.ts`: source name → the source the engine
 * resolves under that name. Parsed once here — the browser receives the
 * projected source map and never re-checks it — so a value the browser cannot
 * attach fails while the config loads, naming the entry, the expected shape
 * and the value the author wrote.
 *
 * A source is one of two kinds:
 *
 * - `{ url }`: an absolute `http(s)` URL without user info, or a
 *   project-relative `data/…duckdb` file — both attached read-only by the
 *   browser;
 * - `{ postgres: { url, schema? } }`: a host-only PostgreSQL connection
 *   snapshotted by the engine into one DuckDB file; the schema defaults to
 *   `public`.
 *
 * A URL carrying user info is refused for a browser source: in a tracked
 * file that is a password, and the environment is where it belongs. A
 * PostgreSQL URL is host-only input and may carry user info; every error
 * message redacts it.
 *
 * @example
 * sourceMap({ warehouse: { url: "https://data.example.com/w.duckdb" } }, "biac.config.ts");
 * // → { warehouse: { url: "https://data.example.com/w.duckdb" } }
 * sourceMap({ warehouse: { url: "./data/w.duckdb" } }, "biac.config.ts");
 * // → { warehouse: { url: "data/w.duckdb" } }
 */
export function sourceMap(spec: unknown, location: string): DeclaredSourceMap {
  if (spec === undefined) return {};
  if (!isRecord(spec)) {
    throw invalidSetting(
      location,
      "sources",
      "a mapping of source name → an object with a url field",
      redactErrorValue(spec),
    );
  }
  // A null prototype keeps every declared name an own property: a source
  // called `__proto__` is a legal catalog name, and on a plain object the
  // assignment would set the prototype and drop the declaration instead.
  const sources: Record<string, DeclaredSource> = Object.create(null);
  for (const [name, entry] of Object.entries(spec)) {
    sources[name] = readSource(name, entry, location);
  }
  return sources;
}

/** One entry, validated: exactly one of `url` or `postgres`. */
function readSource(
  name: string,
  entry: unknown,
  location: string,
): DeclaredSource {
  if (!name) {
    throw invalidSetting(location, "sources", "a non-empty source name", name);
  }
  if (!isRecord(entry)) {
    throw invalidSetting(
      location,
      `sources.${name}`,
      "an object with a url field or a postgres field",
      redactErrorValue(entry),
    );
  }
  return readSourceEntry(name, entry, location);
}

function readSourceEntry(
  name: string,
  entry: Record<string, unknown>,
  location: string,
): DeclaredSource {
  rejectUnknownKeys(entry, SOURCE_KEYS, ["sources", name]);
  const hasUrl = Object.hasOwn(entry, "url");
  const hasPostgres = Object.hasOwn(entry, "postgres");
  if (hasUrl === hasPostgres) {
    throw invalidSetting(
      location,
      `sources.${name}`,
      "exactly one of url or postgres",
      redactErrorValue(entry),
    );
  }
  if (hasUrl) return { url: readSourceUrl(name, entry.url, location) };
  return { postgres: readPostgresSource(name, entry.postgres, location) };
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

/** A PostgreSQL source declaration, validated and normalized. */
function readPostgresSource(
  name: string,
  value: unknown,
  location: string,
): PostgresSource {
  const field = `sources.${name}.postgres`;
  if (!isRecord(value)) {
    throw invalidSetting(
      location,
      field,
      "an object with a url field and an optional schema field",
      redactErrorValue(value),
    );
  }
  rejectUnknownKeys(value, POSTGRES_KEYS, ["sources", name, "postgres"]);
  return {
    url: readPostgresUrl(name, value.url, location),
    schema: readPostgresSchema(name, value.schema, location),
  };
}

function readPostgresUrl(
  name: string,
  value: unknown,
  location: string,
): string {
  const field = `sources.${name}.postgres.url`;
  if (typeof value === "string" && isPostgresUrl(value)) return value;
  throw invalidSetting(
    location,
    field,
    POSTGRES_URL_SHAPE,
    redactErrorValue(value),
  );
}

function readPostgresSchema(
  name: string,
  value: unknown,
  location: string,
): string {
  if (value === undefined) return "public";
  const field = `sources.${name}.postgres.schema`;
  if (typeof value !== "string" || value.length === 0) {
    throw invalidSetting(
      location,
      field,
      "a non-empty string",
      redactErrorValue(value),
    );
  }
  return value;
}

/** Redacts URL user info from any value an error message echoes. */
function redactErrorValue(value: unknown): unknown {
  if (typeof value === "string") return redactUrlUserinfo(value);
  if (Array.isArray(value)) return value.map(redactErrorValue);
  if (!isRecord(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [key, redactErrorValue(entry)]),
  );
}
