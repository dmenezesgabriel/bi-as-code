/**
 * The named-filter model, a semantic port of evidence's `Filter` model:
 * the URL is the persistence layer through an injected `FilterUrlPort`, and
 * the port is the only browser boundary, so tests drive the model with an
 * in-memory fake.
 *
 * Value priority: URL param > `initialValue` > `setDefault` > undefined.
 * `value` is the user-interaction setter (writes the URL);
 * `setDefault` is programmatic (never writes); `normalize` corrects a
 * constrained value and writes only when the param is already there.
 *
 * Every value change also publishes what its value names into the filter's
 * own `Selection` (ADR-0004): one clause for a single-column value, one
 * clause per key for a value that narrows several columns (ADR-0053). The
 * coordinator's clients re-query under the clauses that survive skip
 * resolution.
 */
import { clauseList, clauseNone, clausePoint } from "../crossfilter/clause";
import { Selection } from "../crossfilter/selection";
import type {
  ClauseOptions,
  ClauseSource,
  FilterPredicate,
  QueryClient,
  SelectionClause,
} from "../crossfilter/types";
import type { FilterUrlPort } from "./filter-url-port";
import { holdsFilterValue } from "./filter-value";

/**
 * The sources and skip sets a multi-clause factory publishes under, minted
 * by the filter so every clause replaces itself and every key's own query
 * escapes its own clause.
 */
export interface ClauseSetContext {
  /**
   * A source this filter owns for `key` — the same object on every
   * publish, so that key's clause replaces itself instead of accumulating.
   */
  sourceFor(key: string): ClauseSource;
  /**
   * The clients `key`'s clause must skip: those registered under the key,
   * plus every client registered without one. Live, so a client that
   * registers after the clause was published is still skipped by it.
   */
  clientsFor(key: string): ReadonlySet<QueryClient>;
}

export interface FilterOptions<Value = unknown> {
  /**
   * Predicate column; `Filters.ensure` defaults it to the filter id.
   * `false` opts the filter out of `filters=[...]` predication entirely —
   * inputs whose value is consumed through `{{params.id}}` instead
   * (evidence's filters whose `sql` getter is undefined).
   */
  column?: string | false;
  /** Programmatic fallback when neither URL nor author supplies a value. */
  initialValue?: Value;
  /** Value → URL-param string; `undefined` or `""` = no param (cleared). */
  serialize?(value: Value | undefined): string | undefined;
  /** URL-param string → value. */
  deserialize?(raw: string): Value;
  /**
   * Builds the clause published on each value change; the default emits a
   * point clause (`column = ?`) or a list clause (`column IN (…)`) for the
   * held value. A range input's half-set state stays silent through a
   * predicate-less clause (evidence's `predicateSql` no-op branches).
   */
  clause?(
    column: string,
    value: Value | undefined,
    context: ClauseOptions,
  ): SelectionClause;
  /**
   * Publishes one clause per key for a value that narrows several columns
   * at once — a dimension grid's `{dimension: values}` record. Replaces
   * `clause` and `column` for predication: the filter publishes exactly
   * the clauses this returns, each on the source `sourceFor` mints for its
   * key, so every column's own query can skip the one clause that would
   * narrow the column it lists (ADR-0053).
   *
   * @example
   * clauses: (value, context) => dimensionGridClauses(value, context);
   */
  clauses?(
    value: Value | undefined,
    context: ClauseSetContext,
  ): readonly SelectionClause[];
}

/** The options a filter holds: the author's, with its codec filled in. */
type ResolvedOptions<Value> = FilterOptions<Value> & {
  serialize(value: Value | undefined): string | undefined;
  deserialize(raw: string): Value;
};

const defaultSerialize = (value: unknown): string | undefined =>
  value === undefined ? undefined : String(value);

/**
 * The `=`/`IN` clause a filter publishes absent an input-supplied factory —
 * `""`, `null` and `undefined` all carry no predicate, so they clear.
 */
function defaultClause<Value>(
  column: string,
  value: Value | undefined,
  context: ClauseOptions,
): SelectionClause {
  if (Array.isArray(value)) return clauseList(column, value, context);
  return clausePoint(column, value === "" ? null : value, context);
}

/**
 * The clause source a filter mints for one key of a multi-clause value —
 * one object per key, so that key's clause replaces itself, and tagged
 * with its owner, so a reader can tell a filter's own clause from a
 * chart's.
 */
class OwnedClauseSource {
  constructor(readonly owner: object) {}
}

/** A clause that narrows its clients — what a publish keeps and `isApplied` counts. */
type PredicatingClause = SelectionClause & {
  readonly predicate: FilterPredicate;
};

const isPredicating = (clause: SelectionClause): clause is PredicatingClause =>
  clause.predicate !== null;

/**
 * The published set's identity: its predicates' bound forms, order-free so
 * a value that lists the same picks differently never re-queries.
 */
function clausesKey(clauses: readonly PredicatingClause[]): string {
  return clauses
    .map(
      (clause) =>
        `${clause.predicate.sql}|${JSON.stringify(clause.predicate.params)}`,
    )
    .sort()
    .join("\n");
}

export class Filter<Value = unknown> {
  readonly id: string;
  /**
   * The selection this filter publishes its clauses into — `cross`, so a
   * client the clause names (the input's own data query, registered through
   * `registerClient`) is never narrowed by it.
   */
  readonly selection = Selection.crossfilter();
  readonly #opts: ResolvedOptions<Value>;
  readonly #port: FilterUrlPort;
  readonly #listeners = new Set<() => void>();
  /**
   * Clients this filter's clauses skip — handed to each clause as the live
   * set, so a client registering after a clause was published (a URL-seeded
   * value precedes any mount effect) is still excluded by it.
   */
  readonly #clients = new Set<QueryClient>();
  /** One key's skip set — the column query that must escape its own clause. */
  readonly #clientsByKey = new Map<string, Set<QueryClient>>();
  /** The source each key's clause publishes under, minted once and kept. */
  readonly #ownedSources = new Map<string, OwnedClauseSource>();
  /** The sources whose clause the last publish left in the selection. */
  #publishedSources: ReadonlySet<ClauseSource> = new Set();
  #value: Value | undefined;
  #lastSerialized: string | undefined;
  #lastClauseKey = "";
  #isInitializing = true;

  constructor(id: string, opts: FilterOptions<Value>, port: FilterUrlPort) {
    this.id = id;
    this.#opts = {
      column: opts.column,
      initialValue: opts.initialValue,
      serialize: opts.serialize ?? defaultSerialize,
      deserialize: opts.deserialize ?? ((raw) => raw as Value),
      clause: opts.clause,
      clauses: opts.clauses,
    };
    this.#port = port;
    const raw = port.read()?.searchParams.get(id);
    if (raw) {
      this.value = this.#opts.deserialize(raw);
    } else if (this.#opts.initialValue !== undefined) {
      this.value = this.#opts.initialValue;
    }
    this.#isInitializing = false;
  }

  /** Current value; pairs with `subscribe` for `useSyncExternalStore`. */
  getSnapshot(): Value | undefined {
    return this.#value;
  }

  get value(): Value | undefined {
    return this.#value;
  }

  set value(newValue: Value | undefined) {
    const previous = this.#value;
    this.#value = newValue;
    const serialized = this.#opts.serialize(newValue);
    const changed = serialized !== this.#lastSerialized;
    this.#lastSerialized = serialized;
    // Publish first: a listener reads `isApplied`, which follows the clause.
    if (!Object.is(previous, newValue)) {
      this.#publish();
      this.#notify();
    }
    if (this.#isInitializing || !changed) return;
    this.#writeUrl(serialized);
  }

  /** Programmatic default: updates state, never the URL. A later echo of the same value writes nothing. */
  setDefault(newValue: Value | undefined) {
    if (!this.#setHeld(newValue)) return;
    this.#publish();
    this.#notify();
  }

  /**
   * Whether this filter changes what the page shows: a filter that
   * predicates is applied while a predicate of its own is published — a
   * value held only for display (a silent `normalize`) filters nothing —
   * and a filter read through `{{params.id}}` alone is applied while it
   * holds a value.
   *
   * @example
   * filters.ensure("region").isApplied; // true when the URL has ?region=West
   */
  get isApplied(): boolean {
    if (this.#opts.clauses || this.#opts.column)
      return this.#lastClauseKey !== "";
    return holdsFilterValue(this.#value);
  }

  /**
   * Apply late-arriving options to an existing filter — provided fields
   * replace their counterpart, absent ones are kept, and a held value is
   * never reset. A fresh `deserialize` re-reads the live URL param through
   * `setDefault`, repairing a value decoded under the default codec (a
   * consumer's bare `ensure` beat the input's) without writing the URL —
   * evidence's `addOrUpdateFilters` reaches the same end state by recreating
   * the filter. `initialValue` seeds via `setDefault` only when nothing is
   * held, so a cleared `""`/`[]` never snaps back. A `column`/`clause`/
   * `clauses` swap on an unchanged value republishes the held clauses under
   * the new shape.
   */
  configure(opts?: FilterOptions<Value>) {
    if (!opts) return;
    const valueBefore = this.#value;
    if (opts.column !== undefined) this.#opts.column = opts.column;
    if (opts.serialize) this.#opts.serialize = opts.serialize;
    if (opts.clause) this.#opts.clause = opts.clause;
    if (opts.clauses) this.#opts.clauses = opts.clauses;
    if (opts.deserialize) {
      this.#opts.deserialize = opts.deserialize;
      const raw = this.#port.read()?.searchParams.get(this.id);
      if (raw) this.setDefault(opts.deserialize(raw));
    }
    if (opts.initialValue !== undefined && this.#value === undefined) {
      this.setDefault(opts.initialValue);
    }
    if (
      (opts.column !== undefined ||
        opts.clause !== undefined ||
        opts.clauses !== undefined) &&
      Object.is(valueBefore, this.#value)
    ) {
      this.#publish();
      this.#notify();
    }
  }

  /**
   * Corrected value: keeps the URL in sync when the param is present —
   * that path republishes through `value`, since the authored selection
   * changed. Without a param the correction is silent (bounds collapsing
   * under another filter's clause is a display constraint, not a new
   * selection) — the published clause stays as authored.
   */
  normalize(newValue: Value | undefined) {
    if (this.#port.read()?.searchParams.has(this.id)) {
      this.value = newValue;
      return;
    }
    if (this.#setHeld(newValue)) this.#notify();
  }

  /**
   * Re-reads the live URL after an in-app navigation that kept the page
   * mounted: the URL is the source of truth, so a param it holds wins and a
   * param it lacks falls back to `initialValue`, as a fresh load would.
   * Never writes the URL — it already holds the value.
   *
   * @example
   * filters.get("island")?.syncFromUrl(); // ?island=Dream → value "Dream"
   */
  syncFromUrl() {
    const raw = this.#port.read()?.searchParams.get(this.id);
    this.setDefault(
      raw ? this.#opts.deserialize(raw) : this.#opts.initialValue,
    );
  }

  /** Apply a value in its URL-param form, as a user interaction. Empty/undefined clears. */
  applySerialized(raw: string | undefined) {
    this.value = raw ? this.#opts.deserialize(raw) : undefined;
  }

  /** Current value in its serialized (URL-param) string form. */
  get serializedValue(): string | undefined {
    return this.#opts.serialize(this.#value);
  }

  /**
   * Register a client this filter's clauses must skip under `cross` — the
   * input's own data query (an options or bounds source) so it is never
   * narrowed by its own pick. A `key` registers the client for one key's
   * clause alone (a grid column's own query); without one it is skipped by
   * every clause the filter publishes. Returns the unregister cleanup.
   *
   * @example
   * useEffect(() => filter.registerClient(client, "region"), [filter, client]);
   */
  registerClient(client: QueryClient, key?: string): () => void {
    const keyed = key === undefined ? undefined : this.#keyedClients(key);
    (keyed ?? this.#clients).add(client);
    if (!keyed)
      for (const held of this.#clientsByKey.values()) held.add(client);
    return () => {
      (keyed ?? this.#clients).delete(client);
      if (!keyed)
        for (const held of this.#clientsByKey.values()) held.delete(client);
    };
  }

  /**
   * Whether this filter published the clause: its own value clause (the
   * filter is its source) or one of the per-key clauses it minted. The
   * page bar leaves these out — the filter's own chip names them.
   *
   * @example
   * filter.ownsSource(clause.source); // true for a grid's own clauses
   */
  ownsSource(source: ClauseSource): boolean {
    return (
      source === this ||
      (source instanceof OwnedClauseSource && source.owner === this)
    );
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  /**
   * Publish the clauses the held value names into the page selection, as
   * one delivery: every source the last publish held that this one drops is
   * cleared, and an identical predicate set skips the update entirely. The
   * serialized key stands in for mosaic's `Param.distinct()`, so a
   * `column: false` keystroke or a same-content array write never re-queries
   * the selection's clients.
   */
  #publish() {
    const clauses = this.#clausesFor().filter(isPredicating);
    const key = clausesKey(clauses);
    if (key === this.#lastClauseKey) return;
    this.#lastClauseKey = key;
    const held: ReadonlySet<ClauseSource> = new Set(
      clauses.map((clause) => clause.source),
    );
    const cleared = [...this.#publishedSources]
      .filter((source) => !held.has(source))
      .map(clauseNone);
    this.#publishedSources = held;
    this.selection.updateAll([...cleared, ...clauses]);
  }

  /**
   * The clauses the held value publishes: the factory's set for a value
   * that narrows several columns, the one clause for a single column, and
   * nothing for a filter that only parameterizes `{{params.id}}`.
   */
  #clausesFor(): readonly SelectionClause[] {
    const { clauses, clause, column } = this.#opts;
    if (clauses) {
      return clauses(this.#value, {
        sourceFor: (key) => this.#sourceFor(key),
        clientsFor: (key) => this.#keyedClients(key),
      });
    }
    if (!column) return [];
    return [
      (clause ?? defaultClause)(column, this.#value, {
        source: this,
        clients: this.#clients,
      }),
    ];
  }

  /** The source `key`'s clause publishes under — minted once, stable after. */
  #sourceFor(key: string): OwnedClauseSource {
    const existing = this.#ownedSources.get(key);
    if (existing) return existing;
    const created = new OwnedClauseSource(this);
    this.#ownedSources.set(key, created);
    return created;
  }

  /** One key's live skip set, seeded with every client registered without a key. */
  #keyedClients(key: string): Set<QueryClient> {
    const existing = this.#clientsByKey.get(key);
    if (existing) return existing;
    const created = new Set(this.#clients);
    this.#clientsByKey.set(key, created);
    return created;
  }

  /** Held-value write shared by `setDefault` and `normalize`; true when it changed. */
  #setHeld(newValue: Value | undefined): boolean {
    const previous = this.#value;
    this.#value = newValue;
    this.#lastSerialized = this.#opts.serialize(newValue);
    return !Object.is(previous, newValue);
  }

  #writeUrl(serialized: string | undefined) {
    const current = this.#port.read();
    if (!current) return;
    if (serialized) {
      current.searchParams.set(this.id, serialized);
    } else {
      current.searchParams.delete(this.id);
    }
    this.#port.write(current);
  }

  #notify() {
    for (const listener of this.#listeners) listener();
  }
}
