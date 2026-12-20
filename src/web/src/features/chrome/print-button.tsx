import { Button } from "../../components/button";
import { LoaderCircleIcon, PrinterIcon } from "../../components/icons";
import { usePrintMode } from "./print-mode";

/**
 * The header's print control: prepares the page for paper — the light
 * theme, every table row, every panel — waits for its charts to paint, and
 * opens the browser's print dialog. It wears a spinner while it prepares,
 * and printing from the browser's own menu does the same preparation
 * without this control's wait.
 *
 * @example
 * <PrintButton />
 */
export function PrintButton() {
  const { preparing, printPage } = usePrintMode();
  return (
    <Button
      aria-label="Print"
      title="Print"
      onClick={printPage}
      disabled={preparing}
      className="ml-2"
    >
      {preparing ? <LoaderCircleIcon /> : <PrinterIcon />}
    </Button>
  );
}
