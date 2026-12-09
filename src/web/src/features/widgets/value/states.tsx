import type { ReactElement, ReactNode } from "react";
import {
  LoadingCaption,
  LoadingStatus,
  Skeleton,
} from "../../../components/skeleton";
import type { Row } from "../../data/types";
import type { QueryResult } from "../../pages/types";
import { ColumnError, FormatError } from "./types";

/**
 * The non-success faces of a named ```sql result for the value-widget
 * family — `<Value>`/`<Delta>`/`<Sparkline>`/`<BigValue>` all render these.
 * Unlike the table's block-level states these are `<span>` trees, so a
 * widget sitting inside prose keeps the MDX `<p>` wrapper valid HTML.
 */

/** Shimmering text line while a query is in flight — inline, because the
 * value widgets read inside a sentence and a visible status line there
 * would sit mid-sentence. */
export function ValueLoading(): ReactElement {
  return (
    <LoadingStatus className="inline-block align-middle">
      <Skeleton className="inline-block h-4 w-16 align-middle" />
    </LoadingStatus>
  );
}

/**
 * The `<BigValue>` loading face: the same stacked block the loaded KPI
 * shows — caption, brand rule, hero line and (when the widget declares one)
 * the delta row — so the card's box holds its height on settle. The
 * sparkline slot is reserved only when a second query is bound.
 */
export function KpiLoading({
  delta,
  sparkline,
}: {
  delta: boolean;
  sparkline: boolean;
}): ReactElement {
  return (
    <LoadingStatus>
      <LoadingCaption />
      <span
        aria-hidden="true"
        className="mt-2 block h-0.5 w-8 rounded-full bg-brand"
      />
      <span className="mt-2 flex items-center gap-2">
        <Skeleton className="h-[37.4px] w-32" />
        {sparkline && <Skeleton className="h-4 w-12" />}
      </span>
      {delta && (
        <span data-kpi-loading-delta className="mt-1 block">
          <Skeleton className="h-6 w-24" />
        </span>
      )}
    </LoadingStatus>
  );
}

/**
 * Inline failure naming the query that produced it — a bad `data`/`column`/
 * `fmt` ref or a query error must not take down the prose around it.
 */
export function ValueError({
  name,
  message,
}: {
  name: string;
  message: string;
}): ReactElement {
  return (
    <span
      role="alert"
      className="rounded-sm border border-destructive-border bg-destructive-surface px-1.5 py-0.5 text-sm text-destructive-foreground"
    >
      <code className="font-medium">{name}</code>: {message}
    </span>
  );
}

/**
 * The `QueryResult` switch for the value widgets: an unknown `data` name,
 * an in-flight query and a failed one each render their face; a success
 * hands `rows` to the widget's projection. `ColumnError`/`FormatError`
 * thrown while projecting surface as `ValueError` — typed errors are
 * author-facing — while anything unexpected rethrows.
 */
export function ValueResult({
  name,
  result,
  loading,
  children,
}: {
  name: string;
  result: QueryResult | undefined;
  /** The face a widget draws while its query runs; text-sized by default. */
  loading?: ReactNode;
  children: (rows: readonly Row[]) => ReactNode;
}): ReactElement {
  if (result === undefined) {
    return (
      <ValueError
        name={name}
        message="no sql fence on this page declares this name"
      />
    );
  }
  if (result.status === "loading") {
    return <>{loading ?? <ValueLoading />}</>;
  }
  if (result.status === "error") {
    return <ValueError name={name} message={result.message} />;
  }
  try {
    return <>{children(result.rows)}</>;
  } catch (error) {
    if (error instanceof ColumnError || error instanceof FormatError) {
      return <ValueError name={name} message={error.message} />;
    }
    throw error;
  }
}
