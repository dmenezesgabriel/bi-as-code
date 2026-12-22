import fc from "fast-check";
import type { RunQueryResult } from "@contract/agent";
import { createConsoleControls } from "./console-controls";
import type { ConsoleSession } from "./types";

/**
 * One console's engine: answers every run with one canned result or error and
 * records the statement it was asked to run, so a test can prove one run
 * reached the engine and no more.
 */
class FakeConsoleEngine {
  readonly statements: string[] = [];
  private answer: RunQueryResult | Error;

  constructor(answer: RunQueryResult | Error) {
    this.answer = answer;
  }

  answerWith(answer: RunQueryResult | Error): void {
    this.answer = answer;
  }

  run = async (sql: string): Promise<RunQueryResult> => {
    this.statements.push(sql);
    if (this.answer instanceof Error) throw this.answer;
    return this.answer;
  };
}

/** The console's editor, recording every statement written into it. */
class FakeStatementWriter {
  readonly written: string[] = [];

  write = (sql: string): void => {
    this.written.push(sql);
  };
}

/** A console over a fake engine and a recording editor. */
export function consoleUnder(
  answer: RunQueryResult | Error,
  tables: readonly string[] = ["orders"],
) {
  const engine = new FakeConsoleEngine(answer);
  const editor = new FakeStatementWriter();
  const controls = createConsoleControls({
    tables,
    runStatement: engine.run,
    writeStatement: editor.write,
  });
  return { controls, engine, editor };
}

/** A console whose run never settles: the running state, held open. */
export function pendingConsole(tables: readonly string[] = ["orders"]): {
  readonly controls: ConsoleSession;
  readonly statements: string[];
} {
  const statements: string[] = [];
  const controls = createConsoleControls({
    tables,
    runStatement: (sql) => {
      statements.push(sql);
      return new Promise<RunQueryResult>(() => {});
    },
    writeStatement: () => {},
  });
  return { controls, statements };
}

/** A result of one column and one row, the shape every test reads back. */
export const CANNED_RESULT: RunQueryResult = {
  columns: ["n"],
  rows: [{ n: 1 }],
  truncated: false,
};

/** What one run answers: canned rows, or the message of an engine error. */
export const runAnswer = fc.oneof(
  fc.constant(CANNED_RESULT),
  fc.string({ minLength: 1 }).map((message) => new Error(message)),
);
