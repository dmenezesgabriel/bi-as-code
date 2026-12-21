import type { ConsoleState, RunQueryResult } from "@contract/agent";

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

/** What one mounted console offers the surfaces that drive it. */
export interface ConsoleControls {
  /** The console as it stands: its statement, tables and one result. */
  read(): ConsoleState;
  /** Replaces the editor's statement, as a paste over it does; never runs it. */
  setStatement(sql: string): ConsoleState;
  /** Runs the statement the editor holds and answers the state once it settles. */
  run(): Promise<ConsoleState>;
}

/** What a console mount is built from. */
export type ConsoleControlDeps = {
  /** Every table the console offers to a statement. */
  readonly tables: readonly string[];
  /** The one execution path a run takes, shared with the agent's `run_query`. */
  readonly runStatement: (sql: string) => Promise<RunQueryResult>;
  /** Writes a statement into the editor that shows it. */
  readonly writeStatement: (sql: string) => void;
};

/** A mounted console: its controls plus the subscription a React render reads. */
export interface ConsoleSession extends ConsoleControls {
  /** Tells `listener` after every change; the returned disposer removes it. */
  subscribe(listener: () => void): () => void;
}

/** Supplies the console a tab has mounted, or nothing while its route is closed. */
export type ConsoleControlsReader = () => ConsoleSession | undefined;
