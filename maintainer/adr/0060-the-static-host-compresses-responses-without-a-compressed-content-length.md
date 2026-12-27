# ADR-0060 — The static host compresses responses without a compressed Content-Length

Status: accepted
Date: 2026-12-27
Relates to: [ADR-0025](0025-a-remote-source-is-attached-read-only-in-the-browser.md), [ADR-0049](0049-bundled-duckdb-extensions-load-from-the-sites-origin.md), [ADR-0058](0058-the-build-compiles-each-page-once-and-the-dev-server-reuses-compiled-work.md)

## Context

`biac preview` and `biac serve` mount their static-host plugins ahead of Vite preview's file server. Vite's preview adds a gzip-only compression middleware (`@polka/compression`) that covers text, script, JSON and XML above 1 KiB, but its MIME list misses `application/wasm`; the 34 MB DuckDB wasm therefore crossed the wire uncompressed and also did not stick in Chrome's cache on a reload. A bare `biac serve` also inherits that gzip-only default, and ordinary static hosts are left to configure caching and compression themselves.

The static host already sent `Cache-Control: public, max-age=31536000, immutable` for `/assets/` through `serveHeadersMiddleware`, with HTML, the manifest and data files revalidating (`no-cache`). This decision adds response compression and tells plain static-host deployments what to configure.

Measured on the 4-core GitHub Codespace `biac-perf-jqpwrwr7w9gc5pg6` (2026-12-27), A = `origin/master` (`04d4b630`), B = this change; A already gzips text/script through Vite, so the prose delta is brotli versus gzip and the wasm delta is the new compression:

| Page / metric                                       | A (before)             | B (after)              | Change        |
| --------------------------------------------------- | ---------------------- | ---------------------- | ------------- |
| Docs `getting-started` cold wire bytes              | 403,844                | 388,810                | −3.7%         |
| Docs `getting-started` JS wire bytes                | 251,652                | 237,367                | −5.7%         |
| Docs `components/bar-chart` cold wire bytes         | 39,481,589             | 8,018,041              | −79.7%        |
| Example `orders-dashboard` cold wire bytes          | 40,276,466             | 8,834,285              | −78.1%        |
| Docs `getting-started` repeat-visit wire bytes      | 0                      | 0                      | unchanged     |
| Docs `components/bar-chart` repeat-visit wire bytes | 34,242,586             | 0                      | −100%         |
| Example `orders-dashboard` repeat-visit wire bytes  | 35,053,598             | 811,012                | −97.7%        |
| Cold page ready (median, prose / chart / SQL)       | 265 / 2,088 / 3,532 ms | 231 / 2,133 / 3,330 ms | not regressed |

Compression mechanism measured on the built example assets with Node's zlib (simultaneous size and CPU per file):

| Asset                           | gzip -6               | brotli q4             | brotli q5             | brotli q11              |
| ------------------------------- | --------------------- | --------------------- | --------------------- | ----------------------- |
| `index-*.js`                    | 56,343 B, 5.1 ms      | 56,582 B, 4.3 ms      | 52,934 B, 5.7 ms      | 48,447 B, 253.7 ms      |
| `react-vendor-*.js`             | 92,994 B, 7.6 ms      | 94,222 B, 5.4 ms      | 88,935 B, 8.1 ms      | 80,995 B, 492.5 ms      |
| `ui-vendor-*.js`                | 95,632 B, 6.8 ms      | 94,951 B, 5.7 ms      | 89,355 B, 7.6 ms      | 81,334 B, 468.8 ms      |
| `chart-family-*.js`             | 26,883 B, 2.1 ms      | 27,809 B, 1.4 ms      | 26,003 B, 2.6 ms      | 24,042 B, 101.7 ms      |
| `duckdb-browser-eh.worker-*.js` | 189,221 B, 14.9 ms    | 188,628 B, 10.9 ms    | 175,692 B, 16.0 ms    | 155,830 B, 1,239.8 ms   |
| `duckdb-eh-*.wasm`              | 7,712,125 B, 665.2 ms | 6,764,975 B, 434.1 ms | 6,187,091 B, 609.9 ms | not measured (too slow) |

## Decision drivers

- A reader should not transfer the 34 MB wasm uncompressed, and clients that accept brotli should get it.
- The server should stay simple: no extra build artifacts or dependency on a host's precompressed-file support.
- Range reads for parquet/database files, ETag revalidation, CORS `Vary: Origin` and operator headers must stay intact.
- A compressed response must not confuse clients that read both `Content-Length` and decoded body bytes; DuckDB-WASM's HTTP reader did when a cached `.wal` response carried the compressed length.

## Options considered

| Option                                                      | Pro                                               | Con                                                                                                                                                          |
| ----------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Rely on Vite preview's built-in gzip middleware             | No new code                                       | Misses `application/wasm`, gzip only, and does not mark compressed bodies consistently across hosts                                                          |
| Emit precompressed `.br`/`.gz` siblings at build time       | Server just picks a file; highest q11 ratio       | Build CPU and disk grow by ~6–8 MB per site; plain static hosts and GitHub Pages do not map `.br` siblings to `Content-Encoding` without extra configuration |
| On-the-fly brotli quality 11                                | Best ratio (~15% under q5)                        | 100–1,200 ms per asset on the server, too slow per request                                                                                                   |
| On-the-fly brotli quality 4                                 | Fast                                              | Larger than gzip -6 on several scripts                                                                                                                       |
| On-the-fly brotli quality 5 with gzip -6, cached per server | Smaller than gzip -6 everywhere at comparable CPU | First response per server pays ~0.6 s for the wasm; cached after that                                                                                        |
| Send `Content-Length` on a cached compressed response       | One fewer chunked framing                         | Browsers expose the compressed length while decoding the body; DuckDB-WASM rejected the cached `.wal` fallback as "more data than expected"                  |

## Decision

- `src/cli/serve-compression.ts` is a `Connect` middleware mounted by `staticHostPlugins` (`biac:preview-compression`) ahead of Vite's static server. It negotiates the highest-q `br` or `gzip` from `Accept-Encoding`, compresses GET 200/404 responses of at least 1 KiB whose media type is text, JavaScript, JSON, geo+json, wasm or SVG, and streams through `zlib` with brotli quality 5 or gzip level 6. It leaves HEAD, ranged, small, non-compressible and already-encoded responses untouched, merges `Vary: Accept-Encoding` with any existing `Vary` (for example `Origin`), and caches each compressed body per server process so the wasm and workers compress once.
- Compressed responses are always chunked: `Content-Length` is removed (including on cache hits) rather than set to the compressed byte count. This avoids the DuckDB-WASM mismatch when a cached compressed `.wal` fallback is read.
- The middleware captures the negotiated encoding and temporarily clears `Accept-Encoding` for the synchronous `next()` pass, because Vite preview installs its gzip-only middleware after plugin middlewares; without that, Vite's gzip pre-empts the brotli encoding negotiated here. The header is restored when `next()` returns.
- Immutable caching remains `serveHeadersMiddleware`'s one-year `Cache-Control` on `<base>assets/`; HTML, the page manifest and data keep sirv's `no-cache` revalidation. `docs/pages/ship/build-preview-serve.md` and `docs/pages/ship/deploy-on-aws.md` state the policy and tell plain static-host operators to configure immutable `assets/`, revalidating HTML/data and gzip/brotli themselves.

## Consequences

- Cold transfers of SQL and chart pages drop by ~78–80% (dominated by the wasm), and brotli q5 makes text/script pages ~4–6% smaller than Vite's gzip default.
- Repeat visits on a chart page transfer 0 bytes for compressed immutable assets; the 34 MB wasm no longer refetches on reload. The orders-dashboard reload still transfers 811 KB of uncompressed data files, not the wasm.
- First compression of the wasm happens once per server process (~0.6 s CPU) and is cached in memory (~6.2 MB); a server process serving many builds should be restarted or will retain cached bodies up to 128 entries.
- A client that requires `Accept-Encoding: identity` keeps receiving uncompressed bytes; ranged parquet/database reads are unchanged.
- `serve-compression.unit.test.ts` covers negotiation, brotli/gzip, cache reuse without a compressed `Content-Length`, Vary merging, HEAD/range/small/already-encoded pass-through, chunked writes and end-only HTML; all 17 tests pass. The docs-ship integration assertion and the static-build CORS test were updated for the new `Vary` value.
