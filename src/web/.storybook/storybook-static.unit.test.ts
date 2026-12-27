// @vitest-environment node
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  assertStorybookBundleFresh,
  hashStorybookInputs,
  readStorybookStamp,
  STORYBOOK_STAMP_FILE,
  storybookInputFiles,
  writeStorybookStamp,
} from "./storybook-static";

const temporaryRoots: string[] = [];

function temporaryRoot(): string {
  const root = mkdtempSync(path.join(tmpdir(), "biac-storybook-static-"));
  temporaryRoots.push(root);
  return root;
}

function writeFile(root: string, relative: string, content: string): void {
  const absolute = path.join(root, relative);
  mkdirSync(path.dirname(absolute), { recursive: true });
  writeFileSync(absolute, content);
}

afterEach(() => {
  for (const root of temporaryRoots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
});

describe("hashStorybookInputs", () => {
  it("is deterministic and changes when a listed input's content changes", () => {
    // Arrange
    const root = temporaryRoot();
    const tree = { directories: ["src"], files: ["package.json"] };
    writeFile(root, "package.json", '{"name":"a"}');
    writeFile(root, "src/a.ts", "export const a = 1;\n");

    // Act
    const first = hashStorybookInputs(root, tree);
    const second = hashStorybookInputs(root, tree);
    writeFile(root, "src/a.ts", "export const a = 2;\n");
    const edited = hashStorybookInputs(root, tree);

    // Assert
    expect(first.hash).toBe(second.hash);
    expect(first.inputs).toBe(2);
    expect(edited.hash).not.toBe(first.hash);
  });

  it("ignores files outside the input tree", () => {
    // Arrange
    const root = temporaryRoot();
    const tree = { directories: ["src"], files: [] };
    writeFile(root, "src/a.ts", "a");
    const before = hashStorybookInputs(root, tree);

    // Act
    writeFile(root, "dist/storybook/index.html", "ignored");
    const after = hashStorybookInputs(root, tree);

    // Assert
    expect(after.hash).toBe(before.hash);
  });

  it("excludes test files from the real Storybook input tree", () => {
    // Arrange
    const root = temporaryRoot();
    writeFile(root, "src/web/.storybook/main.ts", "export default {};\n");
    const before = hashStorybookInputs(root);

    // Act
    writeFile(root, "src/web/.storybook/example.test.ts", "test();\n");
    const after = hashStorybookInputs(root);

    // Assert
    expect(after.inputs).toBe(before.inputs);
    expect(after.hash).toBe(before.hash);
  });

  it("lists input paths sorted as POSIX relative paths", () => {
    // Arrange
    const root = temporaryRoot();
    const tree = { directories: ["src"], files: ["package.json"] };
    writeFile(root, "src/nested/b.ts", "b");
    writeFile(root, "src/a.ts", "a");
    writeFile(root, "package.json", "{}");

    // Act
    const relatives = storybookInputFiles(root, tree).map(
      (file) => file.relative,
    );

    // Assert
    expect(relatives).toEqual(["package.json", "src/a.ts", "src/nested/b.ts"]);
  });
});

describe("storybook build stamp", () => {
  it("accepts a bundle stamped from unchanged inputs", () => {
    // Arrange
    const root = temporaryRoot();
    const bundle = path.join(root, "dist/storybook");
    mkdirSync(bundle, { recursive: true });
    writeFile(root, "package.json", "{}");
    writeFile(root, "src/web/.storybook/main.ts", "export default {};\n");

    // Act
    const stamp = writeStorybookStamp(bundle, root);

    // Assert
    expect(stamp).toEqual({
      version: 1,
      inputsHash: hashStorybookInputs(root).hash,
      inputs: hashStorybookInputs(root).inputs,
    });
    expect(readStorybookStamp(bundle)).toEqual(stamp);
    expect(() => assertStorybookBundleFresh(bundle, root)).not.toThrow();
  });

  it("rejects a bundle whose source inputs changed after the build", () => {
    // Arrange
    const root = temporaryRoot();
    const bundle = path.join(root, "dist/storybook");
    mkdirSync(bundle, { recursive: true });
    writeFile(root, "package.json", "{}");
    writeFile(root, "src/web/src/App.tsx", "export const App = () => null;\n");
    const stamp = writeStorybookStamp(bundle, root);
    writeFile(
      root,
      "src/web/src/App.tsx",
      "export const App = () => 'changed';\n",
    );
    const current = hashStorybookInputs(root);

    // Act
    const verify = (): void => assertStorybookBundleFresh(bundle, root);

    // Assert
    expect(verify).toThrow(/is stale/);
    expect(verify).toThrow(current.hash);
    expect(verify).toThrow(stamp.inputsHash);
    expect(verify).toThrow(/pnpm storybook:build/);
  });

  it("rejects a bundle with no stamp and names the build command", () => {
    // Arrange
    const root = temporaryRoot();
    const bundle = path.join(root, "dist/storybook");
    mkdirSync(bundle, { recursive: true });

    // Act
    const verify = (): void => assertStorybookBundleFresh(bundle, root);

    // Assert
    expect(verify).toThrow(new RegExp(STORYBOOK_STAMP_FILE));
    expect(verify).toThrow(/pnpm storybook:build/);
  });

  it("rejects malformed JSON and stamps of an unexpected shape", () => {
    // Arrange
    const root = temporaryRoot();
    const bundle = path.join(root, "dist/storybook");
    mkdirSync(bundle, { recursive: true });
    writeFile(root, `dist/storybook/${STORYBOOK_STAMP_FILE}`, "{not json");

    // Act
    const readBroken = (): void => {
      readStorybookStamp(bundle);
    };

    // Assert
    expect(readBroken).toThrow(/not valid JSON/);
    expect(readBroken).toThrow(
      /\{"version":1,"inputsHash":string,"inputs":number\}/,
    );

    // Arrange
    writeFile(
      root,
      `dist/storybook/${STORYBOOK_STAMP_FILE}`,
      JSON.stringify({ version: 2, inputsHash: "x", inputs: 1 }),
    );

    // Act
    const readWrongShape = (): void => {
      readStorybookStamp(bundle);
    };

    // Assert
    expect(readWrongShape).toThrow(/unexpected shape/);
    expect(readWrongShape).toThrow(/"version":2/);
  });

  it("leaves the stamp readable after writing and never mutates inputs", () => {
    // Arrange
    const root = temporaryRoot();
    const bundle = path.join(root, "dist/storybook");
    mkdirSync(bundle, { recursive: true });
    writeFile(root, "package.json", '{"name":"unchanged"}');

    // Act
    writeStorybookStamp(bundle, root);

    // Assert
    expect(readFileSync(path.join(root, "package.json"), "utf8")).toBe(
      '{"name":"unchanged"}',
    );
  });
});
