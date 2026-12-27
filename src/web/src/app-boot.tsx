import { StrictMode, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";
import type { BiacConfig } from "@contract/config";
import { DuckDbProvider } from "./features/data/runtime";

type AppRouter = ComponentProps<typeof RouterProvider>["router"];

/**
 * Mounts the SPA into `#root` with the same provider tree for the dev entry
 * and the prebuilt shell entry.
 *
 * @example
 * bootApp(config.sources, router);
 */
export function bootApp(
  sources: BiacConfig["sources"],
  router: AppRouter,
): void {
  const rootElement = document.getElementById("root");
  if (!rootElement) {
    throw new Error(
      `Expected a #root element in index.html, found: ${String(rootElement)}`,
    );
  }
  createRoot(rootElement).render(
    <StrictMode>
      <DuckDbProvider sources={sources}>
        <RouterProvider router={router} />
      </DuckDbProvider>
    </StrictMode>,
  );
}
