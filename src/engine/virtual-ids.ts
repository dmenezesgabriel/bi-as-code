import { VIRTUAL_CONFIG_ID } from "./config-module.js";
import { VIRTUAL_LANGUAGES_ID } from "./languages-module.js";
import { VIRTUAL_SEARCH_ID } from "./search-module.js";
import { VIRTUAL_TRANSLATIONS_ID } from "./translations-module.js";

/** The page manifest module the SPA imports. */
export const VIRTUAL_MANIFEST_ID = "virtual:biac-pages";

/**
 * The ids vite keys each virtual module's graph entry on: the public
 * `virtual:biac-*` specifier, prefixed with a NUL so no real file can shadow
 * it. One table, because the hooks that resolve, load and invalidate these
 * modules have to agree on the same string.
 */
export const RESOLVED_MANIFEST_ID = `\0${VIRTUAL_MANIFEST_ID}`;
export const RESOLVED_CONFIG_ID = `\0${VIRTUAL_CONFIG_ID}`;
export const RESOLVED_TRANSLATIONS_ID = `\0${VIRTUAL_TRANSLATIONS_ID}`;
export const RESOLVED_LANGUAGES_ID = `\0${VIRTUAL_LANGUAGES_ID}`;
export const RESOLVED_SEARCH_ID = `\0${VIRTUAL_SEARCH_ID}`;
