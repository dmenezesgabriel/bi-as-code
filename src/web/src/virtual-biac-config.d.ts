// Types the site-config module served by the engine's vite plugin —
// `virtual:` ids have no real file for tsc to resolve, so the module's
// runtime surface is declared here over the wire contract
// (`src/contract/config.ts`). The module regenerates when `biac.config.ts`
// changes.
declare module "virtual:biac-config" {
  export type { BiacConfig } from "@contract/config";
  export const config: import("@contract/config").BiacConfig;
}
