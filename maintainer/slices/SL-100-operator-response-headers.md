# SL-100 — Operator response headers and a measured CSP in `biac serve`

Milestone: Hardening for locked-down deployments · State: in-progress · Depends on: SL-057, SL-058, SL-098 | — · Closes: —

## Outcome

`biac serve` sends response headers named in `BIAC_RESPONSE_HEADERS` on every response, so a deployer can apply a Content-Security-Policy without a fronting proxy, and the deploy guide carries a CSP measured to let the shell, ECharts and duckdb-wasm run with 0 console errors.

## Demo

1. Cold start: `bin/biac build`, then set `BIAC_BASIC_USER=viewer`, `BIAC_BASIC_PASSWORD=s3cret`, and `BIAC_RESPONSE_HEADERS` to the one-line policy in `docs/pages/ship/deploy-on-aws.md`; run `bin/biac serve --port 8933`.
2. `curl -I -u viewer:s3cret http://127.0.0.1:8933/weekly-review/` shows the policy as `Content-Security-Policy` beside the existing `frame-ancestors` policy, plus `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer`.
3. `curl -I http://127.0.0.1:8933/weekly-review/` (`401`) and `curl -I http://127.0.0.1:8933/health` (`200`) both carry the same configured header; a `404` and a `304` carry it too.
4. Open `http://127.0.0.1:8933/weekly-review/` with credentials in a browser: the charts and tables render, a Regional split bar click re-queries the table, and the browser console has 0 errors.
5. Set `BIAC_RESPONSE_HEADERS` to a malformed line (`Not a header`): `bin/biac serve` exits `1` before listening and names the variable, line and expected `Name: value` shape.
6. With a project config setting `base: "/sales/"`, `BIAC_RESPONSE_HEADERS` applies beneath `/sales/` to pages, `/sales/health` and misses alike.

## Who else implements this

| Repo      | Has it  | Entry points                                                                                                                                    | Approach in one line                                                                                                                     |
| --------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| evidence  | PARTIAL | `research_repos/evidence/cli/cli/basic-auth.ts`, `research_repos/evidence/cli/cli/server.ts`, `research_repos/evidence/cli/src/hooks.server.ts` | `SERVE_HARDENED_HEADERS` is a fixed three-header object applied to static and SSR responses; no environment-supplied headers and no CSP. |
| framework | ABSENT  | `research_repos/framework/docs/deploying.md`                                                                                                    | Static output deployed to any host; no server and no response-header mechanism.                                                          |
| mosaic    | ABSENT  | none under `research_repos/mosaic`                                                                                                              | `duckdb-server` query server has no response-header configuration.                                                                       |
| streamlit | PARTIAL | `research_repos/streamlit/lib/streamlit/web/server/starlette/starlette_routes.py`                                                               | Sets `X-Content-Type-Options: nosniff` only on its media/static route; no configurable headers and no CSP.                               |

**Count:** 0 of 4 implement operator-named response headers or a CSP policy; evidence and streamlit are PARTIAL only for fixed hardened headers. Building it is justified because `biac serve` is our own production server (SL-058) and a locked-down deployment's security review asks for CSP and extra headers without assuming a fronting proxy; the mechanism stays environment-driven per ADR-0030.

## Implementation inventory

### evidence

| Concern              | Files                                                                                                                                      |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Header definition    | `research_repos/evidence/cli/cli/basic-auth.ts` (`SERVE_HARDENED_HEADERS`: `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`) |
| Static response path | `research_repos/evidence/cli/cli/server.ts` (`fetch`: auth, static branch, header loop)                                                    |
| SSR response path    | `research_repos/evidence/cli/src/hooks.server.ts` (`handle`: static branch and resolved response)                                          |
| Self-host contract   | `research_repos/evidence/docs/self-host/index.mdx`                                                                                         |
| Tests                | `research_repos/evidence/cli/cli/auth.test.ts`, `research_repos/evidence/cli/cli/server.shared.test.ts`                                    |

### streamlit

| Concern            | Files                                                                                                            |
| ------------------ | ---------------------------------------------------------------------------------------------------------------- |
| Header application | `research_repos/streamlit/lib/streamlit/web/server/starlette/starlette_routes.py` (`nosniff` on the media route) |
| Middleware stack   | `research_repos/streamlit/lib/streamlit/web/server/starlette/starlette_app.py`                                   |
| Tests              | `research_repos/streamlit/lib/tests/streamlit/web/server/starlette/starlette_routes_test.py`                     |

Neither repo has a mechanism to configure response headers from the environment, and neither sends a Content-Security-Policy. evidence's hardcoded headers are applied on its static branch too, matching our "every response" requirement.

## Trade-offs and what we adopt

| Axis                    | Options seen (repo → approach)                                                                                                | Trade-off                                                                                                                          | Our choice, and why                                                                                                                                                                                      |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Where headers come from | evidence/streamlit → hardcoded constants; a proxy/CDN adds the rest                                                           | Hardcoded cannot satisfy a deployer's CSP; proxy-only leaves `biac serve` incomplete without one                                   | `BIAC_RESPONSE_HEADERS`: one environment variable, no project file edit, per ADR-0030's env-only server config                                                                                           |
| Variable syntax         | one variable containing newline-separated `Name: value` lines vs one variable per header vs JSON object                       | JSON quoting and shell-escaping are error-prone; one variable per header needs an invented name-to-header map                      | Newline-separated `Name: value` lines; a single CSP is one line, blank lines ignored, malformed input fails boot with line and expected shape                                                            |
| Response coverage       | evidence → static branch and SSR separately; elsewhere per-route only                                                         | A header missed on `401`/`404`/`304`/health is not a policy                                                                        | Middleware first in the chain so every response carries it; biac's own per-response headers still win where both name one                                                                                |
| CSP and framing         | evidence → `X-Frame-Options` only; our server already sends `Content-Security-Policy: frame-ancestors …` from `embed.origins` | Replacing one CSP lets an env header widen framing; merging text can produce duplicate-directive ambiguity                         | Keep biac's frame policy as its own `Content-Security-Policy` header appended beside the operator's policy; browsers enforce both                                                                        |
| CSP strictness          | `'unsafe-inline'` everywhere vs hashes for the shell's inline scripts and `'unsafe-inline'` for styles                        | Heuristic scanners dislike `unsafe-inline`; ECharts and React set inline style attributes and the build emits inline theme scripts | Hash the fixed inline scripts (including each theme value's injected line); allow `'unsafe-inline'` only for styles; allow `'wasm-unsafe-eval'` for duckdb-wasm; measure exact directives in the browser |

## Gap analysis — what we already have vs the references

| Concern                        | Ours today (file)                                                                                                                                            | Best reference (file)                                                                           | Gap                                                                                                      |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Environment-named headers      | absent; `src/cli/commands/serve.ts` only reads the three auth variables, and `src/cli/serve-headers.ts` hardcodes `SERVE_HEADERS`                            | evidence fixed headers in `research_repos/evidence/cli/cli/basic-auth.ts`; no env header exists | Absent: no way to add `Content-Security-Policy` or any other deployer header                             |
| Header coverage                | `src/cli/serve-headers.ts` runs first and covers every response, including `401`, `304`, health and misses                                                   | evidence applies fixed headers on static and SSR paths separately                               | Present and complete for built-in headers; env headers must share the same mounting point                |
| CSP header coexistence         | `src/engine/frame-ancestors.ts` uses `setHeader("Content-Security-Policy", …)`, replacing any existing policy                                                | evidence sends only `X-Frame-Options`; no CSP-coexistence precedent                             | Absent: a configured CSP would be overwritten by the framing middleware                                  |
| Measured CSP for the shell/app | absent; no CSP directive or hash is documented or tested                                                                                                     | none of the 4 references ship one                                                               | Absent: must measure a policy against ECharts, duckdb-wasm, inline theme scripts, fonts and data fetches |
| Deploy guide header contract   | `docs/pages/ship/build-preview-serve.md` documents the three auth variables only; `docs/pages/ship/deploy-on-aws.md` documents image env vars but no headers | evidence self-host docs describe proxy auth, not CSP                                            | Absent: no documented variable, syntax, precedence rule or copyable policy                               |

The existing `GAP-059` claim (`closed` in `maintainer/research/self-hosting.md`) survives: the fixed `nosniff`/`no-referrer` headers and framing policy stay in place; this slice adds operator headers beside them.

## Deviations

- `biac preview` and `biac dev` do not read `BIAC_RESPONSE_HEADERS`; only the production `biac serve` does.
- biac does not generate nonces or rewrite built HTML; the documented CSP hashes the fixed inline scripts instead.
- The documented CSP omits `frame-ancestors` because `biac serve` already sends the project's framing policy as its own CSP header; sending `frame-ancestors` in the operator policy would intersect with `embed.origins` and break allowed embeds.
- The policy is documented for the shipped example's same-origin data; remote sources need their origins added to `connect-src` and the guide says so.
- biac does not add HSTS, COOP or CORP defaults; a deployer can pass them through `BIAC_RESPONSE_HEADERS`, and HSTS still belongs to the TLS terminator (ADR-0030).

## Open decisions

Settled in the PRD and ADR-0048: the variable name and `Name: value` line syntax, boot validation, coverage of every response, precedence of biac's own headers, CSP as an appended second policy, and hash-based `script-src` with `style-src 'unsafe-inline'`. To measure in T3: the exact hash list and whether duckdb-wasm's bundled `new Function` needs `'unsafe-eval'` or is inert; the measured policy goes in the deploy guide and is pinned by the browser test.

## Surface

| Layer  | Files                                                                                                                                                                            |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| engine | `src/engine/frame-ancestors.ts`, `src/engine/frame-ancestors.unit.test.ts`                                                                                                       |
| cli    | `src/cli/serve-headers.ts`, `src/cli/commands/serve.ts`, `src/cli/serve-headers.unit.test.ts`, `src/cli/commands/serve.unit.test.ts`                                             |
| client | —                                                                                                                                                                                |
| docs   | `docs/pages/ship/build-preview-serve.md`, `docs/pages/ship/deploy-on-aws.md`, `docs/pages/ship/embeds.md`, `maintainer/adr/0048-operator-response-headers-and-a-measured-csp.md` |
| tests  | `test/e2e/serve.e2e.test.ts`, `test/e2e-browser/serve.spec.ts`, `test/integration/docs-ship.integration.test.ts`                                                                 |

## Tasks

- [ ] T1 — Write this PRD and ADR-0048 recording `BIAC_RESPONSE_HEADERS`, its precedence, the two-CSP coexistence rule and the measured-policy approach.
- [ ] T2 — Add the fail-closed `BIAC_RESPONSE_HEADERS` parser and apply its headers in `serveHeadersMiddleware`; wire it into `serve` before listening; make `frameAncestorsMiddleware` append its policy when a CSP already exists. Unit and e2e tests cover validation, every response status, `base`, both CSP policies and boot refusal.
- [ ] T3 — Measure a CSP in the real browser against shell, ECharts and duckdb-wasm, including inline-script hashes and whether `'unsafe-eval'` is needed; document the policy and variable in the ship guide; add browser and docs integration tests that read the documented policy and assert 0 console errors.
- [ ] T4 — Run the demo, `playwright-cli` pass, doc-drift check and full `pnpm gate`; commit with results, mark SL-100 shipped, move `**open ← next**` to SL-101, and delete this PRD.

## Out of scope

- `biac dev` / `biac preview` header injection or CSP.
- Nonce generation, HTML rewriting, or a CSP builder.
- Per-path header rules, header removal, or overriding biac's own security headers.
- HSTS, COOP, CORP or other OWASP defaults (deployers can pass them through `BIAC_RESPONSE_HEADERS`).
- A CSP for an exported widget mounted on a third-party page (that page's CSP controls its own document).
