/**
 * The DuckDB-WASM extension set biac ships. The engine verifies and serves
 * these files under `_duckdb/<revision>/`; the browser installs each one from
 * that same-origin repository before any page query runs, so neither side
 * touches the public extension host.
 *
 * The files live at the repository root under `duckdb-extensions/` in the
 * layout DuckDB's custom extension repository expects: a request for
 * `<repository>/` appends `v<version>/wasm_<platform>/<name>.duckdb_extension.wasm`.
 */
export const DUCKDB_EXTENSION_VERSION = "1.4.3";

/** DuckDB-WASM's two browser bundles: `eh` uses exception handling, `mvp` does not. */
export const DUCKDB_EXTENSION_PLATFORMS = ["eh", "mvp"] as const;

/** In load order: parquet files, S3/HTTP secrets, then JSON reads and functions. */
export const DUCKDB_EXTENSION_NAMES = ["parquet", "httpfs", "json"] as const;

export type DuckDBExtensionPlatform =
  (typeof DUCKDB_EXTENSION_PLATFORMS)[number];
export type DuckDBExtensionName = (typeof DUCKDB_EXTENSION_NAMES)[number];

export interface DuckDBExtensionFile {
  readonly name: DuckDBExtensionName;
  readonly platform: DuckDBExtensionPlatform;
  /** Path relative to the extension repository root, version included. */
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
}

/**
 * The revision segment in the served repository path. It is the first eight
 * hex digits of the SHA-256 over the manifest lines `path bytes sha256`
 * joined by newlines, so replacing any extension file changes the URL and
 * makes long-lived caches safe. `src/engine/duckdb-extensions.unit.test.ts`
 * checks this constant against the manifest.
 */
export const DUCKDB_EXTENSION_REVISION = "fe408f28";

/** Reserved first path segment for the served extension repository. */
export const DUCKDB_EXTENSION_ROOT = "_duckdb";

/** The repository path prefix under a site's base: `_duckdb/<revision>/`. */
export function duckdbExtensionRepositoryPath(): string {
  return `${DUCKDB_EXTENSION_ROOT}/${DUCKDB_EXTENSION_REVISION}`;
}

/** URL path of one extension file within the repository. */
export function duckdbExtensionFilePath(
  platform: DuckDBExtensionPlatform,
  name: DuckDBExtensionName,
): string {
  return `v${DUCKDB_EXTENSION_VERSION}/wasm_${platform}/${name}.duckdb_extension.wasm`;
}

/**
 * Pinned extension bytes, measured from the official repository for DuckDB
 * v1.4.3. `bytes` and `sha256` are verified when packaging and before the
 * engine serves the files.
 */
export const DUCKDB_EXTENSION_FILES: readonly DuckDBExtensionFile[] = [
  {
    name: "parquet",
    platform: "eh",
    path: duckdbExtensionFilePath("eh", "parquet"),
    bytes: 3_045_039,
    sha256: "22765c8f7dc741cda2b571a66ac7bb355295d7d69a6c37e5315b265672984f55",
  },
  {
    name: "httpfs",
    platform: "eh",
    path: duckdbExtensionFilePath("eh", "httpfs"),
    bytes: 389_034,
    sha256: "5e76d1fb0779c4803ebfd6fb49b80ff833c11b9a6f55208a701e63a491df1d5c",
  },
  {
    name: "json",
    platform: "eh",
    path: duckdbExtensionFilePath("eh", "json"),
    bytes: 820_646,
    sha256: "b997276c8e15cc3ebdeda340d73d15dc1c4f4755ad281280451cb0a2f79302e9",
  },
  {
    name: "parquet",
    platform: "mvp",
    path: duckdbExtensionFilePath("mvp", "parquet"),
    bytes: 2_867_304,
    sha256: "0785c6c95d003eff4faa7b3b4b660f02c9c92f6d68d135ddf330d42e3a650600",
  },
  {
    name: "httpfs",
    platform: "mvp",
    path: duckdbExtensionFilePath("mvp", "httpfs"),
    bytes: 312_242,
    sha256: "88e7d15f1c6ac066cca28b4ee1046486a5110783dea82c28fc4f973924f12498",
  },
  {
    name: "json",
    platform: "mvp",
    path: duckdbExtensionFilePath("mvp", "json"),
    bytes: 722_006,
    sha256: "5771b6d57335eca8e2ba4fdaacb491a53b49577bd7f1b0c39e2cd7a39b4e9313",
  },
];

/**
 * The manifest string the revision is derived from; canonical so a test and
 * a future vendoring script agree on entry order.
 *
 * @example
 * extensionManifestDigestInput(); // "v1.4.3/wasm_eh/parquet… 3045039 22765c8f…\n…"
 */
export function extensionManifestDigestInput(): string {
  return DUCKDB_EXTENSION_FILES.map(
    (file) => `${file.path} ${file.bytes} ${file.sha256}`,
  ).join("\n");
}
