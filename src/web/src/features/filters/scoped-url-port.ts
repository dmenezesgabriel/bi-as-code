/**
 * A scope's view of the page URL: the params it shadows read as absent, so
 * a seeded value never inherits the page's, and every write is dropped, so
 * an iteration value never enters the URL (evidence's `dontUseQueryParam`).
 * Both rules live here rather than on each filter, because they are the
 * scope's contract, not an option a filter carries. Reads copy per call, as
 * `FilterUrlPort` requires.
 *
 * @example
 * const port = scopedUrlPort(browserFilterUrlPort, ["by_region"]);
 */
import type { FilterUrlPort } from "./filter-url-port";

export function scopedUrlPort(
  port: FilterUrlPort,
  shadowed: Iterable<string>,
): FilterUrlPort {
  const hidden = [...shadowed];
  return {
    read: () => {
      const url = port.read();
      if (!url) return undefined;
      for (const id of hidden) url.searchParams.delete(id);
      return url;
    },
    write: () => {},
  };
}
