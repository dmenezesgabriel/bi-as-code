import {
  DUCKDB_EXTENSION_NAMES,
  duckdbExtensionRepositoryPath,
} from "@contract/duckdb-extensions";
import { identifier, stringLiteral } from "./sql-identifier";
import { DataError } from "./types";

/**
 * The connection slice extension bootstrap needs — declared rather than
 * imported so a test drives it without wasm.
 */
export interface ExtensionConnection {
  query(sql: string): Promise<unknown>;
  close(): Promise<void>;
}

/**
 * The same-origin repository URL for the pinned DuckDB extensions. The path
 * lives under the site's base (`dataBase`), so a root build, a configured
 * base and an exported widget module all resolve the files the engine
 * served from that same base. No trailing slash: DuckDB appends
 * `/v<version>/wasm_<platform>/<name>.duckdb_extension.wasm` to this root,
 * and a trailing slash would make the browser request `…//v<version>/…`.
 *
 * @example
 * extensionRepositoryUrl("https://site.example.com/biac/");
 * // → "https://site.example.com/biac/_duckdb/fe408f28"
 */
export function extensionRepositoryUrl(dataBase: string): string {
  const base = dataBase.endsWith("/") ? dataBase : `${dataBase}/`;
  return new URL(duckdbExtensionRepositoryPath(), base).href.replace(/\/$/, "");
}

/**
 * Whether this build serves the pinned extensions from the site's origin.
 * `biac dev` and `biac build` bake the answer in from whether the project
 * installs `@biac/duckdb-extensions`; when it does not, the browser leaves
 * extension installs to duckdb-wasm, which fetches from DuckDB's host.
 *
 * @example
 * if (bundledExtensionsEnabled()) await installBundledExtensions(…);
 */
export function bundledExtensionsEnabled(
  env: { readonly BIAC_DUCKDB_EXTENSIONS?: boolean } = import.meta.env,
): boolean {
  return env.BIAC_DUCKDB_EXTENSIONS === true;
}

/**
 * Installs and loads every shipped extension from the site's own repository,
 * then turns off DuckDB's implicit auto-install and auto-load so a query
 * cannot reach the public extension host later. A failure names the
 * extension and repository URL in a `DataError` for the page's error face.
 *
 * @example
 * await installBundledExtensions(() => db.connect(), extensionRepositoryUrl(dataBaseUrl()));
 */
export async function installBundledExtensions(
  connect: () => Promise<ExtensionConnection>,
  repositoryUrl: string,
  names: readonly string[] = DUCKDB_EXTENSION_NAMES,
): Promise<void> {
  const connection = await connect();
  try {
    for (const name of names) {
      try {
        await connection.query(
          `INSTALL ${identifier(name)} FROM ${stringLiteral(repositoryUrl)}`,
        );
        await connection.query(`LOAD ${identifier(name)}`);
      } catch (cause) {
        throw new DataError({
          operation: "instantiate",
          detail: `extension ${name} ← ${repositoryUrl}`,
          cause,
        });
      }
    }
    await connection.query("SET GLOBAL autoinstall_known_extensions = false");
    await connection.query("SET GLOBAL autoload_known_extensions = false");
  } finally {
    await connection.close();
  }
}
