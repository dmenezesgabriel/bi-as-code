import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { watchFileAppearance } from "./file-appearance-watch.js";

const opened: (() => void)[] = [];
const roots: string[] = [];

function projectDir(): string {
  const root = mkdtempSync(join(tmpdir(), "biac-appearance-"));
  roots.push(root);
  return root;
}

function watchAppearance(dir: string): string[] {
  const seen: string[] = [];
  opened.push(
    watchFileAppearance({
      dir,
      file: "translations.yaml",
      onChange: () => seen.push("changed"),
    }),
  );
  return seen;
}

afterEach(() => {
  for (const stop of opened.splice(0)) stop();
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true });
});

describe("watchFileAppearance", () => {
  it("reports a creation of the watched file", async () => {
    const dir = projectDir();
    const seen = watchAppearance(dir);

    writeFileSync(join(dir, "translations.yaml"), "en:\n  a: A\n");

    await vi.waitFor(() => expect(seen).toEqual(["changed"]), {
      timeout: 5_000,
    });
  });

  it("ignores an edit while the file is present", async () => {
    const dir = projectDir();
    const file = join(dir, "translations.yaml");
    writeFileSync(file, "en:\n  a: A\n");
    const seen = watchAppearance(dir);

    writeFileSync(file, "en:\n  a: B\n");
    await new Promise((resolve) => setTimeout(resolve, 400));

    expect(seen).toEqual([]);
  });

  it("reports a deletion and a later recreation", async () => {
    const dir = projectDir();
    const file = join(dir, "translations.yaml");
    writeFileSync(file, "en:\n  a: A\n");
    const seen = watchAppearance(dir);

    rmSync(file);
    await vi.waitFor(() => expect(seen).toEqual(["changed"]), {
      timeout: 5_000,
    });
    writeFileSync(file, "en:\n  a: B\n");

    await vi.waitFor(() => expect(seen).toEqual(["changed", "changed"]), {
      timeout: 5_000,
    });
  });

  it("stops reporting once closed", async () => {
    const dir = projectDir();
    const seen = watchAppearance(dir);

    for (const stop of opened.splice(0)) stop();
    writeFileSync(join(dir, "translations.yaml"), "en:\n  a: A\n");
    await new Promise((resolve) => setTimeout(resolve, 400));

    expect(seen).toEqual([]);
  });

  it("ignores every other file in the directory", async () => {
    const dir = projectDir();
    const seen = watchAppearance(dir);

    writeFileSync(join(dir, "biac.config.ts"), "export default {};\n");
    await new Promise((resolve) => setTimeout(resolve, 400));

    expect(seen).toEqual([]);
  });
});
