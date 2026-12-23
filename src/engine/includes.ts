import type { ComponentFiles, Includes, PartialFiles } from "./types.js";

const NO_PARTIAL_FILES: PartialFiles = {
  read: async () => undefined,
  list: async () => [],
};

const NO_COMPONENT_FILES: ComponentFiles = {
  read: async () => undefined,
  list: async () => [],
};

/** A project with no `partials/` and no `components/`: every reference is missing. */
export const NO_INCLUDES: Includes = {
  partials: NO_PARTIAL_FILES,
  components: NO_COMPONENT_FILES,
};
