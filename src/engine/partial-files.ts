import type { PartialFiles } from "./types.js";

/** A project with no `partials/` directory: every reference is missing. */
export const NO_PARTIAL_FILES: PartialFiles = {
  read: async () => undefined,
  list: async () => [],
};
