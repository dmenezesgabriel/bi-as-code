import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
import { waitForPrintReady } from "./print-ready";

/**
 * What a page asks about paper. `printing` is the layout question — every
 * table row, every tab panel, every closed disclosure — and `paper` is the
 * colour question the charts answer, because a canvas reads its tokens from
 * JavaScript. `preparing` drives a control's progress face.
 *
 * @example
 * const { printing } = usePrintMode();
 * return printing ? <AllRows /> : <OnePage />;
 */
export interface PrintMode {
  readonly printing: boolean;
  readonly preparing: boolean;
  readonly paper: boolean;
  readonly printPage: () => void;
}

/** `data-printing` on the root is what a canvas checks before it animates. */
function markPrinting(on: boolean): void {
  const root = document.documentElement;
  if (on) root.dataset.printing = "";
  else delete root.dataset.printing;
}

/**
 * `data-print-paper` puts the light token set on whatever mode the reader
 * chose. `color-scheme` is what the browser paints its own canvas, form
 * controls and scrollbars with — the root keeps the reader's `dark` there,
 * and a dark canvas survives `print-color-adjust: exact` as a black margin
 * around the sheet. The release restores the reader's resolved mode rather
 * than clearing the style, which `applyTheme` owns.
 */
function markPaper(on: boolean): void {
  const root = document.documentElement;
  if (on) {
    root.dataset.printPaper = "";
    root.style.colorScheme = "light";
    return;
  }
  delete root.dataset.printPaper;
  root.style.colorScheme = root.classList.contains("dark") ? "dark" : "light";
}

/**
 * Fired on `window` after the print layout has been committed, before the
 * browser copies the sheet. A chart re-lays itself out on this event rather
 * than on `beforeprint` itself: this provider's listener may be registered
 * after a chart's — a child's effects run before its parent's — and a chart
 * that resized before the panels were revealed would measure the screen.
 */
export const PRINT_LAYOUT_EVENT = "biac:print-layout";

/** Provider-less mounts (stories, unit tests) print nothing and expand nothing. */
const SCREEN: PrintMode = {
  printing: false,
  preparing: false,
  paper: false,
  printPage: () => {},
};

const PrintModeContext = createContext<PrintMode>(SCREEN);

/**
 * The page's print state and the one control that prints it. Two ways in:
 * `printPage` prepares the page (light tokens, every row and panel, a wait
 * for fonts and charts), prints, and releases; a browser- or
 * keyboard-initiated print reaches `beforeprint`, which must have its state
 * on screen before the listener returns, so it commits through `flushSync`.
 * Both paths put the light token set on the root, so a sheet is dark ink on
 * white whatever mode the reader chose — a printer's paper is white and a
 * browser may drop backgrounds. The `PRINT_LAYOUT_EVENT` that follows the
 * commit is what lets a chart re-lay itself out for paper: a canvas paints
 * synchronously inside that event, which is the only window the browser's
 * own print command gives it.
 *
 * @example
 * <PrintModeProvider><AppShell /></PrintModeProvider>
 */
export function PrintModeProvider({
  children,
  waitForReady = waitForPrintReady,
}: {
  children: ReactNode;
  /** How the control waits for charts; a story hands it one that never settles. */
  waitForReady?: (doc: Document) => Promise<unknown>;
}): ReactElement {
  const [printing, setPrinting] = useState(false);
  const [paper, setPaper] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const inFlight = useRef(false);

  const release = useCallback(() => {
    inFlight.current = false;
    markPrinting(false);
    markPaper(false);
    setPrinting(false);
    setPaper(false);
    setPreparing(false);
    window.dispatchEvent(new Event(PRINT_LAYOUT_EVENT));
  }, []);

  useEffect(() => {
    const before = () => {
      // A chart inits outside React's commit — a ResizeObserver report on a
      // panel the print just revealed — so the canvas reads this attribute
      // rather than a React value it may see one commit late.
      markPrinting(true);
      markPaper(true);
      flushSync(() => {
        setPrinting(true);
        setPaper(true);
      });
      // After the commit, so a listener measures the print layout.
      window.dispatchEvent(new Event(PRINT_LAYOUT_EVENT));
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", release);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", release);
      markPrinting(false);
    };
  }, [release]);

  // The stylesheet's light set answers to this attribute; React's own value
  // reaches the charts, whose canvas cannot read a class.
  useEffect(() => {
    markPaper(paper);
  }, [paper]);

  const printPage = useCallback(() => {
    if (inFlight.current) return;
    inFlight.current = true;
    markPrinting(true);
    flushSync(() => {
      setPreparing(true);
      setPrinting(true);
      setPaper(true);
    });
    // The print layout is on screen — paper's content width, every panel and
    // row — before the wait ends and the dialog opens. A chart sizes itself
    // from its host, so a chart resized only at the media flip would still be
    // the screen's width when the browser copies the sheet.
    window.dispatchEvent(new Event(PRINT_LAYOUT_EVENT));
    void (async () => {
      try {
        await waitForReady(document);
        window.print();
      } finally {
        release();
      }
    })();
  }, [release, waitForReady]);

  const value = useMemo(
    () => ({ printing, preparing, paper, printPage }),
    [printing, preparing, paper, printPage],
  );
  return (
    <PrintModeContext.Provider value={value}>
      {children}
    </PrintModeContext.Provider>
  );
}

/** @example const { paper, printPage } = usePrintMode(); */
export function usePrintMode(): PrintMode {
  return useContext(PrintModeContext);
}

/** The one question a widget asks: is this page being laid out for paper? */
export function usePrinting(): boolean {
  return useContext(PrintModeContext).printing;
}
