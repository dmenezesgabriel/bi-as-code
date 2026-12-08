/**
 * The base an exported widget module's `data/…` files resolve against.
 *
 * The module is served from the publishing origin, so its data lives
 * beside it, never under the host page's root:
 *
 * - the wasm and worker assets are emitted beside the SPA's own, referenced
 *   module-relative (vite's relative base), so `import.meta.url` puts them
 *   on the publishing origin;
 * - the data files live beside the module: it is always emitted at
 *   `<base>/widgets/<name>.js` and `data/` at `<base>/data/`, so
 *   `new URL("../", import.meta.url)` is the data base under any origin and
 *   any configured base. `import.meta.env.BASE_URL` cannot carry it — the
 *   lib build's `base: ""` bakes it empty.
 *
 * @example
 * mountWidget(container, spec, { dataBase: moduleDataBase() });
 */
export function moduleDataBase(): string {
  // `../` resolves at runtime against the emitted module's URL — vite must
  // not try to resolve it to a build-time asset.
  return new URL(/* @vite-ignore */ "../", import.meta.url).href;
}
