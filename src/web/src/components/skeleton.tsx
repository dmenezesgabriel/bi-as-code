import type { CSSProperties, ReactElement, ReactNode } from "react";
import { cn } from "../lib/cn";

/**
 * A loading placeholder's shimmering block — the one place the sweep's
 * gradient and motion are decided. Callers size it; `motion-reduce` keeps the
 * block visible as a still surface. Decorative: the enclosing
 * `LoadingStatus` carries the announcement.
 *
 * @example
 * <Skeleton className="h-4 w-16" />
 * <Skeleton className="inline-block h-4 w-16 align-middle" />
 */
export function Skeleton({ className }: { className?: string }): ReactElement {
  return (
    <span
      aria-hidden="true"
      data-skeleton
      className={cn(
        "skeleton-shimmer block rounded-sm bg-skeleton",
        "animate-shimmer motion-reduce:animate-none",
        className,
      )}
    />
  );
}

/**
 * The busy region every widget face shares: one `status` under one
 * accessible name, marked `aria-busy`, whose children are the decorative
 * skeletons. A span so a widget inside an MDX `<p>` stays valid HTML; the
 * caller picks `block`/`inline-block` through `className`.
 *
 * @example
 * <LoadingStatus className="py-2"><Skeleton className="h-4 w-24" /></LoadingStatus>
 */
export function LoadingStatus({
  className,
  style,
  children,
}: {
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}): ReactElement {
  return (
    <span
      role="status"
      aria-busy="true"
      aria-label="Loading query result"
      className={cn("block", className)}
      style={style}
    >
      {children}
    </span>
  );
}

/**
 * The visible line a sighted reader sees while a query runs. Hidden from
 * assistive tech because the region's `aria-label` already names the state,
 * so the caption never changes the accessible name.
 *
 * @example
 * <LoadingStatus><LoadingCaption /><Skeleton /></LoadingStatus>
 */
export function LoadingCaption(): ReactElement {
  return (
    <span
      aria-hidden="true"
      className="block text-caption text-muted-foreground-faded"
    >
      Loading…
    </span>
  );
}
