import type { ReactElement, ReactNode } from "react";
import {
  LoadingCaption,
  LoadingStatus,
  Skeleton,
} from "../../../components/skeleton";
import type { Row } from "../../data/types";
import type { QueryResult } from "../../pages/types";
import { ColumnError, FormatError, LabelError } from "../value/types";

/**
 * The non-success faces of a series chart, each sized to the chart's
 * `height` so a loading, failed or filtered-empty chart reserves the same
 * page space its canvas would. Unlike the value family's inline spans these
 * are block boxes — charts are block-level MDX content.
 */

/** Shimmering plot area at the chart's height while a query is in flight —
 * the caption takes the first line and the block fills the rest, so the box
 * the canvas will claim is already reserved on the page. */
export function ChartLoading({ height }: { height: number }): ReactElement {
  return (
    <LoadingStatus className="flex w-full flex-col" style={{ height }}>
      <LoadingCaption />
      <Skeleton className="mt-1 min-h-0 w-full flex-1" />
    </LoadingStatus>
  );
}

/**
 * Block failure naming the query that produced it — a bad `data` ref, a
 * `ColumnError`/`FormatError` from the option build, or a query error must
 * not take down the page around it. A chart reserves its `height`; a
 * standalone misuse (a reference tag outside a chart) omits it.
 */
export function ChartError({
  name,
  message,
  height,
}: {
  name: string;
  message: string;
  height?: number;
}): ReactElement {
  return (
    <div
      className="w-full"
      style={height === undefined ? undefined : { height }}
    >
      <p
        role="alert"
        className="rounded-sm border border-destructive-border bg-destructive-surface px-3 py-2 text-sm text-destructive-foreground"
      >
        <code className="font-medium">{name}</code>: {message}
      </p>
    </div>
  );
}

/** A successful query that returned no rows — e.g. a filtered-empty fence. */
export function ChartEmpty({ height }: { height: number }): ReactElement {
  return (
    <div
      data-chart-empty
      className="flex w-full items-center justify-center"
      style={{ height }}
    >
      <p className="text-sm text-muted-foreground-faded">0 rows</p>
    </div>
  );
}

/**
 * The `QueryResult` switch for the series-chart family: an unknown `data`
 * name, an in-flight query and a failed one each render their face at the
 * chart's height; a success hands `rows` to the widget's projection.
 * `ColumnError`/`FormatError` thrown while projecting surface as
 * `ChartError` — typed errors are author-facing — while anything
 * unexpected rethrows.
 */
export function ChartResult({
  name,
  result,
  height,
  children,
}: {
  name: string;
  result: QueryResult | undefined;
  height: number;
  children: (rows: readonly Row[]) => ReactNode;
}): ReactElement {
  if (result === undefined) {
    return (
      <ChartError
        name={name}
        message="no sql fence on this page declares this name"
        height={height}
      />
    );
  }
  if (result.status === "loading") return <ChartLoading height={height} />;
  if (result.status === "error") {
    return <ChartError name={name} message={result.message} height={height} />;
  }
  try {
    return <>{children(result.rows)}</>;
  } catch (error) {
    if (
      error instanceof ColumnError ||
      error instanceof FormatError ||
      error instanceof LabelError
    ) {
      return <ChartError name={name} message={error.message} height={height} />;
    }
    throw error;
  }
}
