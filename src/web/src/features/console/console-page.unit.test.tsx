import { afterEach, describe, expect, it } from "vitest";
import { RUN_QUERY_DEFAULT_LIMIT } from "@contract/agent";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ThemeModeProvider } from "../chrome/theme-mode";
import { DuckDbProvider } from "../data/runtime";
import { arrowTableOf, emptyArrowTable } from "../data/table.fixture";
import {
  mountedView,
  pressModEnter,
  typeKeyByKey,
} from "../editor/editor-test-view";
import {
  callTool,
  expectToolsAbortedOnUnmount,
  mountedTools,
} from "../webmcp/webmcp.dom-fixture";
import {
  FakeWebMcpContext,
  installWebMcpContext,
  uninstallWebMcpContext,
} from "../webmcp/webmcp.fixture";
import { readConsoleControls } from "./console-controls-registry";
import { CannedDuckDb, numberedRows } from "./console-query.fixture";
import { ConsolePage } from "./console-page";

const REGIONS = arrowTableOf([
  { region: "West", n: 140 },
  { region: "North", n: 120 },
]);

const STATEMENT = "select region, n from orders";

function renderConsole(db: CannedDuckDb, tables = ["orders", "shared"]) {
  const view = render(
    <ThemeModeProvider mode="light">
      <DuckDbProvider db={db}>
        <ConsolePage tables={tables} />
      </DuckDbProvider>
    </ThemeModeProvider>,
  );
  return { db, view };
}

/** Types `statement` into the console's editor, as a reader does. */
function typeStatement(statement: string): void {
  // Inside `act`: the editor reports each edit synchronously, and the page's
  // statement state has to be committed before the next assertion reads it.
  act(() => typeKeyByKey(mountedView("SQL statement"), statement));
}

function clickRun(): void {
  fireEvent.click(screen.getByRole("button", { name: "Run" }));
}

/** Replaces the console's statement wholesale, as a reader selecting all and
 * typing over it does — a second Run in the same mount. */
function replaceStatement(statement: string): void {
  act(() => {
    const view = mountedView("SQL statement");
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: statement },
    });
  });
}

function pressRunKey(): void {
  act(() => pressModEnter(mountedView("SQL statement")));
}

afterEach(uninstallWebMcpContext);

describe("ConsolePage", () => {
  it("lists the tables the console can query", () => {
    // Arrange / Act
    renderConsole(new CannedDuckDb(REGIONS));

    // Assert
    const tables = screen.getByRole("region", { name: "Tables" });
    expect(tables).toHaveTextContent("orders");
    expect(tables).toHaveTextContent("shared");
  });

  it("disables Run until the editor holds a statement", () => {
    // Arrange / Act
    renderConsole(new CannedDuckDb(REGIONS));
    const run = screen.getByRole("button", { name: "Run" });
    expect(run).toBeDisabled();

    typeStatement(STATEMENT);

    // Assert
    expect(run).toBeEnabled();
  });

  it("says nothing has run before the first statement", () => {
    // Arrange / Act
    renderConsole(new CannedDuckDb(REGIONS));

    // Assert
    expect(screen.getByText("No statement has run.")).toBeVisible();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("shows the result skeleton and disables Run while a query runs", () => {
    // Arrange
    const { db } = renderConsole(CannedDuckDb.pending());
    typeStatement(STATEMENT);

    // Act
    clickRun();

    // Assert
    const status = screen.getByRole("status", {
      name: "Loading query result",
    });
    expect(status).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: "Run" })).toBeDisabled();
    expect(screen.queryByText("No statement has run.")).toBeNull();
    expect(db.queries).toHaveLength(1);
  });

  it("runs the statement once when the run key fires again mid-run", () => {
    // Arrange
    const { db } = renderConsole(CannedDuckDb.pending());
    typeStatement(STATEMENT);

    // Act
    pressRunKey();
    pressRunKey();

    // Assert
    expect(db.queries).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
  });

  it("keeps the caret where the reader types, closing a bracket as typed", () => {
    // Arrange
    renderConsole(new CannedDuckDb(REGIONS));

    // Act
    typeStatement("select count(*) from orders");

    // Assert — a rewritten buffer would land the caret after the closing
    // bracket, turning `count(*)` into `count()*)`.
    expect(mountedView("SQL statement").state.doc.toString()).toBe(
      "select count(*) from orders",
    );
  });

  it("runs the statement the editor holds and shows the engine's rows", async () => {
    // Arrange
    const { db } = renderConsole(new CannedDuckDb(REGIONS));
    typeStatement(STATEMENT);

    // Act
    clickRun();

    // Assert
    expect(await screen.findByText("West")).toBeInTheDocument();
    expect(screen.getByText("140")).toBeInTheDocument();
    expect(await screen.findByText("2 rows")).toBeInTheDocument();
    expect(db.queries).toHaveLength(1);
  });

  it("runs on Mod-Enter as the Run button does", async () => {
    // Arrange
    const { db } = renderConsole(new CannedDuckDb(REGIONS));
    typeStatement(STATEMENT);

    // Act
    pressRunKey();

    // Assert
    expect(await screen.findByText("West")).toBeInTheDocument();
    expect(db.queries).toHaveLength(1);
  });

  it("counts a single row as one row", async () => {
    // Arrange
    renderConsole(new CannedDuckDb(arrowTableOf([{ region: "West" }])));
    typeStatement(STATEMENT);

    // Act
    clickRun();

    // Assert
    expect(await screen.findByText("1 row")).toBeInTheDocument();
  });

  it("counts no rows once for a result the engine answered empty", async () => {
    // Arrange
    renderConsole(new CannedDuckDb(emptyArrowTable(["region"])));
    typeStatement(STATEMENT);

    // Act
    clickRun();

    // Assert
    expect(await screen.findByText("0 rows")).toBeInTheDocument();
    expect(screen.getAllByText("0 rows")).toHaveLength(1);
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("says the result was capped when the engine held more rows", async () => {
    // Arrange
    renderConsole(
      new CannedDuckDb(arrowTableOf(numberedRows(RUN_QUERY_DEFAULT_LIMIT + 1))),
    );
    typeStatement(STATEMENT);

    // Act
    clickRun();

    // Assert
    expect(
      await screen.findByText(
        `First ${RUN_QUERY_DEFAULT_LIMIT} rows of a larger result`,
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  it("shows the engine's own error naming the table and no rows", async () => {
    // Arrange
    renderConsole(
      new CannedDuckDb(
        new Error("Catalog Error: Table with name nowhere does not exist"),
      ),
    );
    typeStatement("select * from nowhere");

    // Act
    clickRun();

    // Assert
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Catalog Error: Table with name nowhere does not exist",
    );
    expect(alert).not.toHaveTextContent("query failed");
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("replaces the previous rows when the next Run fails", async () => {
    // Arrange
    const { db } = renderConsole(new CannedDuckDb(REGIONS));
    typeStatement(STATEMENT);
    clickRun();
    expect(await screen.findByText("West")).toBeInTheDocument();

    // Act
    db.answerWith(
      new Error("Catalog Error: Table with name nowhere does not exist"),
    );
    replaceStatement("select * from nowhere");
    clickRun();

    // Assert
    expect(await screen.findByRole("alert")).toHaveTextContent("nowhere");
    expect(screen.queryByText("West")).toBeNull();
  });

  it("recovers with rows one Run after a failure", async () => {
    // Arrange
    const { db } = renderConsole(
      new CannedDuckDb(
        new Error("Catalog Error: Table with name nowhere does not exist"),
      ),
    );
    typeStatement("select * from nowhere");
    clickRun();
    expect(await screen.findByRole("alert")).toBeInTheDocument();

    // Act
    db.answerWith(REGIONS);
    replaceStatement(STATEMENT);
    clickRun();

    // Assert
    expect(await screen.findByText("West")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(db.queries).toHaveLength(2);
  });

  it("refuses a write before it reaches the engine, naming the statement", async () => {
    // Arrange
    const { db } = renderConsole(new CannedDuckDb(REGIONS));
    typeStatement("delete from orders");

    // Act
    clickRun();

    // Assert
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Refusing to run SQL");
    expect(alert).toHaveTextContent("delete from orders");
    expect(db.queries).toEqual([]);
  });
});

/** A page mounted with WebMCP present, and the six tools it registers. */
async function mountWithWebMcp(
  answer: CannedDuckDb = new CannedDuckDb(REGIONS),
) {
  const context = new FakeWebMcpContext();
  installWebMcpContext(context);
  const mounted = renderConsole(answer);
  const tools = await mountedTools(context, 6);
  return { context, tools, ...mounted };
}

describe("ConsolePage — agent surface", () => {
  it("registers the mounted console for the dev MCP and clears it on unmount", () => {
    // Arrange / Act
    const { view } = renderConsole(new CannedDuckDb(REGIONS));

    // Assert
    expect(readConsoleControls()).toBeDefined();
    view.unmount();
    expect(readConsoleControls()).toBeUndefined();
  });

  it("registers its own three tools beside the result table's three", async () => {
    // Arrange / Act
    const { tools } = await mountWithWebMcp();

    // Assert
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "list_tables",
      "paginate_table",
      "read_console",
      "run_console_query",
      "set_console_sql",
      "sort_table",
    ]);
  });

  it("puts a statement into the editor through set_console_sql", async () => {
    // Arrange
    const { tools } = await mountWithWebMcp();

    // Act
    await callTool(tools, "set_console_sql", { sql: STATEMENT });

    // Assert
    expect(mountedView("SQL statement").state.doc.toString()).toBe(STATEMENT);
    expect(screen.getByRole("button", { name: "Run" })).toBeEnabled();
  });

  it("runs the statement through run_console_query, where read_console finds it", async () => {
    // Arrange
    const { db, tools } = await mountWithWebMcp();
    await callTool(tools, "set_console_sql", { sql: STATEMENT });

    // Act
    const ran = await callTool(tools, "run_console_query");
    const read = await callTool(tools, "read_console");

    // Assert
    expect(await screen.findByText("West")).toBeInTheDocument();
    expect(db.queries).toHaveLength(1);
    expect(ran).toMatchObject({
      sql: STATEMENT,
      status: "rows",
      columns: ["region", "n"],
      rows: [
        { region: "West", n: 140 },
        { region: "North", n: 120 },
      ],
      truncated: false,
    });
    expect(read).toEqual(ran);
  });

  it("refuses a write through the tools, naming the statement", async () => {
    // Arrange
    const { db, tools } = await mountWithWebMcp();
    await callTool(tools, "set_console_sql", { sql: "delete from orders" });

    // Act
    const refused = await callTool(tools, "run_console_query");

    // Assert
    expect(refused).toMatchObject({ status: "error" });
    expect(String((refused as { error: string }).error)).toContain(
      "delete from orders",
    );
    expect(screen.getByRole("alert")).toHaveTextContent("delete from orders");
    expect(db.queries).toEqual([]);
  });

  it("lists its result table for the table tools it provides", async () => {
    // Arrange
    const { tools } = await mountWithWebMcp();
    await callTool(tools, "set_console_sql", { sql: STATEMENT });
    await callTool(tools, "run_console_query");

    // Act
    const listed = (await callTool(tools, "list_tables")) as {
      tables: { id: string; rowCount: number }[];
    };

    // Assert
    expect(listed.tables).toEqual([
      expect.objectContaining({ id: "console", rowCount: 2 }),
    ]);
  });

  it("aborts every registration when the console unmounts", async () => {
    // Arrange
    const { context, view } = await mountWithWebMcp();

    // Act / Assert
    expectToolsAbortedOnUnmount(context, view.unmount);
  });
});
