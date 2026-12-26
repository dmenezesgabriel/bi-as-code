import { useMemo } from "react";
import type { ThemeMode } from "../../chrome/theme";
import { usePrintMode } from "../../chrome/print-mode";
import { useThemeMode } from "../../chrome/theme-mode";
import { useBrandCss } from "./brand-css";
import { useTokenProbeParent, withTokenProbe } from "./css-token-reader";
import { readChartTokens } from "./theme";
import type { ChartTokens } from "./types";

const documentCache = new Map<string, ChartTokens>();
const parentCaches = new WeakMap<Node, Map<string, ChartTokens>>();

/**
 * The chart colours for the resolved mode, read from the stylesheet once per
 * mode/brand read and shared by every chart on the page — a hidden probe and
 * `getComputedStyle` per chart is a forced style recalc per chart. The probe
 * reads where `TokenProbeParentContext` points (a shadow root for a widget
 * mounted by the exported module), `document.body` otherwise. The Print
 * control's paper copy reads the light set whatever the reader's mode, so a
 * chart drawn for paper is legible on a white sheet; the browser's own print
 * does not take this path, because a canvas cannot repaint in the window
 * `beforeprint` gives it (ADR-0050).
 *
 * @example
 * const tokens = useChartTokens();
 * <EChart option={toChartOption(model, "bar", props, tokens)} />
 */
export function useChartTokens(): ChartTokens {
  const mode = useThemeMode();
  const { paper } = usePrintMode();
  const probeParent = useTokenProbeParent();
  const brandCss = useBrandCss();
  return useMemo(
    () => chartTokensFor(paper ? "light" : mode, brandCss, probeParent),
    [mode, paper, probeParent, brandCss],
  );
}

/**
 * The cached tokens for one mode, brand stylesheet and probe parent — one
 * probe per distinct key, reused across every chart on the page.
 *
 * @example
 * chartTokensFor("dark", brandCss); // reads once, then reuses
 */
function chartTokensFor(
  mode: ThemeMode,
  brandCss: string,
  probeParent?: Node,
): ChartTokens {
  const cache = cacheFor(probeParent);
  const key = `${mode}\u0000${brandCss}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const tokens = withTokenProbe(mode, readChartTokens, probeParent);
  cache.set(key, tokens);
  return tokens;
}

function cacheFor(parent: Node | undefined): Map<string, ChartTokens> {
  if (parent === undefined) return documentCache;
  let cache = parentCaches.get(parent);
  if (cache === undefined) {
    cache = new Map();
    parentCaches.set(parent, cache);
  }
  return cache;
}
