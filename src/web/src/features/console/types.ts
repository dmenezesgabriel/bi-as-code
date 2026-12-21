import type { RunQueryResult } from "@contract/agent";

/**
 * The dev-only query console's URL path as the router spells it. The URL a
 * reader opens is the route's directory form, `/__biac/console/`
 * (`PAGE_URL_TRAILING_SLASH`), under the `__biac/` namespace the dev server
 * already reserves for its page-source endpoint.
 */
export const CONSOLE_ROUTE = "/__biac/console";

/** What the console's route hands its page: the tables it can query. */
export type ConsolePageProps = {
  /** Every table the project's pages declare, sorted by name. */
  readonly tables: readonly string[];
};

/**
 * What the console's result area shows. Rows and an error are exclusive: a
 * run replaces the whole outcome, so a failure never leaves the previous
 * statement's rows beside it.
 */
export type ConsoleOutcome =
  | { readonly kind: "empty" }
  | { readonly kind: "running" }
  | { readonly kind: "rows"; readonly result: RunQueryResult }
  | { readonly kind: "error"; readonly message: string };
