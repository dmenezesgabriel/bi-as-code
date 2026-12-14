import { Children, useId } from "react";
import type { ReactElement, ReactNode } from "react";
import type { FilterIds } from "../../filters/filter-ids";
import { ScopedFiltersProvider } from "../../filters/page-filters-context";
import { useFilterValue } from "../../filters/use-filter-value";
import { WidgetError } from "../markdown/states";
import type { QueryResult } from "../../pages/types";
import {
  filterIterations,
  iterationKey,
  repeatTitle,
  useRepeatValues,
} from "./repeat-values";
import type { RepeatProps } from "./types";

/** The label an unlabelled repeat writes: the iteration's own value. */
const DEFAULT_TITLE = "{value}";

/** A repeat over the distinct non-null values of a fence's column. */
interface QuerySource {
  readonly kind: "query";
  readonly data: string;
  readonly filters: FilterIds | undefined;
}

/** A repeat over the values a page filter holds. */
interface FilterSource {
  readonly kind: "filter";
  readonly filter: string;
}

/** Where a repeat's iterations come from: a query's rows, or a filter's value. */
type RepeatSource = QuerySource | FilterSource;

/** What a repeat renders, once its props pass the contract. */
interface RepeatSpec {
  readonly source: RepeatSource;
  readonly column: string;
  readonly id: string;
  readonly title: string;
}

/**
 * The `<Repeat>` MDX widget — one labelled section per iteration, drawn from
 * one of two sources. `data` plus `filters` gives one iteration per distinct
 * non-null value of `column` in that fence's rows; `filter` gives one per
 * value the page filter holds, read synchronously so a URL-seeded pick is on
 * the first paint and no query runs at all. Each section holds the filter
 * `id` at its own value, so every widget inside that declares
 * `filters={[id]}` shows only that value; every other filter id reaches
 * through to the page. The section label is plain text, not a heading, so
 * the table of contents keeps one entry per authored heading. A source with
 * no values renders nothing; a repeat with no children, or with a values
 * query that fails, reports inline like every other author error.
 *
 * @example
 * <Repeat data="region_week" column="region" id="by_region" filters="region" title="{value}">
 *   <LineChart data="region_week" x="week" y="revenue" filters={["by_region"]} />
 * </Repeat>
 * @example
 * <Repeat filter="channel" column="channel" id="by_channel" title="{value}">
 *   <Table data="channel_mix" filters={["by_channel"]} />
 * </Repeat>
 */
export function Repeat({
  children,
  ...props
}: RepeatProps): ReactElement | null {
  const spec = repeatSpec(props);
  if (typeof spec === "string") {
    return <WidgetError name="Repeat" message={spec} />;
  }
  if (Children.count(children) === 0) {
    return <WidgetError name="Repeat" message="has no children to repeat" />;
  }
  const { source } = spec;
  if (source.kind === "filter") {
    return (
      <FilterSections spec={spec} source={source}>
        {children}
      </FilterSections>
    );
  }
  return (
    <QuerySections spec={spec} source={source}>
      {children}
    </QuerySections>
  );
}

/**
 * What a repeat's props name — exactly one of `data` (with `filters`) or
 * `filter` — or the message saying which clause they broke. `filters` is
 * read only by the query source, as in `<If>`.
 */
function repeatSource({
  data,
  filter,
  filters,
}: Pick<RepeatProps, "data" | "filter" | "filters">): RepeatSource | string {
  if (data !== undefined && data !== "") {
    if (filter !== undefined && filter !== "") {
      return "takes either a data prop or a filter prop, not both";
    }
    return { kind: "query", data, filters };
  }
  if (filter !== undefined && filter !== "") return { kind: "filter", filter };
  return "requires a data prop naming a query, or a filter prop naming a filter";
}

/**
 * The repeat's source, column, id and title, or the message naming the prop
 * it left out. An id is required for both sources: without it an iteration
 * has no filter to hold, so every section would narrow the same widgets to
 * the last value.
 */
function repeatSpec({
  data,
  filter,
  filters,
  column,
  id,
  title,
}: Omit<RepeatProps, "children">): RepeatSpec | string {
  const source = repeatSource({ data, filter, filters });
  if (typeof source === "string") return source;
  if (column === undefined || column === "") return columnMessage(source);
  if (id === undefined || id === "") {
    return "requires an id prop naming the filter each iteration holds";
  }
  return { source, column, id, title: title ?? DEFAULT_TITLE };
}

/** What `column` does for each source — the message an author reads when it is absent. */
function columnMessage(source: RepeatSource): string {
  return source.kind === "filter"
    ? "requires a column prop naming the column each iteration narrows"
    : "requires a column prop naming the value column";
}

/**
 * The query source's values, read once for the whole set. The value query
 * failing and the fence being absent are different questions, so they get
 * different messages; while the first read is in flight, or when the fence
 * holds no values, there is nothing to show and nothing to explain.
 */
function QuerySections({
  spec,
  source,
  children,
}: {
  readonly spec: RepeatSpec;
  readonly source: QuerySource;
  readonly children: ReactNode;
}): ReactElement | null {
  const { result, values } = useRepeatValues(
    source.data,
    spec.column,
    source.filters,
  );
  const failure = valuesFailure(source, spec.column, result);
  if (failure !== undefined) {
    return <WidgetError name="Repeat" message={failure} />;
  }
  if (values === undefined || values.length === 0) return null;
  return (
    <IterationSections spec={spec} values={values}>
      {children}
    </IterationSections>
  );
}

/**
 * The filter source's values, read on the render the filter is ensured — a
 * filter read is synchronous and cannot fail, so a seeded pick decides the
 * first paint and there is no undecided state to hold. A cleared filter has
 * no iterations, which is the page's empty state, not an error.
 */
function FilterSections({
  spec,
  source,
  children,
}: {
  readonly spec: RepeatSpec;
  readonly source: FilterSource;
  readonly children: ReactNode;
}): ReactElement | null {
  const values = filterIterations(useFilterValue(source.filter));
  if (values.length === 0) return null;
  return (
    <IterationSections spec={spec} values={values}>
      {children}
    </IterationSections>
  );
}

/** Why a repeat has no values to iterate, or `undefined` when it has (or may still get) some. */
function valuesFailure(
  source: QuerySource,
  column: string,
  result: QueryResult | undefined,
): string | undefined {
  if (result === undefined) return `no query named "${source.data}"`;
  if (result.status !== "error") return undefined;
  return `could not read "${column}" values: ${result.message}`;
}

/**
 * Every iteration of a repeat, one section apart: the source only decides
 * which values these are, so both sources read and space the same way.
 */
function IterationSections({
  spec,
  values,
  children,
}: {
  readonly spec: RepeatSpec;
  readonly values: readonly unknown[];
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div className="space-y-section-gap">
      {values.map((value) => (
        <RepeatedSection key={iterationKey(value)} spec={spec} value={value}>
          {children}
        </RepeatedSection>
      ))}
    </div>
  );
}

/**
 * One iteration: a `<section>` named by its label, holding the filter at this
 * value for everything inside. The label id comes from `useId`, so two
 * sections whose values print the same still name different elements.
 */
function RepeatedSection({
  spec,
  value,
  children,
}: {
  readonly spec: RepeatSpec;
  readonly value: unknown;
  readonly children: ReactNode;
}): ReactElement {
  const labelId = useId();
  return (
    <section aria-labelledby={labelId} className="space-y-2">
      <p
        id={labelId}
        className="font-heading text-subheading font-semibold text-balance text-foreground"
      >
        {repeatTitle(spec.title, value)}
      </p>
      <ScopedFiltersProvider
        seeds={{ [spec.id]: { column: spec.column, initialValue: value } }}
      >
        {children}
      </ScopedFiltersProvider>
    </section>
  );
}
