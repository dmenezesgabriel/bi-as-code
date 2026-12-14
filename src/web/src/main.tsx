import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "@tanstack/react-router";
import { config } from "virtual:biac-config";
import { DuckDbProvider } from "./features/data/runtime";
import { router } from "./router.js";
import "./fonts.css";
import "./styles.css";

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error(
    `Expected a #root element in index.html, found: ${String(rootElement)}`,
  );
}

createRoot(rootElement).render(
  <StrictMode>
    <DuckDbProvider sources={config.sources}>
      <RouterProvider router={router} />
    </DuckDbProvider>
  </StrictMode>,
);
