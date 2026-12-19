import {
  projectCatalog,
  type ProjectCatalog,
} from "@/engine/project-catalog.js";
import { projectContext } from "@/engine/project-context.js";
import { projectPaths } from "@/engine/project-paths.js";
import { makeTempProject, writeProjectFiles } from "./temp-project.js";

export interface Settled<T> {
  ok: boolean;
  value?: T;
  message?: string;
}

/** A catalog over a new temp project holding `files`, cleaned up by its suite. */
export function makeCatalog(
  files: Record<string, string | Buffer>,
): ProjectCatalog {
  const root = makeTempProject("biac-catalog-");
  writeProjectFiles(root, files);
  return projectCatalog(projectContext(projectPaths(root)));
}

/** Resolves with either the result or the thrown message, so callers can assert both. */
export async function settle<T>(run: () => Promise<T>): Promise<Settled<T>> {
  try {
    return { ok: true, value: await run() };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : String(error),
    };
  }
}
