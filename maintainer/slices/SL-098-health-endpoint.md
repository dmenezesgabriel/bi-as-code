# SL-098 — One unauthenticated health check serves both deploy topologies

Milestone: Hardening for locked-down deployments · State: in-progress · Depends on: SL-058, SL-095 | — · Closes: —

## Outcome

`biac serve` answers `GET` and `HEAD /health` with `200` and no credentials, so an ALB target group uses path `/health` with matcher `200` whether basic auth is on or off.

## Demo

1. `bin/biac build` over `pages/`, then `BIAC_BASIC_USER=viewer BIAC_BASIC_PASSWORD=s3cret bin/biac serve`.
2. `curl -i http://127.0.0.1:3000/health` — `200`, `text/plain`, body `ok`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`.
3. `curl -i http://127.0.0.1:3000/` — `401` with `WWW-Authenticate: Basic realm="biac", charset="UTF-8"`.
4. Set `BIAC_AUTH_DISABLED=true` and repeat step 2 — the same `200`.
5. With a project whose `biac.config.ts` sets `base: "/sales/"`, `curl -i http://127.0.0.1:3000/sales/health` answers `200` and `curl -i http://127.0.0.1:3000/health` does not answer `200`.

## Who else implements this

| Repo      | Has it  | Entry points                                                                                    | Approach in one line                                                                                                           |
| --------- | ------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| evidence  | PARTIAL | `research_repos/evidence/cli/cli/server.shared.ts`, `research_repos/evidence/cli/cli/server.ts` | Its CLI probes its separately run Studio server at `GET /health`; the probe is not served by the static Evidence build itself. |
| mosaic    | ABSENT  | none under `research_repos/mosaic`                                                              | No `/health` route in the sources searched.                                                                                    |
| framework | ABSENT  | none under `research_repos/framework`                                                           | No `/health` route in the sources searched.                                                                                    |
| streamlit | PARTIAL | `research_repos/streamlit/lib/streamlit/web/server/starlette/starlette_routes.py`               | `create_health_routes` serves a base-prefixed `/health` returning plain-text `200` when ready; mounted before its auth checks. |

**Count:** 2 of 4 (both PARTIAL). The production server feature is ours alone (SL-058); streamlit's base-prefixed route is the closest precedent for URL shape.

## Implementation inventory

### streamlit

| Concern                      | Files                                                                                                                                                                               |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Route definition             | `research_repos/streamlit/lib/streamlit/web/server/starlette/starlette_routes.py` (`BASE_ROUTE_CORE`, `ROUTE_HEALTH`, `_with_base`, `create_health_routes`)                         |
| Mounting / middleware order  | `research_repos/streamlit/lib/streamlit/web/server/starlette/starlette_app.py`, `research_repos/streamlit/lib/streamlit/web/server/starlette/starlette_path_security_middleware.py` |
| Response headers and methods | `research_repos/streamlit/lib/streamlit/web/server/starlette/starlette_routes.py` (`_health_endpoint`, `_health_options`: GET/HEAD, `Cache-Control: no-cache`)                      |
| Tests                        | `research_repos/streamlit/lib/tests/streamlit/web/server/starlette/starlette_routes_test.py`                                                                                        |

Two decisions streamlit makes that we differ on: it answers `503` until its runtime is ready (we have no long-lived runtime state to gate on, only static files, so `200` once listening); and it answers `OPTIONS` with `204` (we answer only `GET`/`HEAD` and leave other methods to auth and the static contract).

### evidence

| Concern         | Files                                                                                                     |
| --------------- | --------------------------------------------------------------------------------------------------------- |
| Health probe    | `research_repos/evidence/cli/cli/server.shared.ts` (`checkStudioServer`)                                  |
| Studio endpoint | `research_repos/evidence/cli/cli/server.ts` (the CLI probes a separate server, not shipped static assets) |

## Trade-offs and what we adopt

| Axis          | Options seen (repo → approach)                                                           | Trade-off                                                                                 | Our choice, and why                                                                                                |
| ------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| URL with base | streamlit → `<base>health` (`_with_base(ROUTE_HEALTH, base_url)`)                        | Root `/health` ignores a configured `base`, which leaks a route outside the site's prefix | `<base>health`, so default `base: "/"` is `/health` and a prefixed deployment's health check is `/prefixed/health` |
| Readiness     | streamlit → `200` only when runtime is ready, else `503`; evidence CLI → any response OK | A static server has nothing to warm; answering `503` for a static build would be invented | `200` as soon as `serve` listens; the process exits on a boot failure instead                                      |
| Methods       | streamlit → GET, HEAD, OPTIONS; HTTP health checks use GET/HEAD                          | `OPTIONS` would be an unauthenticated preflight surface with no CORS purpose              | `GET` and `HEAD` only; every other method stays behind auth                                                        |
| Caching       | streamlit → `Cache-Control: no-cache`                                                    | A cached health response would hide a dead process behind a proxy cache                   | `Cache-Control: no-store`                                                                                          |

## Gap analysis — what we already have vs the references

| Concern                | Ours today (file)                                                                                                 | Best reference (file)                                      | Gap                                                                                   |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Health route           | absent; `src/cli/commands/serve.ts` mounts headers → auth → static plugins → routes                               | `streamlit/.../starlette_routes.py` `create_health_routes` | Absent: every path answers `401` without credentials when basic auth is enforced      |
| Route with `base`      | `src/cli/serve-headers.ts` matches `<base>assets/`; `src/cli/serve-routes.ts` uses the build root                 | `streamlit/.../starlette_routes.py` `_with_base`           | Absent for health; must use the normalised `base`                                     |
| Hardened headers on it | `src/cli/serve-headers.ts` runs first so every response gets `nosniff`/`no-referrer`                              | —                                                          | Present; the health middleware must mount after headers so its `200` carries them too |
| Deploy guide           | `docs/pages/ship/deploy-on-aws.md` hardcodes `/` + matcher `401` for basic auth and `200` for SSO                 | —                                                          | Partial: the matcher-401 workaround exists only because no health route exists        |
| ADR                    | `maintainer/adr/0030-...md` says every request authenticates; `maintainer/adr/0032-...md` says no health endpoint | —                                                          | Superseded: record the exception in a new ADR                                         |

## Deviations

- No readiness state: `biac serve` serves a finished static build, so the route returns `200` whenever the process is listening.
- No `OPTIONS` health response: not needed by load balancers, and it would widen the unauthenticated surface.
- The health endpoint answers at `<base>health`, like every other served path, rather than always at the root.

## Open decisions

Settled in the PRD: health lives at `<base>health` (default `/health`), `GET`/`HEAD` only, `200` with plain-text body `ok` and `Cache-Control: no-store`, mounted between headers and auth. ADR-0046 records the decision.

## Surface

| Layer  | Files                                                                                                                                                                                                |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| engine | —                                                                                                                                                                                                    |
| client | —                                                                                                                                                                                                    |
| cli    | `src/cli/health-check.ts`, `src/cli/commands/serve.ts`                                                                                                                                               |
| docs   | `docs/pages/ship/deploy-on-aws.md`, `docs/pages/ship/build-preview-serve.md`, `maintainer/adr/0046-*.md`                                                                                             |
| tests  | `src/cli/health-check.unit.test.ts`, `src/cli/commands/serve.unit.test.ts`, `test/e2e/serve.e2e.test.ts`, `test/integration/docs-ship.integration.test.ts`, `test/deploy/serve-image.deploy.test.ts` |

## Tasks

- [ ] T1 — Write the PRD and ADR-0046 recording the unauthenticated health route and its exception to ADR-0030/0032.
- [ ] T2 — Add `healthCheckMiddleware(base)` with unit tests (GET/HEAD `200`, headers, body, query ignored, near-miss paths and non-GET/HEAD fall through, base prefix) and mount it in `serve.ts` after headers and before auth.
- [ ] T3 — Prove the route on the real `biac serve` in `test/e2e/serve.e2e.test.ts` (auth on: `/health` `200` while `/` and a page stay `401`; auth disabled and loopback `200`; base-prefixed variant) and extend `test/deploy/serve-image.deploy.test.ts`.
- [ ] T4 — Update `docs/pages/ship/deploy-on-aws.md` (both topologies use `/health` + matcher `200`, drop the matcher-401 workaround) and `docs/pages/ship/build-preview-serve.md`; pin the documented health path in `test/integration/docs-ship.integration.test.ts`.
- [ ] T5 — Run the demo, `pnpm gate` and doc-drift check; commit the slice and mark SL-098 shipped with the next open slice marked.

## Out of scope

- Readiness checks beyond process liveness (no runtime to warm).
- Container `HEALTHCHECK` in `Dockerfile` (the orchestrator's ALB check owns it).
- Response-header injection (SL-100) and CSP for the shell (SL-100).
