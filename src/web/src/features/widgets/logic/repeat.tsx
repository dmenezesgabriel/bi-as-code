import { Children, useId } from "react";
import type { ReactElement, ReactNode } from "react";
import type { FilterIds } from "../../filters/filter-ids";
import { ScopedFiltersProvider } from "../../filters/page-filters-context";
import { WidgetError } from "../markdown/states";
import { iterationKey, repeatTitle, useRepeatValues } from "./repeat-values";
import type { RepeatProps } from "./types";

/** The label an unlabelled repeat writes: the iteration's own value. */
const DEFAULT_TITLE = "{value}";

/** What a repeat renders, once its props pass the contract. */
interface RepeatSpec {
  readonly data: string;
  readonly column: string;
  readonly id: string;
  readonly filters: FilterIds | undefined;
  readonly title: string;
}

/**
 * The `<Repeat>` MDX widget — one labelled section per distinct non-null
 * value of `column` in `data`'s rows, ordered by the value. Each section
 * holds the filter `id` at its own value, so every widget inside that
 * declares `filters={[id]}` shows only that value; every other filter id
 * reaches through to the page. The section label is plain text, not a
 * heading, so the table of contents keeps one entry per authored heading.
 * A fence with no values renders nothing; a repeat with no children, or
 * with a values query that fails, reports inline like every other author
 * error.
 *
 * @example
 * <Repeat data="region_week" column="region" id="by_region" filters="region" title="{value}">
 *   <LineChart data="region_week" x="week" y="revenue" filters={["by_region"]} />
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
  return <RepeatedSections spec={spec}>{children}</RepeatedSections>;
}

/**
 * The source a repeat's props name, or the message saying which prop it left
 * out. An id is required as well as a column: without it an iteration has no
 * filter to hold, so every section would narrow the same widgets to the last
 * value.
 */
function repeatSpec({
  data,
  column,
  id,
  filters,
  title,
}: Omit<RepeatProps, "children">): RepeatSpec | string {
  if (data === undefined || data === "") {
    return "requires a data prop naming a query";
  }
  if (column === undefined || column === "") {
    return "requires a column prop naming the value column";
  }
  if (id === undefined || id === "") {
    return "requires an id prop naming the filter each iteration holds";
  }
  return { data, column, id, filters, title: title ?? DEFAULT_TITLE };
}

/**
 * The repeat's values, read once for the whole set. The value query failing
 * and the fence being absent are different questions, so they get different
 * messages; while the first read is in flight, or when the fence holds no
 * values, there is nothing to show and nothing to explain.
 */
function RepeatedSections({
  spec,
  children,
}: {
  readonly spec: RepeatSpec;
  readonly children: ReactNode;
}): ReactElement | null {
  const { result, values } = useRepeatValues(
    spec.data,
    spec.column,
    spec.filters,
  );
  const failure = valuesFailure(spec, result);
  if (failure !== undefined) {
    return <WidgetError name="Repeat" message={failure} />;
  }
  if (values === undefined || values.length === 0) return null;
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

/** Why a repeat has no values to iterate, or `undefined` when it has (or may still get) some. */
function valuesFailure(
  spec: RepeatSpec,
  result: ReturnType<typeof useRepeatValues>["result"],
): string | undefined {
  if (result === undefined) return `no query named "${spec.data}"`;
  if (result.status !== "error") return undefined;
  return `could not read "${spec.column}" values: ${result.message}`;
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
