import {
  LoadingCaption,
  LoadingStatus,
  Skeleton,
} from "../../../components/skeleton";

/**
 * The non-success faces of a query result, shared by the `<Table>` widget
 * and the named ` ```sql ` fence's inline result so both render identical
 * loading, error and empty chrome.
 */

/**
 * Shimmering table while a query is in flight. The header slot, one row slot
 * per page and the footer reserve the same boxes the loaded table claims —
 * header 30.5 px, a row 29 px, footer 32 px at the 16 px root, the collapsed
 * borders included — so the page below the table does not jump when the rows
 * land. A result with fewer rows than `rows` still settles shorter: the
 * reservation is the page size the table asked for, which is the height it
 * will show when full.
 */
export function TableLoading({ rows = 10 }: { rows?: number }) {
  return (
    <LoadingStatus className="py-2">
      <span className="flex h-[30.5px] items-center border-b border-border-strong">
        <LoadingCaption />
      </span>
      <span className="block">
        {Array.from({ length: rows }, (_, index) => (
          <span
            key={index}
            data-skeleton-row
            className="flex h-[29px] items-center gap-4 border-b border-border"
          >
            <Skeleton className="h-[21px] w-24" />
            <Skeleton className="h-[21px] w-16" />
            <Skeleton className="h-[21px] w-20" />
          </span>
        ))}
      </span>
      <span data-skeleton-footer className="flex h-8 items-center">
        <Skeleton className="h-3 w-24" />
        <span className="ml-auto flex items-center gap-1">
          <Skeleton className="h-6 w-6" />
          <Skeleton className="h-6 w-6" />
        </span>
      </span>
    </LoadingStatus>
  );
}

/**
 * Inline failure naming the query that produced it — a bad `data` ref or a
 * query error must not take down the page around it. A failure with no query
 * to name omits `name`: the console's, where the statement that failed is
 * already in the editor above the error.
 */
export function TableError({
  name,
  message,
}: {
  name?: string;
  message: string;
}) {
  return (
    <p
      role="alert"
      className="rounded-sm border border-destructive-border bg-destructive-surface px-3 py-2 text-sm text-destructive-foreground"
    >
      {name === undefined ? (
        message
      ) : (
        <>
          <code className="font-medium">{name}</code>: {message}
        </>
      )}
    </p>
  );
}

/** A successful query that returned no rows. */
export function TableEmpty() {
  return <p className="py-2 text-sm text-muted-foreground-faded">0 rows</p>;
}
