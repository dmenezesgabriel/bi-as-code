import { describe, expect, it } from "vitest";
import { DataError } from "../data/types";
import {
  CANNED_RESULT,
  consoleUnder,
  pendingConsole,
} from "./console-controls.fixture";

describe("createConsoleControls", () => {
  it("starts empty with the tables the console offers", () => {
    // Arrange / Act
    const { controls } = consoleUnder(CANNED_RESULT);

    // Assert
    expect(controls.read()).toEqual({
      sql: "",
      tables: ["orders"],
      status: "empty",
    });
  });

  it("writes a statement into the editor and reports the editor's statement", () => {
    // Arrange
    const { controls, editor } = consoleUnder(CANNED_RESULT);

    // Act
    const state = controls.setStatement("select n from orders");

    // Assert
    expect(editor.written).toEqual(["select n from orders"]);
    expect(state).toMatchObject({
      sql: "select n from orders",
      status: "empty",
    });
    expect(controls.read()).toBe(state);
  });

  it("never re-writes the statement the editor already holds", () => {
    // Arrange
    const { controls, editor } = consoleUnder(CANNED_RESULT);

    // Act
    controls.setStatement("select 1");
    controls.setStatement("select 1");

    // Assert
    expect(editor.written).toEqual(["select 1"]);
  });

  it("runs the statement the editor holds and keeps its rows", async () => {
    // Arrange
    const { controls, engine } = consoleUnder(CANNED_RESULT);
    controls.setStatement("select n from orders");

    // Act
    const state = await controls.run();

    // Assert
    expect(engine.statements).toEqual(["select n from orders"]);
    expect(state).toEqual({
      sql: "select n from orders",
      tables: ["orders"],
      status: "rows",
      columns: ["n"],
      rows: [{ n: 1 }],
      truncated: false,
    });
    expect(controls.read()).toBe(state);
  });

  it("keeps one error and no rows when the engine fails", async () => {
    // Arrange
    const { controls } = consoleUnder(
      new Error("Catalog Error: Table with name nowhere does not exist"),
    );
    controls.setStatement("select * from nowhere");

    // Act
    const state = await controls.run();

    // Assert
    expect(state).toMatchObject({
      status: "error",
      error: "Catalog Error: Table with name nowhere does not exist",
    });
    expect(state).not.toHaveProperty("rows");
    expect(controls.read()).not.toHaveProperty("columns");
  });

  it("shows the engine's own words rather than the wrapper naming the statement", async () => {
    // Arrange
    const failure = new DataError({
      operation: "query",
      detail: "select * from nowhere",
      cause: new Error("Catalog Error: Table with name nowhere does not exist"),
    });
    const { controls } = consoleUnder(failure);
    controls.setStatement("select * from nowhere");

    // Act
    const state = await controls.run();

    // Assert
    expect(state).toMatchObject({
      status: "error",
      error: "Catalog Error: Table with name nowhere does not exist",
    });
  });

  it("executes one run for a second call while the first is in flight", async () => {
    // Arrange
    const { controls, statements } = pendingConsole();

    // Act
    const first = controls.run();
    const second = controls.run();

    // Assert
    expect(statements).toEqual([""]);
    expect(second).toBe(first);
    expect(controls.read()).toMatchObject({ status: "running" });
  });

  it("answers the state it sees for a run whose statement changed mid-flight", async () => {
    // Arrange
    const { controls, statements } = pendingConsole();
    void controls.run();

    // Act
    controls.setStatement("select 2");
    const state = await controls.run();

    // Assert
    expect(statements).toEqual([""]);
    expect(state).toMatchObject({ sql: "select 2", status: "running" });
  });

  it("tells every subscriber when the statement, the start and the settle change", async () => {
    // Arrange
    const { controls } = consoleUnder(CANNED_RESULT);
    const seen: string[] = [];
    controls.subscribe(() => seen.push(controls.read().status));

    // Act
    controls.setStatement("select n from orders");
    await controls.run();

    // Assert
    expect(seen).toEqual(["empty", "running", "rows"]);
  });

  it("stops telling a subscriber once its disposer runs", async () => {
    // Arrange
    const { controls } = consoleUnder(CANNED_RESULT);
    const seen: string[] = [];
    const dispose = controls.subscribe(() => seen.push(controls.read().status));

    // Act
    dispose();
    await controls.run();

    // Assert
    expect(seen).toEqual([]);
  });
});
