import { useMemo } from "react";
import { usePrintMode } from "../../chrome/print-mode";
import { useThemeMode } from "../../chrome/theme-mode";
import { useTokenProbeParent, withTokenProbe } from "./css-token-reader";
import { readChartTokens } from "./theme";
import type { ChartTokens } from "./types";

/**
 * The chart colours for the resolved mode, read from the stylesheet once per
 * mode change — a toggle re-reads them, so an edited token reaches the
 * canvas on the next flip. The probe reads where `TokenProbeParentContext`
 * points (a shadow root for a widget mounted by the exported module),
 * `document.body` otherwise. The Print control's paper copy reads the light
 * set whatever the reader's mode, so a chart drawn for paper is legible on a
 * white sheet; the browser's own print does not take this path, because a
 * canvas cannot repaint in the window `beforeprint` gives it (ADR-0050).
 *
 * @example
 * const tokens = useChartTokens();
 * <EChart option={toChartOption(model, "bar", props, tokens)} />
 */
export function useChartTokens(): ChartTokens {
  const mode = useThemeMode();
  const { paper } = usePrintMode();
  const probeParent = useTokenProbeParent();
  return useMemo(
    () => withTokenProbe(paper ? "light" : mode, readChartTokens, probeParent),
    [mode, paper, probeParent],
  );
}
