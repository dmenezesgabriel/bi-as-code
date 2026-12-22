import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactElement,
} from "react";
import type { ConsoleResultState, RunQueryRow } from "@contract/agent";
import { Button } from "../../components/button";
import { useDuckDb } from "../data/runtime";
import { CodeEditor } from "../editor/code-editor";
import type { CodeEditorHandle } from "../editor/types";
import { sqlLanguage } from "../editor/sql-language";
import { useDocumentTitle } from "../pages/use-document-title";
import { getWebMcpContext } from "../webmcp/webmcp-context";
import { registerWebMcpTools } from "../webmcp/register-webmcp-tools";
import { TableControlProvider } from "../webmcp/webmcp-table-tools";
import { DataTable } from "../widgets/table/data-table";
import { TableError, TableLoading } from "../widgets/table/states";
import { createConsoleControls } from "./console-controls";
import { registerConsoleControls } from "./console-controls-registry";
import { runConsoleQuery } from "./console-query";
import { consoleWebMcpTools } from "./console-webmcp-tools";
import type { ConsolePageProps } from "./types";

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
 * The page renders the console's controls, which are the one state both the
 * reader's controls and the agent's tools read and write; mounting the page
 * registers those controls for the dev MCP and its own tools for WebMCP.
 *
 * @example
 * // mounted by the router at /__biac/console/, dev only
 * <ConsolePage tables={["orders", "shared"]} />
 */
export function ConsolePage({ tables }: ConsolePageProps): ReactElement {
  useDocumentTitle("Query console");
  const db = useDuckDb();
  const editor = useRef<CodeEditorHandle>(null);
  // Synced in an effect, never read during render: a tests' provider may hand
  // the page a different runtime after the first render, and a run always
  // reaches the one mounted now.
  const dbRef = useRef(db);
  useEffect(() => {
    dbRef.current = db;
  });
  const [controls] = useState(() =>
    createConsoleControls({
      tables,
      runStatement: (sql) => runConsoleQuery(sql, dbRef.current),
      writeStatement: (sql) => editor.current?.replaceDocument(sql),
    }),
  );
  const state = useSyncExternalStore(controls.subscribe, controls.read);
  useEffect(() => registerConsoleControls(controls), [controls]);
  useEffect(
    () =>
      registerWebMcpTools(
        getWebMcpContext(),
        consoleWebMcpTools(() => controls),
      ),
    [controls],
  );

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
              onChange={(doc) => controls.setStatement(doc)}
              onRun={(doc) => {
                controls.setStatement(doc);
                void controls.run();
              }}
              ref={editor}
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              className={RUN_BUTTON}
              disabled={state.status === "running" || state.sql.trim() === ""}
              onClick={() => void controls.run()}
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
      {/* The result grid registers table tools; the provider is what lets a
          browser agent sort or page it, as a reader does. */}
      <TableControlProvider>
        <section aria-label="Result">{resultFace(state)}</section>
      </TableControlProvider>
    </main>
  );
}

/**
 * The result area's face for one state; rows and an error never coexist.
 * Every face carries its own live semantics — `TableLoading`'s status, the
 * count line's `<output>`, the error's alert — so the section holds no
 * `aria-live` of its own, which would announce each face a second time.
 */
function resultFace(state: ConsoleResultState): ReactElement {
  if (state.status === "rows") return <RowsFace result={state} />;
  if (state.status === "error") return <TableError message={state.error} />;
  if (state.status === "running") return <TableLoading />;
  return <p className="text-sm text-muted-foreground">No statement has run.</p>;
}

/**
 * The count line over the rows it counts. A capped result says so there, and
 * a zero-row result says it once — `DataTable` would otherwise print its own
 * "0 rows" beside the line.
 */
function RowsFace({
  result,
}: {
  result: {
    readonly rows: readonly RunQueryRow[];
    readonly truncated: boolean;
  };
}): ReactElement {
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
function countLine({
  rows,
  truncated,
}: {
  readonly rows: readonly RunQueryRow[];
  readonly truncated: boolean;
}): string {
  const counted = `${rows.length} ${rows.length === 1 ? "row" : "rows"}`;
  return truncated ? `First ${counted} of a larger result` : counted;
}
