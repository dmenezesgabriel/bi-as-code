import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  cleanupProjects,
  makeTempProject,
  writeProjectFile,
} from "../../test/lib/temp-project.js";
import { loadProjectEnv } from "./project-env.js";

const VAR = "BIAC_PROJECT_ENV_TEST_VAR";

afterEach(() => {
  cleanupProjects();
  delete process.env[VAR];
});

describe("loadProjectEnv", () => {
  it("reads <project>/.env into the environment", () => {
    const root = makeTempProject("biac-project-env-");
    writeProjectFile(root, ".env", `${VAR}=from-the-file\n`);

    loadProjectEnv(root);

    expect(process.env[VAR]).toBe("from-the-file");
  });

  it("lets an already-set variable win, so a deployment keeps its own value", () => {
    const root = makeTempProject("biac-project-env-");
    writeProjectFile(root, ".env", `${VAR}=from-the-file\n`);
    process.env[VAR] = "from-the-process";

    loadProjectEnv(root);

    expect(process.env[VAR]).toBe("from-the-process");
  });

  it("does nothing when the project has no .env", () => {
    const root = makeTempProject("biac-project-env-");

    expect(() => loadProjectEnv(root)).not.toThrow();
    expect(process.env[VAR]).toBeUndefined();
  });

  it("reads quotes, comments and blank lines as a .env does", () => {
    const root = makeTempProject("biac-project-env-");
    writeProjectFile(
      root,
      ".env",
      `# a comment\n\n${VAR}="quoted value"\nOTHER_BIAC_TEST_VAR=plain\n`,
    );

    loadProjectEnv(root);

    expect(process.env[VAR]).toBe("quoted value");
    expect(process.env.OTHER_BIAC_TEST_VAR).toBe("plain");
    delete process.env.OTHER_BIAC_TEST_VAR;
  });

  it("names the file when it cannot be read", () => {
    const root = makeTempProject("biac-project-env-");
    const file = join(root, ".env");
    mkdirSync(file);

    expect(() => loadProjectEnv(root)).toThrow(
      new RegExp(`could not read ${file.replaceAll(".", "\\.")}`),
    );
  });
});
