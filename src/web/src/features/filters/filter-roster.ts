import type { Filter } from "./filter";
import { formatFilterValue } from "./filter-display";

interface Enlistment {
  /** Inputs currently enlisting this filter — two inputs may share an id. */
  holders: number;
  /** The visible label the input publishes for its chip. */
  title?: string;
  /** The input's own reader-facing value form, when the default reads badly. */
  format?: (value: unknown) => string;
  unfollow(): void;
}

/** How one input describes its filter to the container that renders chips. */
export interface FilterChipDescriptor<Value = unknown> {
  /** The input's visible title, used as the chip's label segment. */
  readonly title?: string;
  /** Value → reader-facing text; the default handles lists, booleans and dates. */
  readonly format?: (value: Value | undefined) => string;
}

/** One applied filter, ready for a chip: label, value and its own clear action. */
export interface FilterChipEntry {
  readonly id: string;
  readonly title: string;
  readonly display: string;
  readonly clear: () => void;
}

/** What a container that hides its inputs needs: how many apply, and each one. */
export interface FilterRosterSnapshot {
  readonly activeCount: number;
  readonly chips: readonly FilterChipEntry[];
}

const EMPTY_SNAPSHOT: FilterRosterSnapshot = { activeCount: 0, chips: [] };

/**
 * The filters whose inputs sit inside one container, and how many of them
 * are applied — what a container that hides its inputs needs to show that
 * they still narrow the page. Each entry carries the input's title, the
 * value in its reader-facing form and a clear action, so the container
 * never reads an input's props or a filter's internals. `subscribe` and
 * `getSnapshot` pair with `useSyncExternalStore`, as `Filter`'s do.
 *
 * @example
 * const roster = new FilterRoster();
 * const leave = roster.enlist(filters.ensure("region"), { title: "Region" });
 * roster.getSnapshot().chips; // [{ id: "region", title: "Region", display: "West", clear }]
 */
export class FilterRoster {
  // `Filter<never>`: members of any value type are held alike, and the
  // roster only ever reads their values.
  readonly #members = new Map<Filter<never>, Enlistment>();
  readonly #listeners = new Set<() => void>();
  #snapshot: FilterRosterSnapshot = EMPTY_SNAPSHOT;

  /**
   * Adds `filter` to the roster under the input's descriptor; the returned
   * function takes it out again. A second input sharing the filter keeps
   * the member until its last enlistment ends, and the newest descriptor
   * wins — the chip names the input that rendered it last.
   */
  enlist<Value>(
    filter: Filter<Value>,
    descriptor: FilterChipDescriptor<Value> = {},
  ): () => void {
    const member = filter as Filter<never>;
    const enlistment = this.#members.get(member) ?? this.#follow(member);
    enlistment.holders += 1;
    enlistment.title = descriptor.title ?? enlistment.title;
    enlistment.format =
      (descriptor.format as ((value: unknown) => string) | undefined) ??
      enlistment.format;
    this.#notify();
    return () => this.#release(member, enlistment);
  }

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  /**
   * The applied members as chips, one per applied filter. The same object
   * is returned until a member, its value or its descriptor changes.
   */
  getSnapshot = (): FilterRosterSnapshot => this.#snapshot;

  #follow(member: Filter<never>): Enlistment {
    const enlistment: Enlistment = {
      holders: 0,
      unfollow: member.subscribe(this.#notify),
    };
    this.#members.set(member, enlistment);
    return enlistment;
  }

  #release(member: Filter<never>, enlistment: Enlistment) {
    enlistment.holders -= 1;
    if (enlistment.holders > 0) return;
    enlistment.unfollow();
    this.#members.delete(member);
    this.#notify();
  }

  #notify = () => {
    this.#snapshot = this.#buildSnapshot();
    for (const listener of this.#listeners) listener();
  };

  #buildSnapshot(): FilterRosterSnapshot {
    const chips: FilterChipEntry[] = [];
    for (const [member, enlistment] of this.#members) {
      if (!member.isApplied) continue;
      chips.push({
        id: member.id,
        title: enlistment.title ?? member.id,
        display: (enlistment.format ?? formatFilterValue)(member.value),
        clear: () => {
          member.value = undefined;
        },
      });
    }
    return { activeCount: chips.length, chips };
  }
}
