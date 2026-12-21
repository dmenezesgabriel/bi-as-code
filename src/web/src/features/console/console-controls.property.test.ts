import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  CANNED_RESULT,
  consoleUnder,
  pendingConsole,
} from "./console-controls.fixture";

/** A run's answer: canned rows, or the message of the error the engine raised. */
const answer = fc.oneof(
  fc.constant(CANNED_RESULT),
  fc.string({ minLength: 1 }).map((message) => new Error(message)),
);

describe("createConsoleControls — properties", () => {
  it("reads back exactly the statement it was given", () => {
    fc.assert(
      fc.property(fc.string(), (statement) => {
        const { controls } = consoleUnder(CANNED_RESULT);

        controls.setStatement(statement);

        expect(controls.read().sql).toBe(statement);
      }),
    );
  });

  it("leaves rows or one error after a run, never both", async () => {
    await fc.assert(
      fc.asyncProperty(fc.string(), answer, async (statement, resolved) => {
        const { controls } = consoleUnder(resolved);
        controls.setStatement(statement);

        const state = await controls.run();

        expect(controls.read()).toBe(state);
        expect(state.sql).toBe(statement);
        if (resolved instanceof Error) {
          expect(state).toMatchObject({
            status: "error",
            error: resolved.message,
          });
          expect(state).not.toHaveProperty("rows");
          expect(state).not.toHaveProperty("columns");
          return;
        }
        expect(state).toMatchObject({
          status: "rows",
          columns: resolved.columns,
          rows: resolved.rows,
          truncated: resolved.truncated,
        });
        expect(state).not.toHaveProperty("error");
      }),
    );
  });

  it("never turns a refused statement into rows", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string(),
        fc.string({ minLength: 1 }),
        async (statement, refusal) => {
          const { controls } = consoleUnder(
            new Error(
              `Refusing to run SQL ${JSON.stringify(statement)}; ${refusal}`,
            ),
          );
          controls.setStatement(statement);

          const state = await controls.run();

          expect(state.status).toBe("error");
          expect(state).not.toHaveProperty("rows");
          expect(controls.read().status).toBe("error");
        },
      ),
    );
  });

  it("executes one query however many runs overlap", async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 2, max: 8 }), (count) => {
        const { controls, statements } = pendingConsole();

        const runs = Array.from({ length: count }, () => controls.run());

        expect(statements).toHaveLength(1);
        expect(new Set(runs).size).toBe(1);
      }),
    );
  });

  it("passes from running to exactly one settled state per run", async () => {
    await fc.assert(
      fc.asyncProperty(fc.string(), answer, async (statement, resolved) => {
        const { controls } = consoleUnder(resolved);
        const statuses: string[] = [];
        controls.subscribe(() => statuses.push(controls.read().status));

        controls.setStatement(statement);
        await controls.run();

        // A statement write keeps the current status; only a run changes it.
        expect(statuses.filter((status) => status !== "empty")).toEqual([
          "running",
          resolved instanceof Error ? "error" : "rows",
        ]);
      }),
    );
  });
});
