import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { serveStaticDir, type StaticDir } from "../lib/static-server.js";
import {
  cleanupProjects,
  makeTempProject,
  writeProjectFile,
  writeProjectFiles,
} from "../lib/temp-project.js";

const SCRIPT = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../scripts/fetch-duckdb-extensions.mjs",
);

const PARQUET_PATH = "v1.4.3/wasm_eh/parquet.duckdb_extension.wasm";
const JSON_PATH = "v1.4.3/wasm_mvp/json.duckdb_extension.wasm";
const PARQUET_BYTES = Buffer.from("the parquet extension the host serves\n");
const JSON_BYTES = Buffer.from("the json extension the host serves\n");
const TWO_SERVED: Record<string, Buffer> = {
  [PARQUET_PATH]: PARQUET_BYTES,
  [JSON_PATH]: JSON_BYTES,
};

function sha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

interface ManifestEntry {
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
}

interface Fixture {
  readonly packageDir: string;
  readonly cacheDir: string;
  readonly host: StaticDir;
  readonly url: string;
  readonly manifestPath: string;
}

interface Run {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

afterEach(cleanupProjects);

/**
 * A package dir with a manifest, a separate cache dir, and a static host
 * serving `served` under the same relative paths the manifest names.
 */
async function fixture(
  entries: ManifestEntry[],
  served: Record<string, Buffer>,
): Promise<Fixture> {
  const dir = makeTempProject("biac-fetch-");
  const packageDir = join(dir, "package");
  const manifestPath = join(packageDir, "extensions.json");
  writeProjectFiles(join(dir, "host"), served);
  writeProjectFile(
    packageDir,
    "extensions.json",
    `${JSON.stringify(
      { version: "1.4.3", revision: "fe408f28", files: entries },
      null,
      2,
    )}\n`,
  );
  const host = await serveStaticDir(join(dir, "host"));
  return {
    packageDir,
    cacheDir: join(dir, "cache"),
    host,
    url: host.url,
    manifestPath,
  };
}

/**
 * Runs the script against a fixture and stops its host, so the caller's
 * assertions see the files rather than a server that outlives the test. The
 * spawn is asynchronous because the host answers from this process.
 */
async function fetchFrom(target: Fixture): Promise<Run> {
  const args = [
    SCRIPT,
    "--base-url",
    target.url,
    "--package-dir",
    target.packageDir,
    "--cache-dir",
    target.cacheDir,
  ];
  const run = await new Promise<Run>((resolve) => {
    execFile(
      process.execPath,
      args,
      { encoding: "utf8" },
      (error, stdout, stderr) =>
        resolve({ status: exitStatus(error), stdout, stderr }),
    );
  });
  await target.host.close();
  return run;
}

function exitStatus(
  error: { code?: string | number | null } | null,
): number | null {
  if (error === null) return 0;
  return typeof error.code === "number" ? error.code : null;
}

const TWO_ENTRIES: ManifestEntry[] = [
  {
    path: PARQUET_PATH,
    bytes: PARQUET_BYTES.byteLength,
    sha256: sha256(PARQUET_BYTES),
  },
  { path: JSON_PATH, bytes: JSON_BYTES.byteLength, sha256: sha256(JSON_BYTES) },
];

function expectBytes(file: string, bytes: Buffer): void {
  expect(readFileSync(file)).toEqual(bytes);
}

describe("fetching the pinned DuckDB extensions", () => {
  it("downloads every manifest entry into the package and the cache, verified", async () => {
    // Arrange
    const target = await fixture(TWO_ENTRIES, TWO_SERVED);

    // Act
    const run = await fetchFrom(target);

    // Assert
    expect(run.stderr).toBe("");
    expect(run.status).toBe(0);
    for (const entry of TWO_ENTRIES) {
      expect(run.stdout).toContain(
        `fetched ${entry.path} (${entry.bytes} bytes, sha256 ${entry.sha256})`,
      );
    }
    for (const [path, bytes] of [
      [PARQUET_PATH, PARQUET_BYTES],
      [JSON_PATH, JSON_BYTES],
    ] as const) {
      expectBytes(join(target.packageDir, path), bytes);
      expectBytes(join(target.cacheDir, path), bytes);
    }
  });

  it("is idempotent: a second run verifies the files and needs no host", async () => {
    // Arrange
    const target = await fixture(TWO_ENTRIES, TWO_SERVED);
    expect((await fetchFrom(target)).status).toBe(0);

    // Act — the host is stopped, so any download attempt would fail the run.
    const run = await fetchFrom(target);

    // Assert
    expect(run.status).toBe(0);
    for (const entry of TWO_ENTRIES) {
      expect(run.stdout).toContain(
        `verified ${entry.path} (${entry.bytes} bytes, sha256 ${entry.sha256})`,
      );
    }
  });

  it("fills the package from a verified cache without a host", async () => {
    // Arrange
    const target = await fixture(TWO_ENTRIES, TWO_SERVED);
    expect((await fetchFrom(target)).status).toBe(0);
    rmSync(join(target.packageDir, "v1.4.3"), { recursive: true });

    // Act
    const run = await fetchFrom(target);

    // Assert
    expect(run.status).toBe(0);
    for (const entry of TWO_ENTRIES) {
      expect(run.stdout).toContain(
        `cached ${entry.path} (${entry.bytes} bytes, sha256 ${entry.sha256})`,
      );
    }
    expectBytes(join(target.packageDir, PARQUET_PATH), PARQUET_BYTES);
    expectBytes(join(target.packageDir, JSON_PATH), JSON_BYTES);
  });

  it("rejects a corrupted cached file, naming the file, the expected and the actual", async () => {
    // Arrange
    const target = await fixture(TWO_ENTRIES, TWO_SERVED);
    expect((await fetchFrom(target)).status).toBe(0);
    const cached = join(target.cacheDir, PARQUET_PATH);
    appendFileSync(cached, "x");
    const corrupted = readFileSync(cached);

    // Act
    const run = await fetchFrom(target);

    // Assert
    expect(run.status).toBe(1);
    expect(run.stderr).toContain(
      `${cached}: expected ${PARQUET_BYTES.byteLength} bytes, sha256 ${sha256(PARQUET_BYTES)}; got ${corrupted.byteLength} bytes, sha256 ${sha256(corrupted)}`,
    );
    expectBytes(join(target.packageDir, PARQUET_PATH), PARQUET_BYTES);
  });

  it("refuses a download whose bytes differ, and writes nothing", async () => {
    // Arrange
    const substituted = Buffer.from("a different parquet extension\n");
    const target = await fixture(
      [
        {
          path: PARQUET_PATH,
          bytes: PARQUET_BYTES.byteLength,
          sha256: sha256(PARQUET_BYTES),
        },
      ],
      { [PARQUET_PATH]: substituted },
    );

    // Act
    const run = await fetchFrom(target);

    // Assert
    expect(run.status).toBe(1);
    expect(run.stderr).toContain(
      `expected ${PARQUET_BYTES.byteLength} bytes, sha256 ${sha256(PARQUET_BYTES)}; got ${substituted.byteLength} bytes, sha256 ${sha256(substituted)}`,
    );
    expect(existsSync(join(target.packageDir, PARQUET_PATH))).toBe(false);
    expect(existsSync(join(target.cacheDir, PARQUET_PATH))).toBe(false);
  });

  it("fails naming the file and the answer when the host has no such extension", async () => {
    // Arrange
    const target = await fixture(TWO_ENTRIES, {});

    // Act
    const run = await fetchFrom(target);

    // Assert
    expect(run.status).toBe(1);
    expect(run.stderr).toContain(PARQUET_PATH);
    expect(run.stderr).toContain("404");
  });

  it("fails naming the file when the host cannot be reached", async () => {
    // Arrange
    const target = await fixture(TWO_ENTRIES, TWO_SERVED);
    await target.host.close();

    // Act
    const run = await fetchFrom(target);

    // Assert
    expect(run.status).toBe(1);
    expect(run.stderr).toContain(PARQUET_PATH);
  });

  it("rejects a manifest entry with no checksum, naming the manifest and the entry", async () => {
    // Arrange
    const target = await fixture(
      [
        {
          path: PARQUET_PATH,
          bytes: PARQUET_BYTES.byteLength,
        } as ManifestEntry,
      ],
      TWO_SERVED,
    );

    // Act
    const run = await fetchFrom(target);

    // Assert
    expect(run.status).toBe(1);
    expect(run.stderr).toContain(target.manifestPath);
    expect(run.stderr).toContain("files[0]");
  });
});
