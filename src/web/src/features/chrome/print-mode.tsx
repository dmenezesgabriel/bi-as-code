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
 * The paper copy's light theme is deliberately not applied on that second
 * path: a chart canvas cannot repaint in that window — only a paint made
 * synchronously inside `beforeprint` reaches the sheet (ADR-0050) — so the
 * browser-initiated print keeps the charts the reader already sees.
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
    setPrinting(false);
    setPaper(false);
    setPreparing(false);
  }, []);

  useEffect(() => {
    const before = () => {
      // A chart inits outside React's commit — a ResizeObserver report on a
      // panel the print just revealed — so the canvas reads this attribute
      // rather than a React value it may see one commit late.
      markPrinting(true);
      flushSync(() => setPrinting(true));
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
    if (!paper) return;
    const root = document.documentElement;
    root.dataset.printPaper = "";
    return () => {
      delete root.dataset.printPaper;
    };
  }, [paper]);

  const printPage = useCallback(() => {
    if (inFlight.current) return;
    inFlight.current = true;
    markPrinting(true);
    setPreparing(true);
    setPrinting(true);
    setPaper(true);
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
