import type { HTMLAttributes } from "react";

// A fence wider than the page scrolls inside itself, never the page
// (WCAG 1.4.10 Reflow), and a scrolling region must be reachable by
// keyboard (axe `scrollable-region-focusable`,
// https://dequeuniversity.com/rules/axe/4.10/scrollable-region-focusable),
// so it takes `tabIndex={0}` and with it the shared focus ring.
const FENCE_SCROLLER_CLASS = "overflow-x-auto";

// A fence reads as code on its own surface: `--muted` (which shiki's
// `pre` also paints through `--shiki-background`), a corner from the
// `--radius` scale and type a step below the prose.
const FENCE_SURFACE_CLASS = "rounded-md bg-muted text-sm";

// The padding sits on the `pre`, not the scroller: the `pre` grows to the
// code's width, so its right gutter scrolls into view with the last
// column instead of ending at the scroller's edge.
const FENCE_PADDING_CLASS = "px-4 py-3";
const SHIKI_PRE_PADDING_CLASS = "[&>pre]:px-4 [&>pre]:py-3";

// Shiki paints the fence background on its own `pre`; without this the
// `pre` stays as wide as the scroller and the background ends where the
// first screenful of code does once the fence is scrolled sideways.
const SHIKI_PRE_FILLS_SCROLL_CLASS = "[&>pre]:min-w-fit";

// The scroller owns the focus ring, and it is drawn inside the surface's
// corner.
const SHIKI_PRE_RING_INSET_CLASS = "[&>pre]:focus-visible:-outline-offset-2";

/** Shiki's own class marks a pre the compile step already tokenized. */
const HIGHLIGHTED_CLASS = "shiki";

/**
 * `pre` override for the MDX component map. Every fence is highlighted by
 * the page compile (`src/engine/highlight-fence.ts`), so the element
 * arrives already themed — `className="shiki biac-tokens"`, its background
 * from `--shiki-background` and its tokens as spans — and this component
 * only sets it on the page: the muted surface, the horizontal scroller, and
 * the keyboard focus the scroll needs. A fence shiki has no grammar for
 * arrives plain and still scrolls and takes focus, so an unknown language
 * never renders differently in behaviour, only in colour.
 *
 * @example
 * <MDXProvider components={{ pre: HighlightedPre }}>…</MDXProvider>
 */
export function HighlightedPre({
  children,
  className,
  ...preProps
}: HTMLAttributes<HTMLPreElement>) {
  if (className?.split(" ").includes(HIGHLIGHTED_CLASS)) {
    return (
      <div
        className={`${FENCE_SCROLLER_CLASS} ${FENCE_SURFACE_CLASS} ${SHIKI_PRE_PADDING_CLASS} ${SHIKI_PRE_FILLS_SCROLL_CLASS} ${SHIKI_PRE_RING_INSET_CLASS}`}
        tabIndex={0}
      >
        <pre {...preProps} className={className}>
          {children}
        </pre>
      </div>
    );
  }
  return (
    <pre
      {...preProps}
      className={`${FENCE_SCROLLER_CLASS} ${FENCE_SURFACE_CLASS} ${FENCE_PADDING_CLASS}`}
      tabIndex={0}
    >
      {children}
    </pre>
  );
}
