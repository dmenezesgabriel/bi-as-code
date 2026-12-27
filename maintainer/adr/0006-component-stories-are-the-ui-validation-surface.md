# ADR-0006 — Component stories are the UI validation surface, served by one Storybook on a reserved port

Status: accepted
Date: 2026-10-05

## Context

UI components here are validated two ways: jsdom unit tests (behavior) and — until now — nothing that renders them in a real browser in isolation. The result: styling regressions, missing providers, and dead states are only caught when a full page happens to exercise the component, which is late and hard to attribute.

Storybook is already configured (`src/web/.storybook/`, `storybook dev` script) but had zero stories and zero addons. Components need providers (`DataRuntime`, `QueryRegistry`, TanStack Router) that a bare iframe does not supply, and this machine runs other projects' Storybook instances on the default port 6006 — a sweep that hit the wrong instance would pass against foreign stories.

## Decision drivers

- Every component needs a browser-true render check that fails fast and names the story.
- Stories must not require a live backend — `FakeDuckDb` covers the data port.
- The Storybook MCP endpoint (`@storybook/addon-mcp`) makes the catalog machine-readable, so an agent can plan and validate UI work without guessing story ids.
- Port collisions on a shared dev machine must be impossible.

## Options considered

| Option                                   | Pro                                                          | Con                                                                            |
| ---------------------------------------- | ------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| Stories + Playwright sweep over every id | Real browser, per-story error attribution, zero extra runner | One extra server in the browser test job                                       |
| `@storybook/addon-vitest` browser tests  | Stories double as a vitest project                           | Adds a second test runner tier the jsdom suite already covers; heavier tooling |
| Component pages inside the app itself    | No extra tooling                                             | Pollutes the product surface; no per-state catalog                             |

## Decision

Every UI component in `src/web/src/` gets a colocated `<name>.stories.tsx` beside its `<name>.tsx` and `<name>.unit.test.tsx`. Stories follow CSF3 with `Meta`/`StoryObj` from `@storybook/react-vite`, meaningful named states, and `storybook/test` play functions where behavior exists. Provider needs are met by shared decorators in `src/web/.storybook/decorators.tsx` (`withMemoryRouter`, `withDataRuntime`, `withQueryData`) — a story never talks to a real backend.

Storybook runs on **port 6175**, not the 6006 default (`pnpm storybook` bakes it in; `BIAC_STORYBOOK_PORT`/`BIAC_STORYBOOK_URL` override). `test/e2e-browser/storybook-stories.spec.ts` is the gate: it starts Storybook via playwright `webServer`, walks every story id from `/index.json`, waits for each render to reach a terminal phase on `window.__STORYBOOK_PREVIEW__.storyRenders`, and fails on any unexpected console error or pageerror. As of the 2026-12-27 amendment below, the gate serves a stamped static build (`pnpm storybook:build`, `BIAC_STORYBOOK_STATIC=1`) while `pnpm storybook` remains the dev server for `/mcp`.

`@storybook/addon-mcp` is registered in `main.ts` with `features.componentsManifest`, serving MCP at `/mcp` — `.devin/mcp_config.json` points the agent at it, and `prompt-execution.md` §5 makes `get-storybook-story-instructions` → `stories-changed` → `stories-preview` part of the UI-change workflow.

Every reference page of the docs project (`docs/pages/`) also ships as a Storybook MDX docs page (`@storybook/addon-docs`): a component's page is `<name>.mdx` beside its stories, attached with `<Meta of>`; a page that documents no single component is an unattached `<Meta title>` page in the feature folder it explains. Its sections follow the `docs/` page, each example is a `<Canvas of>` a story (a missing story is written, never inlined in the MDX), and the prose stays short — the `docs/` page is the reader's text, the MDX page is the catalog's, so the MCP's `docs-list`/`docs-show` return the same capability with its live states. A canvas whose story plays scroll or open a popup renders with `inline: false`, in its own iframe. The sweep spec also visits every docs entry and fails on a console error or a page whose content never renders.

## Consequences

- A new component is not done until its story renders clean in the sweep; the sweep fails the suite on a single console error, so error-state stories must keep their noise in `INTENTIONAL_ERROR_STATE_STORIES`.
- Decorator order matters — Storybook composes story decorators with the last entry outermost — so decorators that nest dependent providers (`withQueryData`) own the whole provider subtree rather than relying on array order.
- The `favicon.svg` `<link>` lives in `.storybook/preview-head.html` because browsers request `/favicon.ico` for every iframe otherwise and the sweep reads it as an error.
- No `@storybook/addon-vitest`: the jsdom web-unit project already covers behavior; a browser test tier would duplicate it.

## Amendment 2026-12-27 — the gate sweeps a stamped static build, not the dev server

### Context

The gate sweep used to start `pnpm storybook` (Vite dev server) through Playwright's `webServer`. On every cold CI start the dep optimizer discovered `lucide-react/icons/*` and `@testing-library/react` while stories loaded, re-optimized mid-sweep, and answered in-flight requests with `504 (Outdated Optimize Dep)`: all 58 inspected storybook jobs over 2026-12-19..27 contain the 504 and `flaky` retries (sampled logs retried shards 1/10 and 2/10) and passed only on retry; the 36 jobs of 2026-12-20..27 took mean 549 s wall each (~22 CPU-hours/week on 4 vCPU). The spec itself never needs HMR — it fetches `/index.json` and visits `/iframe.html` while waiting for `window.__STORYBOOK_PREVIEW__.storyRenders` — and the static directories it reads are copied by `storybook build`.

### Decision

The storybook gate (`pnpm gate` browser tier and the CI `storybook` job) runs `pnpm storybook:build` once, then Playwright's `webServer` starts `scripts/serve-storybook-static.mjs` on port 6175 (`BIAC_STORYBOOK_STATIC=1`). `pnpm storybook` stays the dev server on port 6175 for `/mcp` and local story/iteration; a local `pnpm test:e2e-browser` without the flag keeps the dev server and its reuse-existing-server behaviour. A static run never reuses an existing server, so a developer's dev server on 6175 cannot mask a stale bundle.

`dist/storybook/storybook-build-stamp.json` records the SHA-256 of every input that shapes the bundle (`src/web/.storybook`, non-test `src/web/src`, `src/web/public`, `src/contract`, `docs/data`, `package.json`, `pnpm-lock.yaml`, the tsconfigs, and the build wrapper). `scripts/storybook-build.mjs` deletes `dist/storybook` before building and stamps only after a successful build; `scripts/serve-storybook-static.mjs` recomputes the hash before listening and exits 1 naming `pnpm storybook:build` when the stamp is missing, malformed or stale. `src/web/.storybook/storybook-static.unit.test.ts` covers deterministic hashing, test-file exclusion, stale/missing/malformed stamp rejection and the build hint.

`src/web/.storybook/main.ts` sets `features.developmentModeForBuild: true`, so the built preview keeps `process.env.NODE_ENV === "development"`: React's `console.error` warnings for missing `key`, DOM nesting and `act` still fire and still fail the sweep (production React strips them). Measured on an injected `key`-warning story: the development-mode build reports the warning to the sweep while a production build of the same story reports none (single cold build 31.1 s vs 31.9 s, disk 91.58 MB vs 91.30 MB — development mode costs no measurable build time).

The static build must also match the dev server beyond `NODE_ENV`, because the sweep historically ran against it: `?edit` and the query console fold on `import.meta.hot`, so a production static build dropped `pages-editablepage--editing` until the build defined a no-op hot channel plus `import.meta.env.DEV=true`/`PROD=false`/`MODE="development"` (build-only; the dev server keeps Vite's real HMR for `/mcp`); and Storybook's Vite builder loads `src/web/vite.config.ts`, whose Tailwind plugin runs Lightning CSS's optimiser in a production build and rewrites `--chart-label-inside: #ffffff` to `#fff`, failing `widgets-charts-barchart--stacked-labeled` until the static build replaces that plugin with `tailwindcss({ optimize: false })` and sets `build.cssMinify: false`. `src/web/.storybook/storybook-build-config.unit.test.ts` pins these build-only settings.

### Measured evidence (codespace 4 cores, 10 cold interleaved runs each, CI unset, retries 0)

Each dev run deleted `node_modules/.cache/storybook-vite` first (cold server); each static run rebuilt `dist/storybook` first. Rounds interleaved the three variants, alternating order. One run = one `storybook-stories.spec.ts` invocation (15 tests: 10 story shards + 5 docs shards); CPU is user+sys across the whole process tree; build numbers are the cold `pnpm storybook:build` inside each static run.

| Variant                                        | Pass  | Wall/run mean (range)                                                     | CPU/run mean (range)                                                    | Build wall/CPU  | Disk    | 504 runs |
| ---------------------------------------------- | ----- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------- | --------------- | ------- | -------- |
| A — dev server, `origin/master`                | 0/10  | 437.2 s (417.3–452.3)                                                     | 295.4 s (290.5–305.2)                                                   | 0               | 0       | 10/10    |
| B — dev server + paused prebundle-list variant | 10/10 | 371.1 s (360.5–378.3)                                                     | 292.2 s (285.7–298.2)                                                   | 0               | 0       | 0/10     |
| C — static build (this decision)               | 10/10 | **222.6 s** total: sweep 192.9 s (187.8–197.4) + build 29.7 s (28.8–30.9) | **138.3 s** total: sweep 94.0 s (89.9–100.4) + build 44.4 s (43.6–45.5) | 29.7 s / 44.4 s | 91.6 MB | 0/10     |

Static is 1.67× faster in wall and 2.11× cheaper in CPU than the prebundle-list dev server (build included), 1.96×/2.14× against base, and 10/10 clean versus base's 0/10 (every base run lost two shards to `504 (Outdated Optimize Dep)` and two 30 s terminal-phase timeouts). The paused prebundle list fixes the 504 (10/10) but not the cost: each dev run still spends 292 CPU-s starting and compiling Storybook.

Stale guard: with a corrupted stamp `scripts/serve-storybook-static.mjs` exits 1 naming both hashes and `pnpm storybook:build`; with the stamp removed it exits 1 naming the missing file and the rebuild command; hashing 622 inputs takes 26.7 ms.

### Consequences

- A static sweep needs a fresh `pnpm storybook:build`; a stale or missing bundle fails loudly at server start instead of sweeping old stories.
- The dev server is not removed: `/mcp`, `stories-preview`, and local sweep-with-hot-reload still use `pnpm storybook` on 6175.
- React dev-mode warnings remain covered in the gate via the development-mode static build; no separate scheduled dev-server sweep is needed.
- CI's `storybook` job and the local gate add the build step to their wall time; the measured combined build+sweep time (222.6 s) and CPU (138.3 s) are below the dev-server sweep they replace (371.1 s / 292.2 s with the paused prebundle list, 437.2 s / 295.4 s on master), and the sweep no longer depends on a cold Vite dep optimizer.
