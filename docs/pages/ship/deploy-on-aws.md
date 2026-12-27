---
title: Deploy on AWS
icon: cloud
table_of_contents: true
sidebar_position: 720
keywords: [deploy, aws, ecs, fargate, alb, docker, container, sso, oidc]
---

# Deploy on AWS

This page runs a biac project as a container on Amazon ECS with Fargate, behind an Application Load Balancer (ALB). The image serves the project's static build with [`biac serve`](/ship/build-preview-serve). It runs as uid 10001, needs no writable path and no Linux capabilities, and listens on the port `PORT` names.

Pick one of two topologies. In the first, `biac serve` checks a shared username and password itself. In the second, the ALB signs viewers in against your identity provider, and `biac serve` runs with its own check turned off.

## Build and run the image

The `Dockerfile` at the root of the biac clone, not in the installed package, bakes one project into the image. Its build stage runs `biac build` and every data loader, so the image holds only the result. Name the project's directory as the `project` build context, here a `../my-site` next to the clone, such as the project [Getting started](/getting-started) creates. Leave the flag out to bake the clone's own project, the `pages/` and `biac.config.ts` beside the `Dockerfile`. The flag needs BuildKit, Docker's default builder. Build the image, then run it locally with the same restrictions the task definition below applies:

```sh
docker build --build-context project=../my-site -t biac-serve .
docker run --rm --read-only --cap-drop ALL --security-opt no-new-privileges:true -p 8080:8080 -e PORT=8080 -e BIAC_BASIC_USER=viewer -e BIAC_BASIC_PASSWORD=s3cret biac-serve
```

It prints `auth: basic (user viewer)`. `http://localhost:8080/` answers `401` without credentials, `http://localhost:8080/health` answers `200`, and the pages render once you sign in.

## Environment

The container binds every interface, so `biac serve` refuses to start unless you either set credentials or turn auth off. With neither, it exits `1` with a message that names all three auth variables.

| Variable                | Effect                                                                                                                                                                                                                                    |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PORT`                  | The port to listen on. Defaults to `3000`, the port the image exposes                                                                                                                                                                     |
| `BIAC_BASIC_USER`       | Basic-auth username. Every path except the health check, data files included, asks for it                                                                                                                                                 |
| `BIAC_BASIC_PASSWORD`   | Basic-auth password. Setting only one of the two counts as setting neither                                                                                                                                                                |
| `BIAC_AUTH_DISABLED`    | `true` or `1` turns auth off and wins over credentials. Any other value, `TRUE` and `yes` included, leaves auth on. Use it only behind a proxy that signs viewers in                                                                      |
| `BIAC_RESPONSE_HEADERS` | Extra response headers, one `Name: value` per line. Added to every response, including errors, the health check and cached responses; biac's own headers win where both name one. See [Content-Security-Policy](#content-security-policy) |

Basic auth sends the password with every request, so serve it only over HTTPS. `biac serve` speaks plain HTTP and expects the load balancer to terminate TLS.

`biac serve` compresses text, script, JSON and WebAssembly responses with brotli or gzip when the viewer's browser accepts it, and leaves byte-range and `HEAD` requests uncompressed. The health check answers `GET` and `HEAD` at `/health` with `200`, `text/plain` body `ok` and `Cache-Control: no-store`, without credentials, whether auth is on or off. When `biac.config.ts` sets a `base`, the path is `<base>health` (for example `/sales/health`), like every other served path.

## Basic auth behind an ALB

Viewers share one username and password, which `biac serve` checks on every request.

1. Put the task in private subnets with a security group that admits the container port only from the ALB's security group.
2. Give the ALB an HTTPS listener with an ACM certificate, and make its default action `forward` to the target group.
3. Give it an HTTP listener whose only action is a `redirect` to HTTPS (`301`).
4. Create the target group with target type `ip` (Fargate tasks use `awsvpc`), protocol HTTP, and the container port.
5. Keep the credentials in Secrets Manager and pass them through the task definition's `secrets`, not as plain `environment` values. The task execution role needs permission to read the secret, and picking one JSON key out of it needs Fargate platform version `1.4.0` or later. A task reads the secret only when it starts, so a rotated password takes effect at the next deployment.
6. Set the health check to path `/health` and matcher `200` (the default). The health check answers without credentials, so it works the same whether basic auth is on or off.

There is no logout. To revoke access, rotate the password and redeploy.

## Single sign-on at the ALB

The ALB signs viewers in against an OpenID Connect provider such as Entra ID, Okta or Keycloak, so `biac serve` checks nothing itself.

1. On the HTTPS listener, make the rule's actions `authenticate-oidc` followed by `forward`. The ALB supports `authenticate-oidc` only on HTTPS listeners.
2. Set `BIAC_AUTH_DISABLED=true` in the task definition. The server logs a warning at boot, because any request that reaches it is served.
3. Put the task in private subnets, and give it a security group whose only ingress rule admits the container port from the ALB's security group. That rule is what keeps viewers from going around the sign-in.
4. Set the health check to path `/health` and matcher `200`. The health check answers without credentials, so the ALB's probe skips the sign-in and the same check works with auth off.

The ALB forwards the viewer's identity in `x-amzn-oidc-*` headers. biac reads none of them. If you build on them elsewhere, trust only `x-amzn-oidc-data`, which the ALB signs, and verify its signature.

## Content-Security-Policy

Set `BIAC_RESPONSE_HEADERS` to the line below to send a Content-Security-Policy with `biac serve`. It is measured against a build of the example project: the shell loads, charts draw and DuckDB-WASM queries run with 0 console errors.

```http
Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'sha256-Nx2FgQ3aiv9lztg8CawOQbM2Yeo0IUb4XrqVdtSpW5w=' 'sha256-7w+8AOk1xKiIINJkX0zS+Lq0HmYCODAr4EkLRRxvpLQ=' 'sha256-tTAsNz00rIDMbT2RVxic3aurbQDyUjWrLF7tphGCzBc=' 'sha256-oCk6o959dOvZr1LOSY0ZQ3u0pKcXZZPdFmD/grJ4mmY='; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'
```

Pass that line as `BIAC_RESPONSE_HEADERS` in the task definition's `environment` or in `docker run -e "BIAC_RESPONSE_HEADERS=…"`. A malformed value stops the server before it listens and names the line and the expected `Name: value` shape.

- The policy has no `frame-ancestors`. `biac serve` sends the project's framing policy from `embed.origins` as its own `Content-Security-Policy` header; browsers enforce both headers, so the operator policy cannot widen `embed.origins`. `curl -I` shows both.
- The four `sha256-…` hashes cover the shell's two inline scripts: the fixed theme bootstrap and the project's `theme` value (`light`, `dark` or `system`). Change the shell's inline script text or add a theme, and those hashes must be regenerated from `build/index.html`; the browser test pins this policy.
- `'unsafe-inline'` in `style-src` is required because charts and React set style attributes. `'wasm-unsafe-eval'` lets DuckDB-WASM compile WebAssembly, and `worker-src 'self' blob:` lets its worker start, including one started from a blob URL by an exported widget.
- `connect-src` is `'self'` when the project installs `@biac/duckdb-extensions`: the extensions load from the site's own origin and no request goes to the DuckDB extension host. Without that package the browser fetches them from `https://extensions.duckdb.org`, so the policy needs `connect-src 'self' https://extensions.duckdb.org`; see [Behind a proxy that blocks extensions.duckdb.org](#behind-a-proxy-that-blocks-extensionsduckdborg). A project with remote `sources` or a remote `warehouse` URL must also list those origins in `connect-src`.
- Changing the policy reaches pages on their next load. A worker script cached under the previous policy keeps its old policy until its hashed asset changes or the browser cache is cleared.

## Behind a proxy that blocks extensions.duckdb.org

A project that installs `@biac/duckdb-extensions` needs nothing from the extension host: `biac build` verifies the pinned binaries against their checksums and copies them under `_duckdb/<revision>/`, and the browser reads them from the site's own origin.

```sh
pnpm add -D @biac/duckdb-extensions
```

Install it, then rebuild. Without it, duckdb-wasm fetches parquet, httpfs and json from `https://extensions.duckdb.org` on first use; on a network that blocks that host, a page reading parquet or JSON fails with a DuckDB extension error, and the policy above has to allow `connect-src 'self' https://extensions.duckdb.org` instead of `'self'` alone.

## Task definition

These container-definition fields hold the image to the restrictions that `docker run` applied above:

```json
{
  "name": "biac",
  "image": "123456789012.dkr.ecr.us-east-1.amazonaws.com/biac-serve:latest",
  "user": "10001",
  "readonlyRootFilesystem": true,
  "linuxParameters": { "capabilities": { "drop": ["ALL"] } },
  "portMappings": [{ "containerPort": 3000, "protocol": "tcp" }],
  "secrets": [
    {
      "name": "BIAC_BASIC_USER",
      "valueFrom": "arn:aws:secretsmanager:us-east-1:123456789012:secret:biac-basic-AbCdEf:user::"
    },
    {
      "name": "BIAC_BASIC_PASSWORD",
      "valueFrom": "arn:aws:secretsmanager:us-east-1:123456789012:secret:biac-basic-AbCdEf:password::"
    }
  ],
  "stopTimeout": 10
}
```

Each field is the task-definition form of a `docker run` flag:

| Field                               | `docker run` flag |
| ----------------------------------- | ----------------- |
| `user: "10001"`                     | `--user 10001`    |
| `readonlyRootFilesystem: true`      | `--read-only`     |
| `linuxParameters.capabilities.drop` | `--cap-drop ALL`  |
| `stopTimeout`                       | `--stop-timeout`  |

- `user`: the image already runs as uid 10001. Setting it again keeps a task from ever running as root.
- `readonlyRootFilesystem`: the server writes nothing, so it needs no volume and no `tmpfs`.
- `capabilities.drop`: binding a port of 1024 or above needs no capability. Fargate supports `drop` on every platform version.
- `stopTimeout`: `node` is PID 1 and stops on SIGTERM within a second. Fargate's default is 30 s and its maximum 120 s.

Fargate has no field for `--security-opt no-new-privileges`. ECS's `dockerSecurityOptions` is not valid for Fargate tasks, so that restriction holds only for `docker run` and for ECS on EC2.

When a task stops, its container exits with code `143`, 128 plus the SIGTERM signal number. That code is a clean shutdown, not a crash. A `137` would mean the task ignored SIGTERM and was killed at the `stopTimeout`.

For the second topology, replace the two `secrets` with `"environment": [{ "name": "BIAC_AUTH_DISABLED", "value": "true" }]`.
