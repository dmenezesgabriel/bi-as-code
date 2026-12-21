import { useRef, useState, type ReactElement } from "react";
import type { RunQueryResult } from "@contract/agent";
import { Button } from "../../components/button";
import { useDuckDb } from "../data/runtime";
import { DataError } from "../data/types";
import { CodeEditor } from "../editor/code-editor";
import { sqlLanguage } from "../editor/sql-language";
import { useDocumentTitle } from "../pages/use-document-title";
import { DataTable } from "../widgets/table/data-table";
import { TableError, TableLoading } from "../widgets/table/states";
import { runConsoleQuery } from "./console-query";
import type { ConsoleOutcome, ConsolePageProps } from "./types";

const RUN_BUTTON =
  "bg-primary px-3 py-1.5 text-primary-foreground hover:bg-primary hover:text-primary-foreground disabled:opacity-40";

/**
 * The dev-only query console: one read-only statement against the project's
 * tables, run through the same capped read-only function the agent's
 * `run_query` calls, and rendered in the app's own table. `Mod-Enter` runs
 * what the editor holds, as the Run button does; the outcome replaces
 * wholesale, so a failure never leaves the previous rows on screen. The
 * editor stays editable while a query runs, so the next statement can be
 * typed before the current one answers.
 *
 * @example
 * // mounted by the router at /__biac/console/, dev only
 * <ConsolePage tables={["orders", "shared"]} />
 */
export function ConsolePage({ tables }: ConsolePageProps): ReactElement {
  useDocumentTitle("Query console");
  const db = useDuckDb();
  const [statement, setStatement] = useState("");
  const [outcome, setOutcome] = useState<ConsoleOutcome>({ kind: "empty" });
  // A ref, not the outcome state: two calls in one tick would both read the
  // state the render before them saw and run the statement twice.
  const inFlight = useRef(false);
  const running = outcome.kind === "running";

  async function run(sql: string): Promise<void> {
    if (inFlight.current) return;
    inFlight.current = true;
    setOutcome({ kind: "running" });
    try {
      setOutcome({ kind: "rows", result: await runConsoleQuery(sql, db) });
    } catch (error) {
      setOutcome({ kind: "error", message: failureMessage(error) });
    } finally {
      inFlight.current = false;
    }
  }

  return (
    <main className="mx-auto w-full min-w-0 max-w-5xl space-y-section-gap px-6 py-10">
      <header>
        <h1 className="text-2xl font-semibold">Query console</h1>
        <p className="mt-2 text-muted-foreground">
          One read-only statement against the project's tables. It exists only
          under <code>biac dev</code>, and nothing a statement does changes the
          data.
        </p>
      </header>
      <div className="grid gap-section-gap lg:grid-cols-[minmax(0,1fr)_16rem]">
        <section aria-label="Statement" className="min-w-0 space-y-block-gap">
          <div className="h-40 min-w-0 overflow-hidden rounded-md border border-border">
            <CodeEditor
              doc=""
              label="SQL statement"
              language={sqlLanguage}
              onChange={setStatement}
              onRun={(doc) => void run(doc)}
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              className={RUN_BUTTON}
              disabled={running || statement.trim() === ""}
              onClick={() => void run(statement)}
            >
              Run
            </Button>
            <span className="text-sm text-muted-foreground">
              Ctrl-Enter runs too, Cmd-Enter on a Mac.
            </span>
          </div>
        </section>
        <section aria-label="Tables" className="min-w-0 space-y-block-gap">
          <h2 className="text-sm font-semibold">Tables</h2>
          <p className="text-sm text-muted-foreground">
            {tables.length === 0 ? "None declared." : tables.join(", ")}
          </p>
        </section>
      </div>
      <section aria-label="Result">{resultFace(outcome)}</section>
    </main>
  );
}

/**
 * The result area's face for one outcome; rows and an error never coexist.
 * Every face carries its own live semantics — `TableLoading`'s status, the
 * count line's `<output>`, the error's alert — so the section holds no
 * `aria-live` of its own, which would announce each face a second time.
 */
function resultFace(outcome: ConsoleOutcome): ReactElement {
  if (outcome.kind === "rows") return <RowsFace result={outcome.result} />;
  if (outcome.kind === "error") return <TableError message={outcome.message} />;
  if (outcome.kind === "running") return <TableLoading />;
  return <p className="text-sm text-muted-foreground">No statement has run.</p>;
}

/**
 * The count line over the rows it counts. A capped result says so there, and
 * a zero-row result says it once — `DataTable` would otherwise print its own
 * "0 rows" beside the line.
 */
function RowsFace({ result }: { result: RunQueryResult }): ReactElement {
  return (
    <div className="space-y-block-gap">
      <output
        aria-live="polite"
        className="block text-caption text-muted-foreground"
      >
        {countLine(result)}
      </output>
      {result.rows.length > 0 && (
        <DataTable rows={result.rows} downloadName="console" />
      )}
    </div>
  );
}

/** The rows the reader is looking at, and whether the engine held more. */
function countLine({ rows, truncated }: RunQueryResult): string {
  const counted = `${rows.length} ${rows.length === 1 ? "row" : "rows"}`;
  return truncated ? `First ${counted} of a larger result` : counted;
}

/**
 * The failure a reader sees: the engine's own words, not `DataError`'s
 * wrapper, which repeats the statement the editor already holds and prefixes
 * the engine's message with "Error:". A refused statement arrives as a plain
 * `Error` whose message already names it, so it passes through untouched.
 */
function failureMessage(error: unknown): string {
  const failure = error instanceof DataError ? error.cause : error;
  return failure instanceof Error ? failure.message : String(failure);
}
