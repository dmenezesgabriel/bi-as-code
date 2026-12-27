import { useEffect, useRef } from "react";

/**
 * Elements whose first pointer or focus counts as intent to query: form
 * controls and filter inputs (native and ARIA roles), plus charts and tables
 * marked `data-warm-intent` when they consume or publish a filter. Chrome
 * (sidebar, header) is excluded by the selector guard in `useWarmOnIntent`.
 */
const WARM_SELECTOR = [
  "[data-warm-intent]",
  "input",
  "select",
  "textarea",
  "button",
  "label",
  "[role='combobox']",
  "[role='listbox']",
  "[role='option']",
  "[role='slider']",
  "[role='switch']",
  "[role='searchbox']",
  "[role='textbox']",
  "[role='spinbutton']",
  "[role='radio']",
  "[role='checkbox']",
  "[role='button']",
  "[role='tab']",
].join(", ");

/** Events that show the reader is about to interact, never idle or load. */
const INTENT_EVENTS = [
  "pointerover",
  "pointerdown",
  "touchstart",
  "focusin",
] as const;

/**
 * Starts a page's live data path on the first pointer or keyboard focus over
 * an interactive widget, once per page. Does nothing while `enabled` is
 * false (the page is already live or has no snapshots). Never warms on load
 * or idle: the DuckDB transfer stays deferred until the reader shows intent.
 *
 * @example
 * useWarmOnIntent(!live, activate);
 */
export function useWarmOnIntent(enabled: boolean, onIntent: () => void): void {
  const intentRef = useRef(onIntent);
  useEffect(() => {
    intentRef.current = onIntent;
  }, [onIntent]);
  useEffect(() => {
    if (!enabled) return;
    let warmed = false;
    const stop = () => {
      for (const event of INTENT_EVENTS) {
        document.removeEventListener(event, handle, true);
      }
    };
    function handle(event: Event): void {
      if (warmed) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const widget = target.closest(WARM_SELECTOR);
      if (!widget || widget.closest("aside, header")) return;
      warmed = true;
      stop();
      intentRef.current();
    }
    for (const event of INTENT_EVENTS) {
      document.addEventListener(event, handle, {
        capture: true,
        passive: true,
      });
    }
    return stop;
  }, [enabled]);
}
