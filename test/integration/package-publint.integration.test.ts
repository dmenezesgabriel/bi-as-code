import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { publint, type Message, type PackFile } from "publint";
import { beforeAll, describe, expect, it } from "vitest";
import { buildCli } from "../lib/dev-server.js";
import { dryRunPack } from "../lib/npm-pack.js";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");

/**
 * One lint message as one line — the rule's code and the manifest key it
 * points at — so a failure reads `error FILE_DOES_NOT_EXIST bin.biac` instead
 * of a nested object diff.
 *
 * @example
 * describeMessage({ type: "error", code: "FILE_DOES_NOT_EXIST", path: ["bin", "biac"] });
 * // "error FILE_DOES_NOT_EXIST bin.biac"
 */
function describeMessage(message: Message): string {
  return `${message.type} ${message.code} ${message.path.join(".")}`;
}

/**
 * The given packlist paths with their content, for publint's manual file list:
 * like an unpacked tarball, each entry names its file under the package root
 * the linter is given, so the root is spelled into every name.
 */
function readPacklist(packlistPaths: readonly string[]): PackFile[] {
  return packlistPaths.map((path) => {
    const absolute = join(REPO_ROOT, path);
    return { name: absolute, data: readFileSync(absolute) };
  });
}

describe("the published tarball", () => {
  let report: string[];

  // `prepack` only shapes the tarball through what it leaves in `dist/`, so the
  // test builds the CLI first and lints the npm packlist with scripts off, the
  // way `npm publish` uploads it.
  beforeAll(async () => {
    buildCli();
    const { messages } = await publint({
      pkgDir: REPO_ROOT,
      pack: "npm",
      strict: true,
    });
    report = messages.map(describeMessage);
  }, 180_000);

  it("passes publint's rule set on the npm packlist", () => {
    expect(report).toEqual([]);
  });

  // A clean report proves nothing unless the same linter catches the defect the
  // check exists for: a manifest naming a bin file the tarball does not carry.
  // Dropping the bin target from an otherwise identical packlist must make
  // publint name it.
  it("names a bin target the packlist does not carry", async () => {
    // Arrange
    const packlist = dryRunPack(REPO_ROOT).files.map((file) => file.path);
    expect(packlist).toContain("bin/biac");
    const withoutBinTarget = packlist.filter((path) => path !== "bin/biac");

    // Act
    const { messages } = await publint({
      pkgDir: REPO_ROOT,
      pack: { files: readPacklist(withoutBinTarget) },
      strict: true,
    });

    // Assert
    expect(messages.map(describeMessage)).toEqual([
      "error FILE_DOES_NOT_EXIST bin.biac",
    ]);
  }, 120_000);
});
