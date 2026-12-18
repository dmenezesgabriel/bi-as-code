# ADR-0046 — `biac serve` answers an unauthenticated health check at `<base>health`

Status: accepted
Date: 2026-12-18
Amends: [ADR-0030](0030-biac-serve-is-env-basic-auth-that-fails-closed-beyond-localhost.md), [ADR-0032](0032-biac-serve-ships-as-one-baked-image-on-a-read-only-root.md)

## Context

ADR-0030 made every path on `biac serve` require basic auth when credentials are set, and ADR-0032 turned that into an ALB target-group workaround: the health check uses path `/` with matcher `401` under basic auth and path `/` with matcher `200` when auth is off. That ties the health check to the auth topology, so one deployment cannot share a target-group health-check definition between the two, and under basic auth a healthy target is reported healthy by a `401` — a status every misconfigured or unhealthy instance also produces.

A load-balancer health check needs a route that answers the same success status whether or not `biac serve` authenticates viewers. The route is operational: it reveals nothing about the project's pages or data, and its whole purpose is to be reachable without credentials from the load balancer.

## Decision drivers

- One target-group definition works for both topologies: path `/health` with the default matcher `200` (ADR-0032 records that an ALB target group's default `HealthCheckPath` is `/` and default matcher is `200`).
- The exception must be as narrow as possible: one pathname, `GET`/`HEAD` only, no data, no build file, no cookie, no CORS widening.
- Health belongs to the site's address space: with `base: "/sales/"`, the site's health path is `/sales/health`, matching how every other served path carries `base` (`src/cli/serve-headers.ts`, `src/cli/serve-routes.ts`).
- Hardened headers apply to every response (ADR-0030), health included; the headers middleware therefore mounts ahead of the health check.
- The response states liveness only: `biac serve` serves a finished static build with nothing to warm, so `200` once listening is truthful.

## Options considered

| Option                                   | Pro                                                       | Con                                                                                                    |
| ---------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| No route; matcher `401` as today         | Every path authenticated                                  | The health check changes with the auth topology, and a `401` for the wrong reason still counts healthy |
| Unauthenticated `GET /health` at root    | Matches the common convention and the backlog's `/health` | Under a `base` prefix, a route lives outside the site's prefix and ignores `biac.config.ts`            |
| Unauthenticated `<base>health`, GET/HEAD | One path convention with `assets/` and routes; narrow     | With a prefix the load balancer's path must include `base` (documented)                                |
| Answer any HTTP method at `<base>health` | Simple                                                    | Widens the unauthenticated surface for no load-balancer benefit                                        |

## Decision

`biac serve` mounts `healthCheckMiddleware(base)` after `serveHeadersMiddleware(base)` and before `basicAuthMiddleware` (`src/cli/commands/serve.ts`, `src/cli/health-check.ts`). A `GET` or `HEAD` whose pathname is exactly `<base>health` (query ignored) is answered by the health middleware with `200`, `Content-Type: text/plain; charset=utf-8`, `Cache-Control: no-store`, and the body `ok` (no body for `HEAD`, set by the HTTP server). Every other pathname and method falls through to auth unchanged.

`docs/pages/ship/deploy-on-aws.md` uses path `/health` with matcher `200` in both topologies, and `docs/pages/ship/build-preview-serve.md` documents the route and its base prefix.

## Consequences

- One ALB target-group health-check definition serves the basic-auth and the auth-disabled (SSO) topologies.
- The health route is an explicit, minimal exception to ADR-0030's "every request needs credentials": it is unauthenticated by design and must stay limited to its pathname and `GET`/`HEAD`.
- Under a `base` prefix the deployer sets the health check path to `<base>health`; the default `base: "/"` gives `/health`.
- `OPTIONS` and other methods at the health path still require credentials; no CORS grant is added by the health route.
- Readiness stays process liveness: there is no separate warming state for a static build.
