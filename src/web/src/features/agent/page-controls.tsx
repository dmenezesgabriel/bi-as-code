import type { Filters } from "../filters/filters";

/** The live router controls an agent session drives in the open page. */
export interface PageRouterControls {
  navigate(route: string): void | Promise<void>;
  reload(): void;
  currentRoute(): string;
}

/** What one browser tab currently has mounted; either side is absent before it mounts. */
export interface MountedPageControls {
  readonly router?: PageRouterControls;
  readonly filters?: Filters;
}

let routerControls: PageRouterControls | undefined;
let mountedFilters: Filters | undefined;

/**
 * Registers the router an agent session drives; the most recent open tab
 * wins, as on the bridge. Returns the disposer its owner runs on teardown.
 *
 * @example
 * const dispose = registerPageRouter({ navigate, reload, currentRoute });
 */
export function registerPageRouter(controls: PageRouterControls): () => void {
  routerControls = controls;
  return () => {
    if (routerControls === controls) routerControls = undefined;
  };
}

/**
 * Registers the mounted page's `Filters` collection; a remounted page
 * replaces the previous collection. Returns the disposer its owner runs on
 * unmount.
 *
 * @example
 * const dispose = registerPageFilters(filters);
 */
export function registerPageFilters(filters: Filters): () => void {
  mountedFilters = filters;
  return () => {
    if (mountedFilters === filters) mountedFilters = undefined;
  };
}

/**
 * The controls this tab has mounted — absent while the router has not
 * mounted or the page has no filter scope.
 *
 * @example
 * const { router, filters } = readPageControls();
 */
export function readPageControls(): MountedPageControls {
  return { router: routerControls, filters: mountedFilters };
}
