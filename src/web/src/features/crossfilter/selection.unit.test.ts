import { describe, expect, it, vi } from "vitest";
import { clauseNone, clausePoint } from "./clause";
import { Selection } from "./selection";
import type { QueryClient } from "./types";

/** Stand-in clause sources — identity, not shape, is what resolution keys on. */
const sourceA = {};
const sourceB = {};

const client: QueryClient = {
  query: () => undefined,
  queryPending: () => {},
  queryResult: () => {},
  queryError: () => {},
};

/**
 * A selection holding one point clause that registered a client — the
 * arrangement both `skip` tests compare, with the cross flag as the variant
 * under test.
 */
function selectionWithClientClause({ cross = false } = {}) {
  const selection = cross ? Selection.crossfilter() : new Selection();
  const clause = clausePoint("region", "West", {
    source: sourceA,
    clients: new Set([client]),
  });
  selection.update(clause);
  return { selection, clause };
}

/** Two downstream selections and the cross-filtering upstream that relays both. */
function linkedSelections() {
  const selectionA = new Selection();
  const selectionB = new Selection();
  const upstream = Selection.crossfilter({ include: [selectionA, selectionB] });
  return { selectionA, selectionB, upstream };
}

/** The linked pair with one point clause published into each downstream side. */
function seededLinkedSelections() {
  const linked = linkedSelections();
  const clauseA = clausePoint("a", 1, { source: sourceA });
  const clauseB = clausePoint("b", 2, { source: sourceB });
  linked.selectionA.update(clauseA);
  linked.selectionB.update(clauseB);
  return { ...linked, clauseA, clauseB };
}

describe("Selection", () => {
  it("stores an updated clause and tracks it as active", () => {
    const selection = new Selection();
    const clause = clausePoint("column", 5, { source: sourceA });

    selection.update(clause);

    expect(selection.clauses[0]).toBe(clause);
    expect(selection.active).toBe(clause);
    expect(selection.clauses).toHaveLength(1);
  });

  it("reset removes every clause", () => {
    const selection = new Selection();
    selection.update(clausePoint("column", 5, { source: sourceA }));

    selection.reset();

    expect(selection.clauses).toEqual([]);
  });

  it("clears a source's clause when a null-predicate clause arrives", () => {
    const selection = new Selection();
    selection.update(clausePoint("column", 5, { source: sourceA }));
    expect(selection.clauses).toHaveLength(1);

    const clause = clauseNone(sourceA);
    selection.update(clause);

    expect(selection.active).toBe(clause);
    expect(selection.clauses).toHaveLength(0);
  });

  it("replaces a clause from the same source", () => {
    const selection = new Selection();

    selection.update(clausePoint("region", "West", { source: sourceA }));
    selection.update(clausePoint("region", "East", { source: sourceA }));

    expect(selection.clauses).toHaveLength(1);
    expect(selection.clauses[0]?.value).toBe("East");
    expect(selection.active?.value).toBe("East");
  });

  it("intersect accumulates one clause per source", () => {
    const selection = new Selection();

    selection.update(clausePoint("region", "West", { source: sourceA }));
    selection.update(clausePoint("channel", "online", { source: sourceB }));

    expect(selection.clauses).toHaveLength(2);
  });

  it("intersect composes clauses conjunctively", () => {
    const selection = new Selection();
    selection.update(clausePoint("region", "West", { source: sourceA }));
    selection.update(clausePoint("amount", 10, { source: sourceB }));

    expect(selection.predicate()).toEqual({
      sql: '("region" = ?) AND ("amount" = ?)',
      params: ["West", 10],
    });
  });

  it("union composes clauses disjunctively", () => {
    const selection = Selection.union();
    selection.update(clausePoint("region", "West", { source: sourceA }));
    selection.update(clausePoint("region", "East", { source: sourceB }));

    expect(selection.predicate()).toEqual({
      sql: '("region" = ?) OR ("region" = ?)',
      params: ["West", "East"],
    });
  });

  it("single keeps only the most recent clause", () => {
    const selection = Selection.single();

    selection.update(clausePoint("region", "West", { source: sourceA }));
    selection.update(clausePoint("region", "East", { source: sourceB }));

    expect(selection.clauses).toHaveLength(1);
    expect(selection.active?.source).toBe(sourceB);
  });

  it("single resets the sources it drops", () => {
    const dropped = { reset: vi.fn() };
    const selection = Selection.single();

    selection.update(clausePoint("region", "West", { source: dropped }));
    selection.update(clausePoint("region", "East", { source: sourceB }));

    expect(dropped.reset).toHaveBeenCalledOnce();
  });

  it("yields no predicate with no clauses by default", () => {
    const selection = new Selection();

    expect(selection.predicate()).toBeUndefined();
    expect(selection.active).toBeUndefined();
  });

  it("empty: true yields the false literal with no clauses", () => {
    const selection = Selection.intersect({ empty: true });

    expect(selection.predicate()).toEqual({ sql: "false", params: [] });

    selection.update(clausePoint("region", "West", { source: sourceA }));
    expect(selection.predicate()).toEqual({
      sql: '"region" = ?',
      params: ["West"],
    });
  });

  it("cross-filtering skips a clause's registered clients", () => {
    const { selection, clause } = selectionWithClientClause({ cross: true });

    expect(selection.skip(client, clause)).toBe(true);
    expect(selection.skip(undefined, clause)).toBe(false);
    expect(selection.predicate(client)).toBeUndefined();
    expect(selection.predicate({ ...client })).toEqual({
      sql: '"region" = ?',
      params: ["West"],
    });
  });

  it("skips nothing without the cross flag", () => {
    const { selection, clause } = selectionWithClientClause();

    expect(selection.skip(client, clause)).toBe(false);
    expect(selection.predicate(client)).toEqual({
      sql: '"region" = ?',
      params: ["West"],
    });
  });

  it("drops skipped clauses but keeps the rest per client", () => {
    const selection = Selection.crossfilter();
    selection.update(
      clausePoint("region", "West", {
        source: sourceA,
        clients: new Set([client]),
      }),
    );
    selection.update(clausePoint("amount", 10, { source: sourceB }));

    expect(selection.predicate(client)).toEqual({
      sql: '"amount" = ?',
      params: [10],
    });
    expect(selection.predicate({ ...client })).toEqual({
      sql: '("region" = ?) AND ("amount" = ?)',
      params: ["West", 10],
    });
  });

  it("valueFor reads the clause value of a source", () => {
    const selection = new Selection();
    selection.update(clausePoint("region", "West", { source: sourceA }));

    expect(selection.valueFor(sourceA)).toBe("West");
    expect(selection.valueFor(sourceB)).toBeUndefined();
  });

  it("remove returns a clone without the source's clauses, original untouched", () => {
    const selection = new Selection();
    const clauseA = clausePoint("a", 1, { source: sourceA });
    const clauseB = clausePoint("b", 2, { source: sourceB });
    selection.update(clauseA);
    selection.update(clauseB);

    const removed = selection.remove(sourceA);

    expect(removed.clauses).toEqual([clauseB]);
    expect(removed.active?.source).toBe(sourceA);
    expect(selection.clauses).toEqual([clauseA, clauseB]);
  });
});

describe("Selection.updateAll", () => {
  it("resolves a joined clause set in one delivery", () => {
    const selection = new Selection();
    const listener = vi.fn();
    selection.subscribe(listener);
    const region = clausePoint("region", "West", { source: sourceA });
    const channel = clausePoint("channel", "Direct", { source: sourceB });

    selection.updateAll([region, channel]);

    expect(listener).toHaveBeenCalledOnce();
    expect(selection.clauses).toEqual([region, channel]);
  });

  it("clears a source whose member carries no predicate", () => {
    const selection = new Selection();
    selection.updateAll([
      clausePoint("region", "West", { source: sourceA }),
      clausePoint("channel", "Direct", { source: sourceB }),
    ]);

    selection.updateAll([
      clausePoint("region", "East", { source: sourceA }),
      clauseNone(sourceB),
    ]);

    expect(selection.clauses.map((clause) => clause.value)).toEqual(["East"]);
  });

  it("names no active clause for a joined set, so no client is short-circuited", () => {
    const selection = Selection.crossfilter();
    const skip = new Set([client]);

    selection.updateAll([
      clausePoint("region", "West", { source: sourceA, clients: skip }),
      clausePoint("channel", "Direct", { source: sourceB }),
    ]);

    expect(selection.active).toBeUndefined();
    expect(selection.skip(client, selection.active)).toBe(false);
  });

  it("names the sole clause active when the publish carries one", () => {
    const selection = new Selection();
    const region = clausePoint("region", "West", { source: sourceA });

    selection.updateAll([region]);

    expect(selection.active).toBe(region);
  });

  it("changes nothing for an empty publish", () => {
    const selection = new Selection();
    selection.updateAll([clausePoint("region", "West", { source: sourceA })]);
    const listener = vi.fn();
    selection.subscribe(listener);

    selection.updateAll([]);

    expect(listener).not.toHaveBeenCalled();
    expect(selection.clauses).toHaveLength(1);
  });

  it("relays every clause of the set downstream", () => {
    const { upstream, selectionA } = linkedSelections();
    const region = clausePoint("region", "West", { source: sourceA });
    const channel = clausePoint("channel", "Direct", { source: sourceB });

    selectionA.updateAll([region, channel]);

    expect(upstream.clauses).toEqual([region, channel]);
  });

  it("keeps only the last clause of the set under the single strategy", () => {
    const selection = Selection.single();
    const region = clausePoint("region", "West", { source: sourceA });
    const channel = clausePoint("channel", "Direct", { source: sourceB });

    selection.updateAll([region, channel]);

    expect(selection.clauses).toEqual([channel]);
  });
});

describe("Selection include relay", () => {
  it("relays upstream updates into the downstream selection", () => {
    const { upstream, clauseA, clauseB } = seededLinkedSelections();

    expect(upstream.clauses).toHaveLength(2);
    expect(upstream.clauses).toContain(clauseA);
    expect(upstream.clauses).toContain(clauseB);
  });

  it("relays reset downstream", () => {
    const { selectionA, selectionB, upstream } = linkedSelections();

    selectionA.update(clausePoint("a", 1, { source: sourceA }));
    selectionB.update(clausePoint("b", 2, { source: sourceB }));

    selectionB.reset();
    expect(upstream.clauses).toHaveLength(1);

    selectionA.reset();
    expect(upstream.clauses).toHaveLength(0);
  });

  it("can specify a clause to reset", () => {
    const { upstream, clauseA, clauseB } = seededLinkedSelections();

    upstream.reset([clauseB]);

    expect(upstream.clauses).toHaveLength(1);
    expect(upstream.clauses).toContain(clauseA);
  });
});

describe("Selection subscribe", () => {
  it("notifies on update and reset until unsubscribed", () => {
    const selection = new Selection();
    const listener = vi.fn();
    const unsubscribe = selection.subscribe(listener);

    selection.update(clausePoint("region", "West", { source: sourceA }));
    expect(listener).toHaveBeenCalledOnce();

    selection.reset();
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    selection.update(clausePoint("region", "East", { source: sourceB }));
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

/** A listener whose every call stays pending until the test releases it. */
class HeldListener {
  readonly seen: unknown[] = [];
  readonly #release: Array<() => void> = [];

  constructor(readonly selection: Selection) {}

  readonly listener = (): Promise<void> => {
    this.seen.push(this.selection.active?.value);
    return new Promise((resolve) => this.#release.push(resolve));
  };

  /** Release the oldest pending call, then let the next delivery run. */
  async release(): Promise<void> {
    this.#release.shift()?.();
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
}

/** A selection whose deliveries stay pending, plus the listener's log. */
function subscribedSelection(selection = new Selection()) {
  const held = new HeldListener(selection);
  selection.subscribe(held.listener);
  return { selection, held };
}

describe("Selection dispatch while a listener is pending", () => {
  it("resolves predicates against the delivered clause, not the queued one", () => {
    const { selection } = subscribedSelection();
    selection.update(clausePoint("region", "West", { source: sourceA }));

    selection.update(clausePoint("region", "East", { source: sourceA }));

    expect(selection.active?.value).toBe("West");
    expect(selection.predicate()?.params).toEqual(["West"]);
  });

  it("delivers only the latest queued update without cross", async () => {
    const { selection, held } = subscribedSelection();
    selection.update(clausePoint("region", "West", { source: sourceA }));

    selection.update(clausePoint("channel", "Web", { source: sourceB }));
    selection.update(clausePoint("region", "East", { source: sourceA }));
    await held.release();

    expect(held.seen).toEqual(["West", "East"]);
    expect(selection.clauses.map((clause) => clause.value)).toEqual([
      "Web",
      "East",
    ]);
  });

  it("under cross collapses one source's queued updates and keeps another's", async () => {
    const { selection, held } = subscribedSelection(Selection.crossfilter());
    selection.update(clausePoint("region", "West", { source: sourceA }));

    selection.update(clausePoint("region", "East", { source: sourceA }));
    selection.update(clausePoint("channel", "Web", { source: sourceB }));
    selection.update(clausePoint("region", "North", { source: sourceA }));
    await held.release();
    await held.release();

    expect(held.seen).toEqual(["West", "Web", "North"]);
  });

  it("queues a reset behind the pending delivery", async () => {
    const { selection, held } = subscribedSelection();
    selection.update(clausePoint("region", "West", { source: sourceA }));

    selection.reset();
    expect(selection.clauses).toHaveLength(1);
    await held.release();

    expect(selection.clauses).toEqual([]);
    expect(held.seen).toHaveLength(2);
  });
});
