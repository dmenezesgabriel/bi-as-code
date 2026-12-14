/**
 * The deployment's data base: the SPA's own origin plus the base path vite
 * baked (`/` at the root, `<base>/` when `biac.config.ts` sets `base`, per
 * ADR-0029). An exported widget module passes `new URL("../", import.meta.url)`
 * instead, so its data resolves beside the module on the publishing origin,
 * never under the host page's root.
 *
 * @example
 * dataBaseUrl(); // → "https://site.example.com/bi-as-code/"
 */
export function dataBaseUrl(): string {
  return new URL(import.meta.env.BASE_URL, location.origin).href;
}

/**
 * A project data path as the absolute URL the browser fetches. A relative
 * `data/…` path — a `sql:` table or a declared source's own database —
 * resolves under `dataBase`; an absolute URL is already reachable and passes
 * through unchanged, so every caller can resolve everything it holds.
 *
 * `new URL` resolves a relative path beside the base's last segment unless
 * the base ends in "/", so a slash-less base gets one before the join: a
 * caller's "…/bi-as-code" still means "…/bi-as-code/".
 *
 * @example
 * dataUrl("data/orders.csv", "https://site.example.com/biac/");
 * // → "https://site.example.com/biac/data/orders.csv"
 * dataUrl("https://cdn.example.com/w.duckdb", "https://site.example.com/");
 * // → "https://cdn.example.com/w.duckdb"
 */
export function dataUrl(source: string, dataBase: string): string {
  const base = dataBase.endsWith("/") ? dataBase : `${dataBase}/`;
  return new URL(source, base).href;
}
