/**
 * The built-in page tags, the one list the page renderer's component map is
 * typed against in `src/web/src/features/pages/mdx-components.ts`. A built-in
 * cannot be dropped from the map or misspelled in it without failing the
 * typecheck, and a test holds the two lists to the map's keys.
 */

/**
 * MDX element overrides a page gets without writing a tag: prose elements the
 * page type scale restyles and `pre`, which pairs named SQL fences with their
 * results. Kept apart from `PAGE_WIDGET_TAGS` because a page never writes
 * these as a tag.
 */
export const PAGE_ELEMENT_TAGS = [
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "p",
  "ul",
  "ol",
  "blockquote",
  "table",
  "th",
  "td",
  "a",
  "img",
  "pre",
] as const;

/**
 * PascalCase tags a page writes: the widgets, the inputs, the prose blocks and
 * the logic blocks. A tag reaches the renderer by name alone, so this list is
 * the whole vocabulary a page may call besides the element overrides above.
 */
export const PAGE_WIDGET_TAGS = [
  "Table",
  "TableFilter",
  "Column",
  "BigValue",
  "Value",
  "Delta",
  "Sparkline",
  "BarChart",
  "CandlestickChart",
  "ComboChart",
  "LineChart",
  "ReferenceLine",
  "ReferenceArea",
  "ReferencePoint",
  "AreaChart",
  "ScatterChart",
  "Histogram",
  "Heatmap",
  "Map",
  "CalendarHeatmap",
  "PieChart",
  "FunnelChart",
  "Treemap",
  "SankeyChart",
  "RadarChart",
  "PolarChart",
  "WaterfallChart",
  "Dropdown",
  "MultiSelect",
  "DimensionGrid",
  "Slider",
  "ButtonGroup",
  "TextInput",
  "Search",
  "Toggle",
  "DateRange",
  "FilterBar",
  "Callout",
  "Note",
  "LineBreak",
  "PageBreak",
  "PrintGroup",
  "Details",
  "Tabs",
  "Tab",
  "Accordion",
  "AccordionItem",
  "Row",
  "Stack",
  "Conditional",
  "If",
  "ElseIf",
  "Else",
  "Repeat",
] as const;

export type PageElementTag = (typeof PAGE_ELEMENT_TAGS)[number];
export type PageWidgetTag = (typeof PAGE_WIDGET_TAGS)[number];

/** Every key the page renderer's component map carries. */
export type PageComponentTag = PageElementTag | PageWidgetTag;

/**
 * Both lists in one, for the checks that ask "is this name a built-in?".
 *
 * @example
 * const unknown = pageTags.filter((tag) => !PAGE_COMPONENT_TAGS.includes(tag));
 */
export const PAGE_COMPONENT_TAGS: readonly PageComponentTag[] = [
  ...PAGE_ELEMENT_TAGS,
  ...PAGE_WIDGET_TAGS,
];
