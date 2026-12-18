# ADR-0048 — Operator response headers and a measured Content-Security-Policy

Status: accepted
Date: 2026-12-18
Amends: [ADR-0030](0030-biac-serve-is-env-basic-auth-that-fails-closed-beyond-localhost.md)

## Context

`biac serve` already sends hardened response headers on every response and a framing policy derived from `biac.config.ts` `embed.origins` ([ADR-0022](0022-framing-is-denied-unless-the-project-lists-the-origin.md), [ADR-0030](0030-biac-serve-is-env-basic-auth-that-fails-closed-beyond-localhost.md)). A deployer facing a security review also needs headers the server does not hardcode — most importantly a `Content-Security-Policy` to restrict scripts, styles, workers and network access — without depending on a fronting proxy or CDN to add them.

The shell ships inline scripts (`src/web/index.html` and the theme value injected by `src/engine/index-html-plugin.ts`), ECharts and React set inline style attributes, and duckdb-wasm compiles WebAssembly in a same-origin worker. A CSP strict enough to be useful therefore has to be measured against the built app, not copied from a generic template. A policy hand-written in the server would also be unable to account for project-specific remote data sources and future shell assets, so the deployer must supply the policy while `biac serve` supplies the framing policy and hardened defaults.

## Decision drivers

- One environment variable adds arbitrary response headers to every `biac serve` response, in the same environment-only configuration model as ADR-0030.
- A malformed configuration fails before the server listens and names the offending line and expected shape.
- Headers apply to every response — pages, assets, data files, redirects, `304`, `401`, `404`, the health check, and under a configured `base` — because a header missing on an error or cached response is not a policy.
- Operator headers cannot weaken the headers biac owns, and a configured `Content-Security-Policy` cannot widen the framing allowlist.
- The documented CSP is proven in the browser: the shell, ECharts and duckdb-wasm render with a clean console.

## Options considered

| Option                                                                              | Pro                                                                                                | Con                                                                                                                                               |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| No mechanism; require a fronting proxy for CSP                                      | Keeps `biac serve` small                                                                           | A standalone container cannot satisfy a security review; `biac serve`'s own headers already exist because a proxy is optional                     |
| Hardcode a CSP in `biac serve`                                                      | Zero configuration                                                                                 | Cannot know remote source origins, project brand CSS or future assets; a policy that blocks a real deployment is worse than one the operator owns |
| One environment variable per header                                                 | No syntax to parse                                                                                 | Needs an invented mapping from environment names to hyphenated headers; awkward for CSP values                                                    |
| One `BIAC_RESPONSE_HEADERS` variable with newline-separated `Name: value` lines     | A CSP is one line; several headers stay readable; one parser and one error surface                 | Newlines are slightly awkward in shell/Docker examples; documented as a single-line value for the common case                                     |
| JSON object in one variable                                                         | Unambiguous                                                                                        | Shell quoting and escaping make CSP values error-prone                                                                                            |
| Apply operator headers after biac's own                                             | Operator can override anything                                                                     | Could silently weaken `nosniff`, `no-referrer`, immutable caching or CORS                                                                         |
| Replace the CSP header with the operator's                                          | One header on the wire                                                                             | The operator cannot know or control `embed.origins`; replacing it would silently disable clickjacking protection                                  |
| Send the operator's CSP as a separate header beside biac's `frame-ancestors` policy | Both policies are parsed and enforced by the browser; framing stays governed by the project config | Two `Content-Security-Policy` headers appear in `curl -I`; the guide explains both                                                                |
| `'unsafe-inline'` for scripts                                                       | Simple policy                                                                                      | Defeats the main benefit of CSP; the shell's inline scripts are fixed and can be hashed                                                           |
| Hash the inline scripts, allow inline styles only                                   | Keeps script injection protection while the real app runs                                          | The policy must be regenerated if the shell's inline script text changes; the browser test pins the documented policy                             |

## Decision

`biac serve` and `biac preview` read `BIAC_RESPONSE_HEADERS` from the environment (`src/cli/serve-headers.ts`, wired in `src/cli/commands/serve.ts` and `src/cli/commands/preview.ts`), so a measured policy can be checked locally before deploying. The value is zero or more lines, each `Name: value`; blank lines are ignored; names must be HTTP token characters, values must be non-empty and contain no control characters; duplicate names are refused. Parsing happens before the server listens and throws an error naming the command, `BIAC_RESPONSE_HEADERS`, the line number, the offending content and the expected `Name: value` shape.

The parsed headers are set in `serveHeadersMiddleware` before biac's own headers and before the health, auth and static middleware. Where a response later sets the same header (biac's `X-Content-Type-Options`, `Referrer-Policy`, framing policy, cache control, CORS, content type, content length, ETag or auth challenge), that response-specific value wins. `frameAncestorsMiddleware` appends its `Content-Security-Policy` policy when one is already present rather than replacing it, so the browser enforces both the operator's policy and the project's framing policy; an operator CSP cannot loosen `embed.origins`.

`docs/pages/ship/build-preview-serve.md` documents the variable and its syntax. `docs/pages/ship/deploy-on-aws.md` gives the measured CSP for a standard build: `default-src 'self'`, `script-src 'self' 'wasm-unsafe-eval'` plus hashes for the shell's inline scripts (the fixed theme bootstrap and each built-in theme value), `style-src 'self' 'unsafe-inline'`, `img-src 'self' data: blob:`, `font-src 'self'`, `connect-src 'self'`, `worker-src 'self' blob:`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, and no `frame-ancestors` directive (the server's own policy carries that). `'wasm-unsafe-eval'` is enough for duckdb-wasm; `'unsafe-eval'` is not needed. The DuckDB extensions load from the site's own origin, so `connect-src` needs no DuckDB host. The guide says to add remote source origins to `connect-src` and explains why the policy allows inline styles and wasm evaluation. `test/e2e-browser/serve.spec.ts` reads the policy from the guide and drives a real page with it, asserting zero console errors.

## Consequences

- A deployer can satisfy common security-header requirements with `BIAC_RESPONSE_HEADERS` alone; no proxy is required for CSP, HSTS at a terminator, COOP, CORP or similar.
- Operator headers cover every `biac serve` and `biac preview` response, including errors, `304`, health and prefixed paths; they are not applied by `biac dev`.
- biac remains the owner of its hardened defaults and framing allowlist; the operator adds policy but cannot weaken those.
- Two `Content-Security-Policy` headers appear when `BIAC_RESPONSE_HEADERS` sets one; browsers enforce the intersection, which is the intended safe behavior.
- The documented CSP is tied to the shell's inline script text and theme values; changing those requires updating the guide and the browser test will fail until the hashes are refreshed.
- The documented `connect-src` is `'self'` because the bundled DuckDB extensions load from the site's own origin (ADR-0049); a project reading remote sources adds those origins as well.
- Changing a policy reaches pages on the next load; a worker script cached under the previous policy keeps it until its hashed asset changes or the browser cache is cleared.
