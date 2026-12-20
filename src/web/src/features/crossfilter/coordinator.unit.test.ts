import { describe, expect, it, vi } from "vitest";
import { FakeDuckDb } from "../data/fake-duckdb";
import type { Row } from "../data/types";
import type { InterpolatedQuery } from "../pages/interpolate";
import { runBlock, type RegistrationOutcome } from "../pages/run-block";
import type { QueryResult } from "../pages/types";
import { clauseInterval, clauseList, clauseNone, clausePoint } from "./clause";
import { Coordinator } from "./coordinator";
import { Selection } from "./selection";
import type {
  FilterPredicate,
  QueryClient,
  QueryRunner,
  SelectionClause,
} from "./types";

/** Hand-rolled QueryClient double: records every lifecycle callback. */
class FakeClient implements QueryClient {
  pendingCount = 0;
  readonly results: Row[][] = [];
  readonly errors: string[] = [];
  /** Every predicate the coordinator asked for; `undefined` = nothing composed. */
  readonly asked: (FilterPredicate | undefined)[] = [];
  /** When set, `query` returns undefined — the client has nothing to run. */
  constructor(readonly omitQuery = false) {}

  query(predicate: FilterPredicate | undefined): InterpolatedQuery | undefined {
    this.asked.push(predicate);
    if (this.omitQuery) return undefined;
    if (!predicate) {
      return { sql: "select * from (base)", params: [], errors: [] };
    }
    return {
      sql: `select * from (base) where ${predicate.sql}`,
      params: [...predicate.params],
      errors: [],
    };
  }

  queryPending(): void {
    this.pendingCount += 1;
  }

  queryResult(rows: readonly Row[]): void {
    this.results.push([...rows]);
  }

  queryError(message: string): void {
    this.errors.push(message);
  }
}

/**
 * A client whose answer is not the fence's rows under the predicate — a grid
 * column's aggregate reads the page's own filter values too, so it answers in
 * every state.
 */
class PageStateClient extends FakeClient {
  readonly readsPageState = true;
}

/**
 * A fake whose every query is held until the test resolves it, keyed on the
 * first bound param — a wrapped query's sql is identical across filter
 * values, so params are the only distinguishing key.
 */
function holdingDb(): {
  db: FakeDuckDb;
  held: Map<string, (rows: Row[]) => void>;
} {
  const db = new FakeDuckDb();
  const held = new Map<string, (rows: Row[]) => void>();
  db.holdWhen = (_sql, params) =>
    new Promise<Row[]>((resolve) => held.set(String(params[0]), resolve));
  return { db, held };
}

function makeHarness(db: FakeDuckDb = new FakeDuckDb()) {
  const registered = Promise.resolve<RegistrationOutcome>({ ok: true });
  const run = (
    query: InterpolatedQuery,
    signal: AbortSignal,
  ): Promise<QueryResult> => runBlock(db, registered, "orders", query, signal);
  return { db, run, coordinator: new Coordinator() };
}

/** Connect a client — fresh unless given — against `selections`. */
function connectClient(
  coordinator: Coordinator,
  run: QueryRunner,
  selections: readonly Selection[],
  client: FakeClient = new FakeClient(),
): FakeClient {
  coordinator.connect(client, selections, run);
  return client;
}

/** Publish a clause, then wait for `settle` to hold — the publish→callback pairing. */
async function publish(
  selection: Selection,
  clause: SelectionClause,
  settle: () => unknown,
): Promise<void> {
  selection.update(clause);
  await vi.waitFor(settle);
}

/** One macrotask — lets issued queries reach the fake and aborted runs settle. */
const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** A connected client whose first query (`region = West`) is held in flight. */
async function heldClient() {
  const { db, held } = holdingDb();
  const { coordinator, run } = makeHarness(db);
  const selection = new Selection();
  const client = connectClient(coordinator, run, [selection]);
  await tick();
  const source = {};
  selection.update(clausePoint("region", "West", { source }));
  await tick();
  return { db, held, coordinator, selection, client, source };
}

describe("Coordinator", () => {
  it("connect issues the initial query a seeded selection implies", async () => {
    const { db, coordinator, run } = makeHarness();
    const selection = new Selection();
    selection.update(clausePoint("region", "West", { source: {} }));
    const client = connectClient(coordinator, run, [selection]);

    await vi.waitFor(() => expect(client.results).toEqual([[{ n: 1 }]]));
    expect(client.pendingCount).toBe(1);
    expect(db.queries).toEqual([
      { sql: `select * from (base) where "region" = ?`, params: ["West"] },
    ]);
  });

  it("publish re-queries every client in the selection's group", async () => {
    const { db, coordinator, run } = makeHarness();
    const selection = new Selection();
    const first = connectClient(coordinator, run, [selection]);
    const second = connectClient(coordinator, run, [selection]);

    await publish(
      selection,
      clausePoint("region", "West", { source: {} }),
      () => expect(first.results).toHaveLength(1),
    );
    expect(second.results).toHaveLength(1);
    expect(db.queries).toEqual([
      { sql: `select * from (base) where "region" = ?`, params: ["West"] },
      { sql: `select * from (base) where "region" = ?`, params: ["West"] },
    ]);
  });

  it("does not re-query clients outside the published selection's group", async () => {
    const { db, coordinator, run } = makeHarness();
    const client = connectClient(coordinator, run, [new Selection()]);
    await tick();

    new Selection().update(clausePoint("amount", 10, { source: {} }));
    await tick();
    expect(client.pendingCount).toBe(0);
    expect(db.queries).toEqual([]);
  });

  it("composes a client's selections conjunctively on a publish", async () => {
    const { coordinator, run } = makeHarness();
    const region = new Selection();
    const amount = new Selection();
    const client = connectClient(coordinator, run, [region, amount]);

    await publish(
      amount,
      clauseInterval("amount", [10, undefined], { source: {} }),
      () => expect(client.results).toHaveLength(1),
    );
    await publish(region, clausePoint("region", "West", { source: {} }), () =>
      expect(client.results).toHaveLength(2),
    );

    expect(client.asked[1]).toEqual({
      sql: '("region" = ?) AND ("amount" >= ?)',
      params: ["West", 10],
    });
  });

  it("re-queries with the replacement clause when a source republishes", async () => {
    const { db, coordinator, run } = makeHarness();
    const selection = new Selection();
    const client = connectClient(coordinator, run, [selection]);
    const source = {};

    await publish(selection, clausePoint("region", "West", { source }), () =>
      expect(client.results).toHaveLength(1),
    );
    await publish(selection, clausePoint("region", "East", { source }), () =>
      expect(client.results).toHaveLength(2),
    );

    expect(db.queries[1]).toEqual({
      sql: `select * from (base) where "region" = ?`,
      params: ["East"],
    });
  });

  it("issues no query when a clear leaves nothing composed", async () => {
    const { db, coordinator, run } = makeHarness();
    const selection = new Selection();
    const source = {};
    selection.update(clauseList("region", ["West", "East"], { source }));
    const client = connectClient(coordinator, run, [selection]);
    await vi.waitFor(() => expect(client.results).toHaveLength(1));

    selection.update(clauseNone(source));
    await tick();

    expect(db.queries).toHaveLength(1);
    expect(client.results).toHaveLength(1);
  });

  it("re-queries the surviving composition when one of two selections clears", async () => {
    const { coordinator, run } = makeHarness();
    const region = new Selection();
    const amount = new Selection();
    amount.update(clauseInterval("amount", [10, undefined], { source: {} }));
    const client = connectClient(coordinator, run, [region, amount]);
    await vi.waitFor(() => expect(client.results).toHaveLength(1));
    const regionSource = {};

    await publish(
      region,
      clausePoint("region", "West", { source: regionSource }),
      () => expect(client.results).toHaveLength(2),
    );
    region.update(clauseNone(regionSource));
    await vi.waitFor(() => expect(client.results).toHaveLength(3));

    expect(client.asked[2]).toEqual({ sql: '"amount" >= ?', params: [10] });
  });

  it("runs only the latest publish once the in-flight re-query settles", async () => {
    const { db, held, selection, client, source } = await heldClient();

    selection.update(clausePoint("region", "East", { source }));
    selection.update(clausePoint("region", "North", { source }));
    await tick();
    expect(db.queries).toHaveLength(1);

    held.get("West")?.([{ n: 1 }]);
    await vi.waitFor(() => expect(db.queries).toHaveLength(2));
    held.get("North")?.([{ n: 3 }]);

    await vi.waitFor(() =>
      expect(client.results).toEqual([[{ n: 1 }], [{ n: 3 }]]),
    );
    expect(db.queries[1]?.params).toEqual(["North"]);
    expect(client.errors).toEqual([]);
  });

  it("holds the next publish until every client in the group settles", async () => {
    const { db, coordinator, run } = makeHarness();
    const selection = new Selection();
    const fast = connectClient(coordinator, run, [selection]);
    const slow = connectClient(coordinator, run, [selection]);
    const source = {};
    await publish(selection, clausePoint("region", "West", { source }), () => {
      expect(fast.results).toHaveLength(1);
      expect(slow.results).toHaveLength(1);
    });

    db.holdWhen = (_sql, params) =>
      params[0] === "East" ? new Promise<Row[]>(() => {}) : null;
    selection.update(clausePoint("region", "East", { source }));
    await tick();
    selection.update(clausePoint("region", "North", { source }));
    await tick();

    expect(db.queries.filter((q) => q.params[0] === "North")).toEqual([]);
  });

  it("aborts a client's in-flight query when another selection re-queries it", async () => {
    const { db, held } = holdingDb();
    const { coordinator, run } = makeHarness(db);
    const region = new Selection();
    const channel = new Selection();
    const client = connectClient(coordinator, run, [region, channel]);
    region.update(clausePoint("region", "West", { source: {} }));
    await tick();

    channel.update(clausePoint("channel", "Web", { source: {} }));
    await tick();
    held.get("West")?.([{ n: 2 }]);
    held.get("Web")?.([{ n: 1 }]);
    await tick();

    expect(db.queries).toHaveLength(2);
    expect(client.results).toEqual([[{ n: 2 }]]);
  });

  it("reports a failing query through queryError", async () => {
    const { coordinator, run } = makeHarness(
      FakeDuckDb.failing("binder error"),
    );
    const selection = new Selection();
    const client = connectClient(coordinator, run, [selection]);

    await publish(
      selection,
      clausePoint("region", "West", { source: {} }),
      () => expect(client.errors).toHaveLength(1),
    );

    expect(client.errors[0]).toContain("binder error");
    expect(client.results).toEqual([]);
  });

  it("disconnect stops re-querying and abandons the in-flight query", async () => {
    const { db, held, coordinator, selection, client, source } =
      await heldClient();
    coordinator.disconnect(client);
    held.get("West")?.([{ n: 1 }]);
    await tick();

    expect(client.results).toEqual([]);
    selection.update(clausePoint("region", "East", { source }));
    await tick();
    expect(db.queries).toHaveLength(1);
  });

  it("disconnect is a no-op for an unknown client", () => {
    const { coordinator } = makeHarness();
    expect(() => coordinator.disconnect(new FakeClient())).not.toThrow();
  });

  it("throws when a client connects twice", () => {
    const { coordinator, run } = makeHarness();
    const selection = new Selection();
    const client = connectClient(coordinator, run, [selection]);
    expect(() => coordinator.connect(client, [selection], run)).toThrow(
      "Client already connected.",
    );
  });

  it("runs nothing when the client declines to build a query", async () => {
    const { db, coordinator, run } = makeHarness();
    const selection = new Selection();
    selection.update(clauseList("region", ["West", "East"], { source: {} }));
    const client = connectClient(
      coordinator,
      run,
      [selection],
      new FakeClient(true),
    );

    await tick();
    expect(client.pendingCount).toBe(0);
    expect(db.queries).toEqual([]);
  });

  it("maps a rejecting runner to queryError", async () => {
    const { coordinator } = makeHarness();
    const run = () => Promise.reject(new Error("runtime gone"));
    const selection = new Selection();
    selection.update(clauseInterval("amount", [10, undefined], { source: {} }));
    const client = connectClient(coordinator, run, [selection]);

    await vi.waitFor(() => expect(client.errors).toEqual(["runtime gone"]));
  });

  it("leaves the client pending when the runner reports loading", async () => {
    const { coordinator } = makeHarness();
    const run = (): Promise<QueryResult> =>
      Promise.resolve({ status: "loading" });
    const selection = new Selection();
    const client = connectClient(coordinator, run, [selection]);

    selection.update(clausePoint("region", "West", { source: {} }));
    await tick();

    expect(client.pendingCount).toBe(1);
    expect(client.results).toEqual([]);
    expect(client.errors).toEqual([]);
  });
});

describe("Coordinator query policy", () => {
  /**
   * The two guards that withhold a query — nothing composes a predicate, and
   * a publish whose active clause names the client. A client answering with
   * its fence's rows under the predicate is spared both round trips; one
   * that also reads the page's filter values is spared neither.
   */
  const POLICY = [
    {
      kind: "a predicate-only client",
      make: () => new FakeClient(),
      asksUnfiltered: 0,
      asksWhenNamed: 0,
    },
    {
      kind: "a page-state client",
      make: () => new PageStateClient(),
      asksUnfiltered: 1,
      asksWhenNamed: 1,
    },
  ];

  it.each(POLICY)(
    "asks $kind $asksUnfiltered time(s) when no clause composes a predicate",
    async ({ make, asksUnfiltered }) => {
      const { coordinator, run } = makeHarness();
      const client = connectClient(coordinator, run, [new Selection()], make());

      await tick();
      expect(client.asked).toHaveLength(asksUnfiltered);
      expect(client.pendingCount).toBe(asksUnfiltered);
    },
  );

  it.each(POLICY)(
    "asks $kind $asksWhenNamed time(s) more when a publish names it",
    async ({ make, asksWhenNamed }) => {
      const { coordinator, run } = makeHarness();
      const selection = Selection.crossfilter();
      const publisher = connectClient(coordinator, run, [selection], make());
      const other = connectClient(coordinator, run, [selection]);
      await tick();
      const asked = publisher.asked.length;

      selection.update(
        clausePoint("region", "West", {
          source: {},
          clients: new Set([publisher]),
        }),
      );
      await vi.waitFor(() => expect(other.results).toHaveLength(1));
      await vi.waitFor(() =>
        expect(publisher.asked).toHaveLength(asked + asksWhenNamed),
      );

      expect(publisher.pendingCount).toBe(asked + asksWhenNamed);
      expect(other.asked).toEqual([{ sql: `"region" = ?`, params: ["West"] }]);
    },
  );
});
