import { useMemo } from "react";
import type { ThemeMode } from "../../chrome/theme";
import { usePrintMode } from "../../chrome/print-mode";
import { useThemeMode } from "../../chrome/theme-mode";
import { useBrandCss } from "./brand-css";
import { useTokenProbeParent, withTokenProbe } from "./css-token-reader";
import { readChartTokens } from "./theme";
import type { ChartTokens } from "./types";

const documentCache = new Map<string, ChartTokens>();
let parentCaches = new WeakMap<Node, Map<string, ChartTokens>>();
let cacheEpoch = 0;
let lastThemeKey: string | null = null;
let cacheClearScheduled = false;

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
 * The cache only survives one synchronous render batch: it is dropped in a
 * microtask after the batch, and a theme/paper flip or brand stylesheet
 * change bumps the key synchronously. A live stylesheet edit (DevTools,
 * agent preview) or a theme round-trip therefore re-reads tokens, as a
 * per-chart read always did.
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
  const resolvedMode = paper ? "light" : mode;
  const epoch = themeEpoch(resolvedMode, paper);
  return useMemo(
    () => chartTokensFor(resolvedMode, paper, brandCss, probeParent, epoch),
    [resolvedMode, paper, probeParent, brandCss, epoch],
  );
}

/**
 * The cached tokens for one mode, paper flag, brand stylesheet and probe
 * parent — one probe per distinct key, reused across a render batch.
 *
 * @example
 * chartTokensFor("dark", false, brandCss, undefined, 0); // reads once, then reuses
 */
function chartTokensFor(
  mode: ThemeMode,
  paper: boolean,
  brandCss: string,
  probeParent: Node | undefined,
  epoch: number,
): ChartTokens {
  const cache = cacheFor(probeParent);
  const key = `${epoch}\u0000${mode}\u0000${paper ? "paper" : "screen"}\u0000${brandCss}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const tokens = withTokenProbe(mode, readChartTokens, probeParent);
  cache.set(key, tokens);
  scheduleCacheClear();
  return tokens;
}

/** A theme or paper flip bumps the epoch so the next read probes again. */
function themeEpoch(mode: ThemeMode, paper: boolean): number {
  const key = `${mode}\u0000${paper ? "paper" : "screen"}`;
  if (lastThemeKey !== null && lastThemeKey !== key) cacheEpoch++;
  lastThemeKey = key;
  return cacheEpoch;
}

/** The batch-scoped cache is dropped once the current task's render settles. */
function scheduleCacheClear(): void {
  if (cacheClearScheduled) return;
  cacheClearScheduled = true;
  queueMicrotask(() => {
    cacheClearScheduled = false;
    clearCaches();
  });
}

function clearCaches(): void {
  documentCache.clear();
  parentCaches = new WeakMap();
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

/** Drops every cached token set; tests restore an edited stylesheet with it. */
export function clearChartTokensCache(): void {
  clearCaches();
  cacheEpoch = 0;
  lastThemeKey = null;
  cacheClearScheduled = false;
}
