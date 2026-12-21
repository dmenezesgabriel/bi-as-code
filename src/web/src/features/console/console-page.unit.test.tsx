import { describe, expect, it } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { ThemeModeProvider } from "../chrome/theme-mode";
import { DuckDbProvider } from "../data/runtime";
import { arrowTableOf } from "../data/table.fixture";
import {
  mountedView,
  pressModEnter,
  typeKeyByKey,
} from "../editor/editor-test-view";
import { CannedDuckDb } from "./console-query.fixture";
import { ConsolePage } from "./console-page";

const REGIONS = arrowTableOf([
  { region: "West", n: 140 },
  { region: "North", n: 120 },
]);

const STATEMENT = "select region, n from orders";

function renderConsole(db: CannedDuckDb, tables = ["orders", "shared"]) {
  render(
    <ThemeModeProvider mode="light">
      <DuckDbProvider db={db}>
        <ConsolePage tables={tables} />
      </DuckDbProvider>
    </ThemeModeProvider>,
  );
  return db;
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

  it("runs the statement the editor holds and shows the engine's rows", async () => {
    // Arrange
    const db = renderConsole(new CannedDuckDb(REGIONS));
    typeStatement(STATEMENT);

    // Act
    clickRun();

    // Assert
    expect(await screen.findByText("West")).toBeInTheDocument();
    expect(screen.getByText("140")).toBeInTheDocument();
    expect(db.queries).toHaveLength(1);
  });

  it("runs on Mod-Enter as the Run button does", async () => {
    // Arrange
    const db = renderConsole(new CannedDuckDb(REGIONS));
    typeStatement(STATEMENT);

    // Act
    act(() => pressModEnter(mountedView("SQL statement")));

    // Assert
    expect(await screen.findByText("West")).toBeInTheDocument();
    expect(db.queries).toHaveLength(1);
  });

  it("shows the engine's error naming the table and no rows", async () => {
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
    expect(alert).toHaveTextContent("nowhere");
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("refuses a write before it reaches the engine, naming the statement", async () => {
    // Arrange
    const db = renderConsole(new CannedDuckDb(REGIONS));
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
