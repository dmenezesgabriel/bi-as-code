import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { After, BeforeAll } from "@cucumber/cucumber";
// .ts specifiers, not .js — Node's type stripping resolves the real files.
import {
  buildCli,
  startDevServer,
  type DevServer,
} from "../../../lib/dev-server.ts";
import { copyShippedProject } from "../../../lib/shipped-project.ts";

/**
 * The one project and dev server a feature file runs against. Cucumber
 * loads every step definition into one world, so the state lives here
 * rather than once per file: each `Given` replaces the project, each
 * `When` starts a fresh server, and the run's `After` stops and deletes
 * whatever the last scenario left.
 */
let projectRoot: string | undefined;
let server: DevServer | undefined;

BeforeAll(() => {
  buildCli();
});

After(async () => {
  server?.kill();
  if (projectRoot) rmSync(projectRoot, { recursive: true, force: true });
  server = undefined;
  projectRoot = undefined;
});

/** A copy of the shipped example project under a fresh temp dir. */
export function startShippedWorld(tempPrefix: string): void {
  projectRoot = mkdtempSync(join(tmpdir(), tempPrefix));
  copyShippedProject(projectRoot);
}

/** The world's project root; the project must exist by now. */
export function worldProjectRoot(): string {
  assert.ok(projectRoot, "project must exist before starting the server");
  return projectRoot;
}

/** Starts `biac dev` over the world's project. */
export async function startWorldServer(): Promise<void> {
  server = await startDevServer(worldProjectRoot());
}

/** The running dev server; a step that reads it must run after `When`. */
export function worldServer(): DevServer {
  assert.ok(server, "server must be running");
  return server;
}
