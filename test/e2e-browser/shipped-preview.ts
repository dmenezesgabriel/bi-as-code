import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  buildProject,
  startBiacServer,
  type DevServer,
} from "../lib/dev-server.js";
import { copyShippedProject } from "../lib/shipped-project.js";

export interface ShippedPreview {
  /** The temp copy of the shipped example project. */
  readonly projectDir: string;
  /** `biac preview` over that copy's `build/`. */
  readonly preview: DevServer;
}

/**
 * A temp copy of the shipped example project, built once and served by
 * `biac preview`. A worker shares it across tests that only read the build;
 * `stopShippedPreview` stops the server and removes the copy.
 *
 * @example
 * let shipped: ShippedPreview;
 * test.beforeAll(async () => {
 *   shipped = await startShippedPreview("biac-static-");
 * });
 * test.afterAll(async () => {
 *   await stopShippedPreview(shipped);
 * });
 */
export async function startShippedPreview(
  tempPrefix: string,
): Promise<ShippedPreview> {
  const projectDir = mkdtempSync(join(tmpdir(), tempPrefix));
  copyShippedProject(projectDir);
  buildProject(projectDir);
  return { projectDir, preview: await startBiacServer("preview", projectDir) };
}

/** Stops the preview server and deletes its temp project copy. */
export async function stopShippedPreview(
  shipped: ShippedPreview,
): Promise<void> {
  await shipped.preview.stop();
  rmSync(shipped.projectDir, { recursive: true, force: true });
}
