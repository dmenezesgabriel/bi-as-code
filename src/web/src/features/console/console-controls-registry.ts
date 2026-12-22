import {
  CONSOLE_ROUTE,
  type ConsoleControlsReader,
  type ConsoleSession,
} from "./types";

let mounted: ConsoleSession | undefined;

/**
 * Registers the console this tab has mounted; a second mount replaces the
 * first. Returns the disposer its owner runs on unmount.
 *
 * @example
 * const dispose = registerConsoleControls(session);
 */
export function registerConsoleControls(controls: ConsoleSession): () => void {
  mounted = controls;
  return () => {
    if (mounted === controls) mounted = undefined;
  };
}

/**
 * The console this tab has mounted, absent while its dev-only route is closed.
 *
 * @example
 * readConsoleControls(); // → the session, or undefined on a manifest page
 */
export function readConsoleControls(): ConsoleSession | undefined {
  return mounted;
}

/**
 * The mounted console, or an error naming the route that opens one — what
 * both agent surfaces answer while a reader is on another page.
 *
 * @example
 * requireConsoleControls().run();
 */
export function requireConsoleControls(
  read: ConsoleControlsReader = readConsoleControls,
): ConsoleSession {
  const controls = read();
  if (controls !== undefined) return controls;
  throw new Error(
    `No query console is mounted; open ${CONSOLE_ROUTE}/ under biac dev and retry`,
  );
}
