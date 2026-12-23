import { listFilesWithExtensions, readFileUnder } from "./disk-files.js";
import { projectPaths } from "./project-paths.js";
import type { ComponentFiles } from "./types.js";

const COMPONENT_EXTENSIONS = [".md", ".mdx"] as const;

/**
 * The project's `<root>/components/` directory on disk. A name that climbs
 * out of it (`../pages/a.md`) reads as missing, so a component can never come
 * from any other file of the project.
 *
 * @example
 * await diskComponentFiles("/site").read("KpiCard.md"); //  "---\ndescription: …"
 */
export function diskComponentFiles(root: string): ComponentFiles {
  const componentsDir = projectPaths(root).componentsDir;
  return {
    read: (name) => readFileUnder(componentsDir, name),
    list: () => listFilesWithExtensions(componentsDir, COMPONENT_EXTENSIONS),
  };
}
