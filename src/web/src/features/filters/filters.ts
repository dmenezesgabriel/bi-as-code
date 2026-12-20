import { Coordinator } from "../crossfilter/coordinator";
import type { Selection } from "../crossfilter/selection";
import { Filter, type FilterOptions } from "./filter";
import { describeClause } from "./filter-display";
import type { FilterUrlPort } from "./filter-url-port";
import { scopedUrlPort } from "./scoped-url-port";
import { decodeSearchParam } from "./search-param-value";

/** The one chart-sourced clause a page-level clear can drop, as the bar names it. */
export interface ChartSelectionEntry {
  /** Stable across a re-render of the same clause set — the row's React key. */
  readonly key: string;
  /** Reader-facing text: `region = West`, `amount 38–39.6`. */
  readonly text: string;
  readonly clear: () => void;
}

/**
 * One id a scope shadows: the value it holds there, and the column that
 * value narrows. Both are explicit — a scope whose column defaulted to its
 * id would hide a typo behind a working filter.
 */
export interface FilterSeed {
  /** Predicate column the seeded value narrows on. */
  readonly column: string;
  /** The value the scope holds, whatever the page URL says for the id. */
  readonly initialValue: unknown;
}

/**
 * A page's named filters — the port of evidence's `Filters` collection —
 * and the page's cross-filter `Coordinator`: each `Filter` owns the
 * `Selection` it publishes into, and `coordinator` brokers every
 * `filters=[...]` consumer's re-query. Page-scoped: each page mounts its
 * own collection, seeded from the URL. A `scoped` collection is a subtree's
 * window onto the page's: it shadows the ids it seeds and falls through to
 * its parent for every other one, sharing the parent's coordinator.
 */
export class Filters {
  readonly #filters = new Map<string, Filter>();
  readonly #port: FilterUrlPort;
  readonly #coordinator: Coordinator;
  readonly #parent: Filters | undefined;
  readonly #listeners = new Set<() => void>();
  #chartSelections: readonly ChartSelectionEntry[] = [];

  constructor(
    port: FilterUrlPort,
    coordinator = new Coordinator(),
    parent?: Filters,
  ) {
    this.#port = port;
    this.#coordinator = coordinator;
    this.#parent = parent;
  }

  /** The page's cross-filter coordinator — clients connect through it. */
  get coordinator(): Coordinator {
    return this.#coordinator;
  }

  /**
   * A child collection for one subtree: the seeded ids hold the scope's own
   * values — over the URL's, without ever writing it — and every other id
   * resolves to the page's own filter, so a widget inside the subtree
   * re-queries under the page filters plus the seed. Scopes nest: the
   * nearest seed wins.
   *
   * @example
   * const west = filters.scoped({ by_region: { column: "region", initialValue: "West" } });
   * west.selection("q"); // the page's own selection for "q"
   */
  scoped(seeds: Readonly<Record<string, FilterSeed>>): Filters {
    const ids = Object.keys(seeds);
    const child = new Filters(
      scopedUrlPort(this.#port, ids),
      this.#coordinator,
      this,
    );
    for (const id of ids) {
      const seed = seeds[id]!;
      child.#create(id, {
        column: seed.column,
        initialValue: seed.initialValue,
      });
    }
    return child;
  }

  /**
   * Create the filter, or configure the existing one — "ensure exists",
   * never "reset to this value" (evidence's collision rule), so a value
   * restored from the URL survives a second consumer's `ensure`. Provided
   * `opts` still apply to the existing filter, so an input mounting after
   * a consumer's bare `ensure` lands its codec and predicate column
   * without waiting for remount order. A scoped collection hands
   * unseeded ids to its parent.
   *
   * @example
   * filters.ensure("region").value; // "West" when the URL has ?region=West
   */
  ensure<Value>(id: string, opts?: FilterOptions<Value>): Filter<Value> {
    const existing = this.#filters.get(id);
    if (existing) {
      const filter = existing as Filter<Value>;
      filter.configure(opts);
      return filter;
    }
    if (this.#parent) return this.#parent.ensure(id, opts);
    return this.#create(id, opts);
  }

  /**
   * Every filter's held value as `{{params.*}}` binds it — the value
   * decoded from its URL-param form, so a value the URL does not hold
   * (an `initialValue`, a `setDefault` seed) binds exactly as it would
   * once written there. A cleared filter binds nothing. Evidence's inline
   * SQL reads each input's `.value` the same way. A scope binds its seeds
   * over the page's params.
   *
   * @example
   * filters.ensure("span", { initialValue: "last 7 days" });
   * filters.heldParams(); // → { span: "last 7 days" }
   */
  heldParams(): Readonly<Record<string, unknown>> {
    const params: Record<string, unknown> = { ...this.#parent?.heldParams() };
    for (const [id, filter] of this.#filters) {
      const serialized = filter.serializedValue;
      if (serialized) params[id] = decodeSearchParam(serialized);
      else delete params[id];
    }
    return params;
  }

  /**
   * Re-reads every filter this collection owns from the URL after an
   * in-app navigation — the page's, when scoped, plus the shadows, whose
   * port hides their param so they fall back to their seed.
   */
  syncFromUrl() {
    for (const filter of this.#filters.values()) filter.syncFromUrl();
    this.#parent?.syncFromUrl();
  }

  /**
   * Fires on any filter's value change and on any chart clause published
   * into a filter's selection. Both change what a page-level bar shows. A
   * scope's listeners also hear every page change.
   */
  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    const detachParent = this.#parent?.subscribe(listener);
    return () => {
      this.#listeners.delete(listener);
      detachParent?.();
    };
  }

  /**
   * Every chart-sourced clause on the page, in filter order — what a
   * cross-filter indicator names. The filter's own value clause is left
   * out: the bar's chips already name it. The array is cached between
   * notifications, so it can be read through `useSyncExternalStore`. A
   * scope names the page's clauses: the bar is page-level, and a clause a
   * chart publishes inside one iteration stays there.
   *
   * @example
   * filters.chartSelections[0]?.text; // "region = West"
   */
  get chartSelections(): readonly ChartSelectionEntry[] {
    if (this.#parent) return this.#parent.chartSelections;
    return this.#chartSelections;
  }

  /**
   * Clears the page: every held value (deleting its URL param) and every
   * selection, chart clauses included. A `selectFirst`/`defaultTopN`
   * filter re-seeds its authored default on the next reconcile rather than
   * leaving the page unfiltered. A scope's seeds are derived from the data,
   * not a reader's pick, so a clear leaves them where they are.
   *
   * @example
   * filters.resetAll(); // URL and chart selections empty
   */
  resetAll() {
    if (this.#parent) {
      this.#parent.resetAll();
      return;
    }
    for (const filter of this.#filters.values()) {
      filter.value = undefined;
      filter.selection.reset();
    }
    this.#notify();
  }

  /**
   * The selection filter `id` publishes into — ensure-creates like
   * `ensure`, so a `filters=[...]` consumer always resolves the canonical
   * selection even when no input has mounted for the id yet.
   */
  selection(id: string): Selection {
    return this.ensure(id).selection;
  }

  get(id: string): Filter | undefined {
    return this.#filters.get(id) ?? this.#parent?.get(id);
  }

  /**
   * Every filter the collection resolves, in insertion order: the page's
   * own, then the scope's seeded ids — a scope shadows a page id at its
   * place without repeating it.
   *
   * @example
   * filters.list().map((filter) => filter.id); // → ["region", "span"]
   */
  list(): readonly Filter[] {
    if (!this.#parent) return [...this.#filters.values()];
    const merged = new Map<string, Filter>();
    for (const filter of this.#parent.list()) merged.set(filter.id, filter);
    for (const filter of this.#filters.values()) merged.set(filter.id, filter);
    return [...merged.values()];
  }

  has(id: string): boolean {
    return this.#filters.has(id) || this.#parent?.has(id) === true;
  }

  /** Clears the value first — deleting the URL param — then drops the filter. */
  remove(id: string) {
    const filter = this.#filters.get(id);
    if (!filter) {
      this.#parent?.remove(id);
      return;
    }
    filter.value = undefined;
    this.#filters.delete(id);
  }

  #notify() {
    if (!this.#parent) this.#chartSelections = this.#readChartSelections();
    for (const listener of this.#listeners) listener();
  }

  /** The filter this collection owns — never the parent's, see `scoped`. */
  #create<Value>(id: string, opts?: FilterOptions<Value>): Filter<Value> {
    const filter = new Filter<Value>(
      id,
      { ...opts, column: opts?.column ?? id },
      this.#port,
    );
    this.#filters.set(id, filter);
    filter.subscribe(() => this.#notify());
    // A chart publishes into this filter's selection; the bar's indicator
    // listens here too, so a chart clause re-renders it.
    filter.selection.subscribe(() => this.#notify());
    return filter;
  }

  #readChartSelections(): readonly ChartSelectionEntry[] {
    const entries: ChartSelectionEntry[] = [];
    for (const filter of this.#filters.values()) {
      for (const clause of filter.selection.clauses) {
        // The filter's own clauses — one value clause, or one per dimension
        // — are the filter's chip, not a chart's.
        if (filter.ownsSource(clause.source) || clause.predicate === null)
          continue;
        const text = describeClause(clause);
        if (text === "") continue;
        entries.push({
          key: `${filter.id}:${entries.length}:${text}`,
          text,
          clear: () => this.#clearChartSelection(filter, clause.source),
        });
      }
    }
    return entries;
  }

  /** Drop the source's live clause — by source, so a stale entry never clears a newer one. */
  #clearChartSelection(filter: Filter, source: object) {
    const clauses = filter.selection.clauses.filter(
      (clause) => clause.source === source,
    );
    if (clauses.length > 0) filter.selection.reset(clauses);
  }
}
