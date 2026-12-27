import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const GATE_SH = path.join(ROOT, "scripts/gate.sh");
const tempDirs: string[] = [];

function fakePnpmScript(cases: string): string {
  return `#!/usr/bin/env bash
set -euo pipefail
# gate.sh invokes: pnpm -s <script>
shift
case "$1" in
${cases}
  *) echo "OK_$1"; exit 0 ;;
esac
`;
}

function createFakePnpmBin(failMap: Record<string, number>): string {
  const binDir = mkdtempSync(path.join(tmpdir(), "biac-fake-pnpm-"));
  tempDirs.push(binDir);
  const cases = Object.entries(failMap)
    .map(
      ([name, code]) =>
        `  ${JSON.stringify(name)}) echo "FAIL_${name}"; exit ${code} ;;`,
    )
    .join("\n");
  const fakePnpm = path.join(binDir, "pnpm");
  writeFileSync(fakePnpm, fakePnpmScript(cases));
  chmodSync(fakePnpm, 0o755);
  return binDir;
}

function runStaticChecksWithFakePnpm(
  failMap: Record<string, number>,
  extraEnv: Record<string, string> = {},
) {
  const binDir = createFakePnpmBin(failMap);
  const env = {
    ...process.env,
    PATH: `${binDir}:${process.env.PATH ?? ""}`,
    ...extraEnv,
  };
  const script =
    "source <(sed -n '/^run_static_checks()/,/^}/p' \"$1\"); run_static_checks";
  const args = ["-euo", "pipefail", "-c", script, "_", GATE_SH];
  // eslint-disable-next-line sonarjs/no-os-command-from-path -- the gate runs under whatever `bash` the caller has, and the stub `pnpm` directory is put on PATH on purpose
  return spawnSync("bash", args, { encoding: "utf8", env });
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe("scripts/gate.sh run_static_checks", () => {
  it("exits 0 and reports every static check when all pass", () => {
    const res = runStaticChecksWithFakePnpm({});
    expect(res.status).toBe(0);
    for (const name of [
      "typecheck",
      "lint",
      "lint:style",
      "format:check",
      "knip",
      "dep:cruise",
      "jscpd",
      "fallow:dead-code",
      "fallow:score",
    ]) {
      expect(res.stdout).toContain(`gate: ${name} passed`);
    }
  });

  it("exits non-zero and prints the failure block when a check fails", () => {
    const res = runStaticChecksWithFakePnpm({ typecheck: 7 });
    expect(res.status).not.toBe(0);
    expect(res.stderr).toContain("gate: typecheck FAILED (exit 7):");
    expect(res.stderr).toContain("FAIL_typecheck");
  });

  it("exits non-zero when a check exits 255", () => {
    const res = runStaticChecksWithFakePnpm({ knip: 255 });
    expect(res.status).not.toBe(0);
    expect(res.stderr).toContain("gate: knip FAILED (exit 255):");
  });

  it("exits non-zero and prints both blocks when two checks fail", () => {
    const res = runStaticChecksWithFakePnpm({ typecheck: 3, knip: 5 });
    expect(res.status).not.toBe(0);
    expect(res.stderr).toContain("gate: typecheck FAILED (exit 3):");
    expect(res.stderr).toContain("FAIL_typecheck");
    expect(res.stderr).toContain("gate: knip FAILED (exit 5):");
    expect(res.stderr).toContain("FAIL_knip");
  });

  it("rejects non-positive BIAC_STATIC_JOBS values", () => {
    const res = runStaticChecksWithFakePnpm({}, { BIAC_STATIC_JOBS: "0" });
    expect(res.status).toBe(2);
    expect(res.stderr).toContain("BIAC_STATIC_JOBS");
  });
});
