import { describe, expect, it } from "vitest";
import { DUCKDB_EXTENSION_NAMES } from "@contract/duckdb-extensions";
import {
  extensionRepositoryUrl,
  installBundledExtensions,
} from "./extension-boot";

/** A connection that records each SQL statement, and can fail on one. */
class FakeExtensionConnection {
  readonly queries: string[] = [];
  closed = false;
  failOn: ((sql: string) => Error | null) | null = null;

  async query(sql: string): Promise<void> {
    this.queries.push(sql);
    const failure = this.failOn?.(sql);
    if (failure) throw failure;
  }

  async close(): Promise<void> {
    this.closed = true;
  }
}

const REPOSITORY = "https://site.example.com/_duckdb/fe408f28/";

describe("extensionRepositoryUrl", () => {
  it("joins the revision repository under the site's base", () => {
    expect(extensionRepositoryUrl("https://site.example.com/biac/")).toBe(
      "https://site.example.com/biac/_duckdb/fe408f28/",
    );
  });

  it("treats a slash-less base as a directory", () => {
    expect(extensionRepositoryUrl("https://site.example.com/biac")).toBe(
      "https://site.example.com/biac/_duckdb/fe408f28/",
    );
  });
});

describe("installBundledExtensions", () => {
  it("installs and loads every shipped extension, then disables implicit fetches", async () => {
    const connection = new FakeExtensionConnection();

    await installBundledExtensions(async () => connection, REPOSITORY);

    const expected = DUCKDB_EXTENSION_NAMES.flatMap((name) => [
      `INSTALL "${name}" FROM '${REPOSITORY}'`,
      `LOAD "${name}"`,
    ]);
    expect(connection.queries).toEqual([
      ...expected,
      "SET GLOBAL autoinstall_known_extensions = false",
      "SET GLOBAL autoload_known_extensions = false",
    ]);
    expect(connection.closed).toBe(true);
  });

  it.each(["INSTALL", "LOAD"])(
    "names the failing extension and repository when %s fails, and closes the connection",
    async (failing) => {
      const connection = new FakeExtensionConnection();
      connection.failOn = (sql) =>
        sql.startsWith(failing) && sql.includes('"httpfs"')
          ? new Error("extension host unreachable")
          : null;

      await expect(
        installBundledExtensions(async () => connection, REPOSITORY),
      ).rejects.toThrow(
        `instantiate failed (extension httpfs ← ${REPOSITORY}): Error: extension host unreachable`,
      );
      expect(connection.closed).toBe(true);
      expect(
        connection.queries.some((sql) => sql.startsWith("SET GLOBAL")),
      ).toBe(false);
    },
  );

  it("quotes a repository URL carrying a quote so SQL cannot break out", async () => {
    const connection = new FakeExtensionConnection();

    await installBundledExtensions(
      async () => connection,
      "https://site.example.com/it's/",
      ["parquet"],
    );

    expect(connection.queries[0]).toBe(
      `INSTALL "parquet" FROM 'https://site.example.com/it''s/'`,
    );
  });
});
