import type { EChartsCoreOption, EChartsType } from "echarts/core";
import type { ReactNode } from "react";
import type { QueryShape } from "../../crossfilter/types";
import type { Row } from "../../data/types";
import type { FilterIds } from "../../filters/filter-ids";
import type { MapLoader } from "./map-geojson";

/**
 * The option bag `<EChart>` hands to `setOption` — re-exported from
 * `echarts/core` so chart widgets and callers never import `echarts`
 * themselves (dep-cruiser confines the engine to this directory).
 */
export type ChartOption = EChartsCoreOption;

/** Render backend: `canvas` in the app, `svg` under jsdom (no canvas 2d). */
export type ChartRenderer = "canvas" | "svg";

/**
 * Props of the `<EChart>` engine wrapper: `option` is the full echarts
 * option (series included — updates are applied with `notMerge` so a
 * rebuilt option never leaves stale series); `height` sizes the host in px;
 * `renderer` selects the backend.
 */
export interface EChartProps {
  readonly option: ChartOption;
  readonly height?: number;
  readonly renderer?: ChartRenderer;
  readonly className?: string;
  readonly events?: EChartEvents;
}

/**
 * The echarts mouse-event params a chart interactor reads:
 * `componentType` distinguishes series marks from legend or axis parts;
 * `value` carries the datum's `[x, y, …]` tuple; `event.event` is the
 * native mouse event, so modifier keys drive accumulate-vs-replace.
 * Declared field-by-field (like `TooltipParam`) because the engine's own
 * callback signature is loose.
 */
export interface ChartClickParams {
  readonly componentType?: string;
  readonly seriesIndex?: number;
  readonly dataIndex?: number;
  readonly name?: string;
  readonly value?: unknown;
  readonly event?: {
    readonly event?: {
      readonly shiftKey?: boolean;
      readonly metaKey?: boolean;
    };
  };
}

export type ChartClickHandler = (params: ChartClickParams) => void;

/**
 * One brush area from the echarts brush events, narrowed to the fields the
 * interval interactor reads: `coordRange` is the brushed extent in data
 * space — category indexes on a category axis, epoch millis on a time axis.
 * `panelId`/`xAxisIndex` bind the area to a coordinate system — echarts
 * fills them on a real drag; without one the area resolves as a global
 * pixel-range brush.
 */
export interface ChartBrushArea {
  readonly brushType?: string;
  readonly coordRange?: readonly [number, number];
  readonly panelId?: string;
  readonly xAxisIndex?: number;
}

/**
 * The echarts `brushSelected` params — a batch with one entry per brush
 * component, each carrying the live areas (throttled during the drag).
 */
export interface ChartBrushSelectedParams {
  readonly batch?: readonly {
    readonly areas?: readonly ChartBrushArea[];
  }[];
}

/** The echarts `brushEnd` params — the final areas of the drag gesture. */
export interface ChartBrushEndParams {
  readonly areas?: readonly ChartBrushArea[];
}

export type ChartBrushSelectedHandler = (
  params: ChartBrushSelectedParams,
) => void;

export type ChartBrushEndHandler = (params: ChartBrushEndParams) => void;

/**
 * The echarts `legendselectchanged` params — the `legendToggleSelect`
 * action's payload: `name` is the toggled legend item, `selected` the full
 * name → enabled map across every legend component. The select-all and
 * inverse-select gestures arrive as separate event types, unreachable here
 * — our legend renders no `selector` buttons.
 */
export interface ChartLegendSelectParams {
  readonly name?: string;
  readonly selected?: Readonly<Record<string, boolean>>;
}

export type ChartLegendSelectHandler = (
  params: ChartLegendSelectParams,
) => void;

/**
 * What a legend toggle predicates on a `select="crossfilter"` chart:
 * `field` is the bound `series` column, `values` maps each rendered legend
 * name back to the raw series-column cell (legend names are `String(value)`
 * keys — the map keeps non-string columns binding their real values).
 */
export interface LegendTarget {
  readonly field: string;
  readonly values: ReadonlyMap<string, unknown>;
}

/**
 * A chart whose cross-filtered re-query aggregates in SQL: `query` shapes
 * the coordinator's re-query (aggregate rows, not the fence's raw rows) and
 * `model` projects those rows into the same model the raw-row `model`
 * builds from the registry's unfiltered fence.
 */
export interface ChartAggregate<M> {
  readonly query: QueryShape;
  readonly model: (rows: readonly Row[]) => M;
}

/**
 * The axis a chart's interval brush predicates, supplied per chart kind:
 * `value`/`time` axes convert `coordRange` directly (time epochs wrap to
 * `Date`), a `category` axis maps covered indexes through `domain` into a
 * value list, and the histogram's `bins` axis maps them to the bin-edge
 * window of the measured column.
 */
export type BrushAxis =
  | { readonly kind: "value" | "time"; readonly field: string }
  | {
      readonly kind: "category";
      readonly field: string;
      readonly domain: readonly unknown[];
    }
  | {
      readonly kind: "bins";
      readonly field: string;
      readonly bins: readonly HistogramBin[];
    };

/**
 * The echarts events `EChart` subscribes on the live instance — the
 * selection-gesture wiring a `select="crossfilter"` chart declares.
 * `optionApplied` runs after every `setOption` (mount included) so a brush
 * interactor can re-arm the cursor and restore its areas across repaints.
 */
export interface EChartEvents {
  readonly click?: ChartClickHandler;
  readonly brushSelected?: ChartBrushSelectedHandler;
  readonly brushEnd?: ChartBrushEndHandler;
  readonly legendSelectChanged?: ChartLegendSelectHandler;
  readonly optionApplied?: (instance: EChartsType) => void;
}

/**
 * The chart host node carries the live instance so browser tests can read
 * `getOption()`/`convertToPixel` — the same hook evidence exposes on its
 * wrapper element.
 */
export type EChartHostElement = HTMLDivElement & {
  echartsInstance?: EChartsType;
};

/**
 * Every colour a chart paints, resolved from the theme tokens in
 * `src/web/src/styles.css` for one mode. The canvas cannot inherit CSS, so
 * the values are read back and handed to the engine (ADR-0014).
 */
export interface ChartTokens {
  readonly foreground: string;
  readonly mutedForeground: string;
  /** Axis lines and ticks. */
  readonly axis: string;
  /** Split lines and heatmap cell borders. */
  readonly border: string;
  /** The page surface behind the chart — a light ramp's zero end. */
  readonly background: string;
  /** The card surface a widget sits on — the surface a ramp's floor is measured against. */
  readonly card: string;
  readonly popover: string;
  readonly popoverBorder: string;
  /** A label inside a mark sits on the series fill, not on the page. */
  readonly labelInside: string;
  /** A rise — an up candle's body and a positive delta. */
  readonly positive: string;
  /** A fall — a down candle's body and a negative delta. */
  readonly negative: string;
  /** The categorical palette; series pick colours by index. */
  readonly series: readonly string[];
  /**
   * The heatmap ramp a widget without its own `colorScale` draws — one stop
   * ramps from `background` to it, two or more are the ramp as written.
   */
  readonly scale: readonly string[];
  /** The body font stack every chart text draws in. */
  readonly fontFamily: string;
}

/** Looks up one custom property (`--border`) and returns its value. */
export type ReadToken = (name: string) => string;

/** The three cartesian chart kinds this family ships. */
export type SeriesChartType = "bar" | "line" | "area";

/** ECharts x-axis type chosen by `inferXType` from the x cell values. */
export type XAxisKind = "category" | "value" | "time";

/**
 * One time-axis label as the engine laid it out: the tick (epoch ms) it
 * names, its centre's pixel x, and its painted width in px.
 */
export interface PlacedTimeLabel {
  readonly tick: number;
  readonly x: number;
  readonly width: number;
}

/**
 * One plotted point: `[x, y]` where `y` is the value ECharts draws (null =
 * a gap — the series has no value at this x). `toPercentageStack` appends a
 * third slot, `[x, fraction, rawY]`, so a `"100%"` tooltip can read the
 * un-normalized value off the data item itself.
 */
export type SeriesPoint = readonly [
  x: unknown,
  y: number | null,
  rawY?: number | null,
];

/** One named series of domain-aligned points, ready for `to-option`. */
export interface ChartSeries {
  readonly name: string;
  readonly data: readonly SeriesPoint[];
}

/**
 * The column bindings a series chart resolves against result rows. A
 * `stacked` spec draws a series with no row at an x as 0 instead of a gap:
 * ECharts stacks a null as no base, which punches a hole through every
 * layer above it.
 */
export interface SeriesSpec {
  readonly x: string;
  readonly y: string | readonly string[];
  readonly series?: string;
  readonly stacked?: StackedMode;
}

/**
 * The rows→series transform output: `xDomain` is every normalized x in
 * first-appearance order (SQL `order by` owns sorting); every `ChartSeries`
 * emits exactly one point per domain entry so stacked series line up.
 */
export interface SeriesModel {
  readonly xDomain: readonly unknown[];
  readonly xType: XAxisKind;
  readonly series: readonly ChartSeries[];
  /** Legend name → raw `series`-column cell; present iff `series` is bound. */
  readonly seriesValues?: ReadonlyMap<string, unknown>;
}

/**
 * The `stacked` prop value: `true` piles series on one stack; `"100%"`
 * normalizes each x to a share of its total (the model arrives
 * pre-normalized, raw values kept for tooltips); `false`/unset keeps the
 * series side by side.
 */
export type StackedMode = boolean | "100%";

/**
 * The shared prop surface of `<BarChart>`/`<LineChart>`/`<AreaChart>`:
 * `data` names a ```sql fence on the same page; `x`/`y`/`series` name result
 * columns (the fence owns the SQL — these are never expressions); `y`
 * accepts one column or an array, each array entry becoming a series.
 * `xFmt`/`yFmt`/`labelsFmt` are `formatValue` preset codes applied to the
 * axis ticks, tooltip and point labels; `color` repaints every series with
 * one palette, `seriesColors` overrides per series name. `legend` forces
 * the legend on or off — unset, it appears once the chart has more than
 * one series. `height` sizes the chart host and its state boxes in px.
 * `renderer` selects the echarts backend — canvas in the app, `svg` under
 * jsdom (no canvas 2d); tests and stories pass it explicitly. `filters`
 * names the page filters whose predicates wrap the fence's query — a lone
 * id or a list; with no filter contributing, the registry's unfiltered
 * result shows. `select="crossfilter"` publishes the chart's selection
 * gestures as clauses into the interacted field's selection — mark clicks
 * predicate `x` — so every widget declaring that field in `filters`
 * re-queries while the chart skips its own clause (ADR-0004). `title` and
 * `subtitle` render as text above the plot — the title names the chart's
 * figure, the muted subtitle carries context such as the unit.
 */
export interface SeriesChartProps {
  readonly data: string;
  /** `<ReferenceLine>`/`<ReferenceArea>`/`<ReferencePoint>` marks to draw. */
  readonly children?: ReactNode;
  readonly x: string;
  readonly y: string | readonly string[];
  readonly series?: string;
  readonly filters?: FilterIds;
  readonly select?: "crossfilter";
  readonly stacked?: StackedMode;
  readonly labels?: boolean;
  readonly labelsFmt?: string;
  readonly color?: string;
  readonly seriesColors?: Readonly<Record<string, string>>;
  readonly xFmt?: string;
  readonly yFmt?: string;
  readonly title?: string;
  readonly subtitle?: string;
  readonly xTitle?: string;
  readonly yTitle?: string;
  readonly legend?: boolean;
  readonly height?: number;
  readonly renderer?: ChartRenderer;
}

/**
 * `SeriesChart`'s own props — the shared tag surface plus the chart kind the
 * `BarChart`/`LineChart`/`AreaChart` wrappers fix for their callers.
 */
export interface SeriesChartWidgetProps extends SeriesChartProps {
  readonly type: SeriesChartType;
}

/**
 * One plotted scatter point: `[x, y, size?]` — sparse (no domain padding:
 * scatter has no shared-x alignment to maintain); `null` y is an undrawn
 * point, `null` size draws at zero size (evidence's semantics).
 */
export type ScatterPoint = readonly [
  x: unknown,
  y: number | null,
  size?: number | null,
];

/**
 * One named scatter series of sparse points. `y` records the source column
 * — the tooltip labels its y row by it (with a `series` split the display
 * `name` reads "<series> - <y>", which can't be parsed back reliably).
 */
export interface ScatterSeries {
  readonly name: string;
  readonly y: string;
  readonly data: readonly ScatterPoint[];
}

/**
 * The sparse scatter model: `xDomain` still feeds a `category` axis (the
 * rare string-x case); on `value`/`time` axes the tuples carry everything.
 */
export interface ScatterModel {
  readonly xDomain: readonly unknown[];
  readonly xType: XAxisKind;
  readonly series: readonly ScatterSeries[];
  /** Legend name → raw `series`-column cell; present iff `series` is bound. */
  readonly seriesValues?: ReadonlyMap<string, unknown>;
}

/** The column bindings a scatter chart resolves against result rows. */
export interface ScatterSpec {
  readonly x: string;
  readonly y: string | readonly string[];
  readonly series?: string;
  readonly size?: string;
}

/**
 * The `<ScatterChart>` prop surface — the shared chart props minus `stacked`
 * (points don't stack), plus `size` naming the column that scales each
 * point and `sizeFmt` formatting it in the item tooltip.
 */
export interface ScatterChartProps extends Omit<SeriesChartProps, "stacked"> {
  readonly size?: string;
  readonly sizeFmt?: string;
}

/**
 * One dense histogram bin: a half-open `[start, end)` edge pair — except
 * the last, which closes on both ends so the column max lands inside it
 * (evidence's floor-based index overflows the max into a `binCount + 1`th
 * sliver; clamping keeps exactly `binCount` bins on the axis).
 */
export interface HistogramBin {
  readonly start: number;
  readonly end: number;
}

/** One named series' per-bin counts, aligned to `HistogramModel.bins`. */
export interface HistogramSeries {
  readonly name: string;
  readonly counts: readonly number[];
}

/**
 * The binned model: `bins` is the dense domain from min to max — interior
 * empties exist as zero-count slots so every series' `counts` aligns by
 * index — and `series` holds one entry per `series` value in
 * first-appearance order (`"Frequency"` when unbound).
 */
export interface HistogramModel {
  readonly bins: readonly HistogramBin[];
  readonly series: readonly HistogramSeries[];
  /** Legend name → raw `series`-column cell; present iff `series` is bound. */
  readonly seriesValues?: ReadonlyMap<string, unknown>;
}

/** The column bindings a histogram resolves against result rows. */
export interface HistogramSpec {
  readonly value: string;
  readonly series?: string;
  readonly binCount?: number;
  readonly binWidth?: number;
}

/**
 * The bin geometry rule a `HistogramSpec` resolves to: a usable `binWidth`
 * wins, else a usable `binCount`, else neither (the rice rule). Both the
 * client-side binning and the SQL binning read the same rule.
 */
export interface BinRule {
  readonly binWidth?: number;
  readonly binCount?: number;
}

/**
 * The `<Histogram>` prop surface — the shared chart props minus `x`/`y`
 * (the binned `value` column stands in for both) and `stacked` (histogram
 * series always stack), plus `binCount`/`binWidth` steering the binning
 * (`binWidth` wins when both are set) and `valueFmt` formatting the value
 * axis and the tooltip's bin range. `yFmt`/`labelsFmt` format the counts; `xTitle`/`yTitle` name the
 * axes (`yTitle` defaults to `"Frequency"`).
 */
export interface HistogramChartProps extends Omit<
  SeriesChartProps,
  "x" | "y" | "xFmt" | "stacked"
> {
  readonly value: string;
  readonly binCount?: number;
  readonly binWidth?: number;
  readonly valueFmt?: string;
}

/**
 * One heatmap cell: `[xIndex, yIndex, value]` — the indexes address the
 * model's category domains, `value` feeds the `visualMap` scale. Only
 * observed cells exist; an unobserved (x,y) pair leaves a blank cell.
 */
export type HeatmapCell = readonly [
  xIndex: number,
  yIndex: number,
  value: number,
];

/**
 * The heatmap model: `xDomain`/`yDomain` hold every distinct x/y cell in
 * first-appearance order (SQL `order by` owns sorting) as the raw cell
 * values — stringification happens only at axis-data assembly so `xFmt`/
 * `yFmt` can still format `Date`s and numbers. `cells` is one `[xi,yi,v]`
 * tuple per observed row, sorted by y index ascending; duplicate (x,y)
 * pairs pass through (echarts last-wins — the fence's `group by` owns
 * dedup). `min`/`max` span the observed values for `visualMap`.
 */
export interface HeatmapModel {
  readonly xDomain: readonly unknown[];
  readonly yDomain: readonly unknown[];
  readonly cells: readonly HeatmapCell[];
  readonly min: number;
  readonly max: number;
}

/** The column bindings a heatmap resolves against result rows. */
export interface HeatmapSpec {
  readonly x: string;
  readonly y: string;
  readonly value: string;
}

/**
 * The `<Heatmap>` prop surface — the shared chart props minus `series`/
 * `stacked`/`color`/`seriesColors` (one heatmap series, no categorical
 * palette; `legend` toggles the `visualMap` strip), plus `y` narrowed to a
 * single category column, `value` naming the measured column, `valueFmt`
 * formatting cells/`visualMap` ends and `colorScale` the `inRange` ramp —
 * one color expands to `[surface, color]` per theme mode, two or more pass
 * through verbatim. `xFmt`/`yFmt` format the category labels. No `select`:
 * a cell would predicate two fields (x and y) while a chart's crossfilter
 * clause predicates one, so the heatmap publishes no selection gesture.
 */
export interface HeatmapChartProps extends Omit<
  SeriesChartProps,
  "y" | "series" | "stacked" | "color" | "seriesColors" | "select"
> {
  readonly y: string;
  readonly value: string;
  readonly valueFmt?: string;
  readonly colorScale?: string | readonly string[];
}

/**
 * One calendar cell: its UTC day key — `YYYY-MM-DD`, the spelling echarts'
 * calendar coordinate reads — and the measure that colours it.
 */
export interface CalendarDay {
  readonly day: string;
  readonly value: number;
}

/**
 * The calendar model: one day per observed date, strictly ascending and
 * unique, the distinct years the days fall in (one `calendar` coordinate
 * per year), and the value span the colour strip reads. A blank day is a
 * day the fence never returned — the grid draws no cell there.
 */
export interface CalendarModel {
  readonly years: readonly number[];
  readonly days: readonly CalendarDay[];
  readonly min: number;
  readonly max: number;
}

/** The column bindings a calendar resolves against result rows. */
export interface CalendarSpec {
  readonly date: string;
  readonly value: string;
}

/**
 * `<CalendarHeatmap>`'s prop surface — the shared chart props minus the
 * bindings a calendar has no use for (two axes, series, stack, the colour
 * palette, value labels, axis names and the category formats), plus `date`
 * and `value` naming the result columns and `colorScale` steering the
 * `visualMap` ramp. No `select`: a calendar cell publishes no gesture, and
 * the model carries the ISO day rather than the fence's raw date cell.
 */
export interface CalendarHeatmapProps extends Omit<
  SeriesChartProps,
  | "x"
  | "y"
  | "series"
  | "stacked"
  | "color"
  | "seriesColors"
  | "select"
  | "xFmt"
  | "yFmt"
  | "xTitle"
  | "yTitle"
  | "labels"
  | "labelsFmt"
> {
  readonly date: string;
  readonly value: string;
  readonly valueFmt?: string;
  readonly colorScale?: string | readonly string[];
}

/**
 * One map region: the name a GeoJSON feature carries — the cell the fence
 * returns in `id`'s column — and the measure that colours it.
 */
export interface MapRegion {
  readonly id: string;
  readonly value: number;
}

/**
 * The choropleth model: one region per matched row (a row whose id no
 * feature names draws nothing), in the fence's row order, and the value span
 * the colour strip reads. A region the fence returns twice keeps its last
 * row, as a calendar's repeated day does.
 */
export interface MapAreaModel {
  readonly kind: "area";
  readonly regions: readonly MapRegion[];
  readonly min: number;
  readonly max: number;
}

/**
 * One located point: `lon`/`lat` place it on the geography — both inside the
 * projection's bounds — and `value` colours it when the page binds one.
 */
export interface MapPoint {
  readonly lon: number;
  readonly lat: number;
  readonly value: number | null;
}

/**
 * The point model: one point per row with a usable coordinate, in the
 * fence's row order. `min`/`max` span the bound `value` column and are null
 * when it is unbound or nothing draws.
 */
export interface MapPointsModel {
  readonly kind: "points";
  readonly points: readonly MapPoint[];
  readonly min: number | null;
  readonly max: number | null;
}

/**
 * The two shapes one `<Map>` draws — discriminated so an option builder
 * narrows to the model it was given instead of re-reading the tag's props.
 */
export type MapModel = MapAreaModel | MapPointsModel;

/** The bindings a choropleth resolves against result rows. */
export interface MapAreaSpec {
  readonly id: string;
  readonly value: string;
}

/** The bindings a point layer resolves against result rows. */
export interface MapPointsSpec {
  readonly lat: string;
  readonly lon: string;
  readonly value?: string;
}

/**
 * `<Map>`'s prop surface: the shapes from `geojson`, the regions from an
 * `id` + `value` pair, the points from `lat` + `lon` (with an optional
 * `value` colour). It is the first chart tag that binds a second data
 * source — a shape document beside the fence — so `loader` is its network
 * seam and the default reads the file.
 */
export interface MapProps extends Omit<
  SeriesChartProps,
  | "x"
  | "y"
  | "series"
  | "stacked"
  | "color"
  | "seriesColors"
  | "labels"
  | "labelsFmt"
  | "xFmt"
  | "yFmt"
  | "xTitle"
  | "yTitle"
  | "children"
> {
  /** Project-relative GeoJSON path, e.g. `data/world-countries.geojson`. */
  readonly geojson: string;
  /** The GeoJSON property a region row matches (default `name`). */
  readonly feature?: string;
  /** Choropleth: the result column whose cells the features name. */
  readonly id?: string;
  /** Choropleth: the numeric column that colours each region. */
  readonly value?: string;
  /** Points: the numeric latitude column. */
  readonly lat?: string;
  /** Points: the numeric longitude column. */
  readonly lon?: string;
  readonly valueFmt?: string;
  readonly colorScale?: string | readonly string[];
  /** Initial zoom of a roamable map, in echarts scale (1 fits the shapes). */
  readonly zoom?: number;
  /** Let the wheel zoom and a drag pan. Off by default so the page scrolls. */
  readonly roam?: boolean;
  /** Replaces the network read of `geojson` — stories and tests pass a fake. */
  readonly loader?: MapLoader;
}

/**
 * One category's share of a whole — a pie slice or one funnel stage.
 * `name` is the category's display key (`String(category)`, the legend
 * name); `category` keeps the raw cell so a published clause predicates the
 * real value — a `Date` or a number, not its string form.
 */
export interface CategoryShare {
  readonly name: string;
  readonly category: unknown;
  readonly value: number;
}

/**
 * The category → measure projection both the pie and the funnel draw:
 * `shares` keeps the query's row order (its `order by` is the sort, and a
 * funnel's stage sequence depends on it), `total` is what a pie's share
 * reads against, and `categoryValues` maps each legend name back to its raw
 * category cell so a legend toggle never re-derives the stringification.
 * Duplicate categories pass through as separate shares — the fence's
 * `group by` owns aggregation.
 */
export interface CategorySharesModel {
  readonly shares: readonly CategoryShare[];
  readonly total: number;
  readonly categoryValues: ReadonlyMap<string, unknown>;
}

/** The column bindings a share chart resolves against result rows. */
export interface CategorySharesSpec {
  readonly category: string;
  readonly value: string;
}

/**
 * One treemap group: every retained leaf of one `group` cell. `value` is the
 * exact sum of its `children` — the area ECharts draws for the parent band —
 * and `children` keep the query's row order.
 */
export interface TreemapGroup {
  readonly name: string;
  readonly value: number;
  readonly children: readonly CategoryShare[];
}

/**
 * A treemap with no `group` bound: one level of rectangles, the same leaves
 * a pie draws as slices, in the query's order. `total` is what each
 * rectangle's tooltip reads its share against.
 */
export interface FlatTreemapModel {
  readonly kind: "flat";
  readonly leaves: readonly CategoryShare[];
  readonly total: number;
}

/**
 * A treemap with a `group` bound: one parent band per first-appearing group
 * cell, each sized by the sum of its children. `total` spans every leaf, so
 * a child's share of the page reads the same in both shapes.
 */
export interface GroupedTreemapModel {
  readonly kind: "grouped";
  readonly groups: readonly TreemapGroup[];
  readonly total: number;
}

/**
 * The one-level tree a treemap draws — discriminated on `kind` so an option
 * builder narrows to the shape it was given instead of re-reading the spec,
 * and a deeper hierarchy later is a new variant rather than a nullable field.
 */
export type TreemapModel = FlatTreemapModel | GroupedTreemapModel;

/**
 * The column bindings a treemap resolves against result rows: `category`
 * names each rectangle, `value` its area, and the optional `group` the one
 * parent level above it.
 */
export interface TreemapSpec {
  readonly category: string;
  readonly value: string;
  readonly group?: string;
}

/**
 * One sankey flow: the source and target node names and the measured flow
 * between them. Both endpoints are already node names (`String(cell)`), so
 * each addresses `SankeyModel.nodes` directly.
 */
export interface SankeyLink {
  readonly source: string;
  readonly target: string;
  readonly value: number;
}

/**
 * The flow graph a sankey draws. `nodes` holds every retained row's source
 * and target in first-appearance order — each row's source registered before
 * its target — with one entry per distinct name; `links` holds one link per
 * retained row in the query's order. Duplicate source/target pairs pass
 * through as separate links: the fence's `group by` owns aggregation.
 */
export interface SankeyModel {
  readonly nodes: readonly string[];
  readonly links: readonly SankeyLink[];
}

/** The column bindings a sankey resolves against result rows. */
export interface SankeySpec {
  readonly source: string;
  readonly target: string;
  readonly value: string;
}

/**
 * The tag surface both share charts declare: `data` names a ```sql fence on
 * the same page, `category`/`value` name result columns (the fence owns the
 * SQL — these are never expressions; a pie's slices and a funnel's stages
 * are the same category → non-negative measure projection). `seriesColors`
 * repaints named slices/stages, the rest fall through to the theme palette;
 * `valueFmt` is a `formatValue` preset for the tooltip and the funnel's
 * stage labels. `legend` defaults per kind (pie on, funnel off). No `color`:
 * one paint for every slice would flatten the categories the chart exists
 * to distinguish — `seriesColors` names the slices that need a colour.
 */
export interface CategoryShareChartProps {
  readonly data: string;
  readonly category: string;
  readonly value: string;
  readonly filters?: FilterIds;
  readonly select?: "crossfilter";
  readonly seriesColors?: Readonly<Record<string, string>>;
  readonly valueFmt?: string;
  readonly title?: string;
  readonly subtitle?: string;
  readonly legend?: boolean;
  readonly height?: number;
  readonly renderer?: ChartRenderer;
}

/**
 * `<PieChart>`'s prop surface: the shared share-chart bag plus
 * `innerRadius`, the donut hole's radius in px (`0`/unset draws a full
 * pie). A negative value clamps to `0`.
 */
export interface PieChartProps extends CategoryShareChartProps {
  readonly innerRadius?: number;
}

/**
 * `<FunnelChart>`'s prop surface — the shared share-chart bag unchanged; a
 * funnel has no hole, so it adds no prop of its own.
 */
export type FunnelChartProps = CategoryShareChartProps;

/**
 * `<Treemap>`'s prop surface: the category → measure bindings plus the one
 * optional parent level (`group`) and `labels`, which prints a rectangle's
 * formatted measure under its name. No `select`: a rectangle carries a
 * category name, not the tuple point the pointer selection predicates, so
 * the chart is narrowed by `filters` only.
 */
export interface TreemapChartProps {
  readonly data: string;
  readonly category: string;
  readonly value: string;
  readonly group?: string;
  readonly filters?: FilterIds;
  readonly seriesColors?: Readonly<Record<string, string>>;
  readonly valueFmt?: string;
  readonly labels?: boolean;
  readonly title?: string;
  readonly subtitle?: string;
  readonly height?: number;
  readonly renderer?: ChartRenderer;
}

/**
 * `<SankeyChart>`'s prop surface: the flow's two endpoint columns and its
 * measure. Link labels are always on — a flow chart without its widths
 * cannot be read — and, as with a treemap, the chart is narrowed by
 * `filters` only.
 */
export interface SankeyChartProps {
  readonly data: string;
  readonly source: string;
  readonly target: string;
  readonly value: string;
  readonly filters?: FilterIds;
  readonly seriesColors?: Readonly<Record<string, string>>;
  readonly valueFmt?: string;
  readonly title?: string;
  readonly subtitle?: string;
  readonly height?: number;
  readonly renderer?: ChartRenderer;
}

/**
 * One radius shape: `values` is index-aligned with `RadialModel.categories`,
 * so a radar polygon has a vertex at every indicator and a polar series one
 * bar per angle. `name` is the series cell's display key (`String(cell)`, or
 * `"Unknown"` for a null cell) — the legend name.
 */
export interface RadialSeries {
  readonly name: string;
  readonly values: readonly number[];
}

/**
 * The single category × series matrix both radial charts draw: `categories`
 * holds every distinct category cell in first-appearance order (SQL `order
 * by` owns sorting) as the raw cell values, and `series` holds one entry per
 * first-appearing series cell in row order. One cell per (category, series)
 * pair, the last row winning — the fence's `group by` owns aggregation, so
 * the chart never sums. A cell that is missing, non-numeric or negative
 * reads `0`: a radius has no negative direction, and a radar polygon needs a
 * vertex at every indicator.
 */
export interface RadialModel {
  readonly categories: readonly unknown[];
  readonly series: readonly RadialSeries[];
}

/** The column bindings a radial chart resolves against result rows. */
export interface RadialSpec {
  readonly category: string;
  readonly value: string;
  readonly series?: string;
}

/**
 * `<RadarChart>`'s and `<PolarChart>`'s shared prop surface: the category ×
 * series bindings plus the card chrome every chart carries. `legend` is
 * unset in the common case — a radial chart shows it exactly when `series`
 * is bound, because an unbound chart has one shape and nothing to toggle.
 * Both take `select="crossfilter"` for that legend alone: a toggle publishes
 * `clauseList(series)` and the page's `filters` consumers re-query. Neither
 * wires a mark click or an interval brush — a radar click carries a series
 * and a polar bar one scalar at an angle index, not the tuple point the
 * pointer selection predicates.
 */
export interface RadialChartProps {
  readonly data: string;
  readonly category: string;
  readonly value: string;
  readonly series?: string;
  readonly filters?: FilterIds;
  readonly select?: "crossfilter";
  readonly seriesColors?: Readonly<Record<string, string>>;
  readonly valueFmt?: string;
  readonly title?: string;
  readonly subtitle?: string;
  readonly legend?: boolean;
  readonly height?: number;
  readonly renderer?: ChartRenderer;
}

/**
 * `<RadarChart>`'s prop surface: the radial bindings plus the grid's shape
 * and every polygon's fill/labels. `max` pins the one shared indicator
 * maximum that keeps polygons comparable; unset, the builder rounds the
 * largest observed value up to a clean step.
 */
export interface RadarChartProps extends RadialChartProps {
  readonly max?: number;
  readonly shape?: "polygon" | "circle";
  readonly fill?: boolean;
  readonly showValues?: boolean;
}

/**
 * `<PolarChart>`'s prop surface: the radial bindings plus the ring's
 * stacking. `stack` is unset in the common case — a series-bound chart
 * stacks its bars by default, and `stack={false}` draws them side by side,
 * so a channel's own height stays readable at every angle.
 */
export interface PolarChartProps extends RadialChartProps {
  readonly stack?: boolean;
}

/**
 * One OHLC candle for one x position. The legs stay a named record rather
 * than ECharts' `[x, open, close, low, high]` tuple: the tuple's order is a
 * silent swap (`open`↔`close` inverts every candle), so exactly one module
 * converts this record to the tuple, and a tooltip reads the record. `x` is
 * the raw result cell, a `Date` included, so the axis can choose `time`.
 * `volume` is `undefined` when the spec binds no column, the column's cell is
 * non-finite, or the row has none — the candle still draws.
 */
export interface Candle {
  readonly x: unknown;
  readonly open: number;
  readonly high: number;
  readonly low: number;
  readonly close: number;
  readonly volume?: number;
}

/**
 * The candles a candlestick chart draws, in the query's order. One candle per
 * row: a repeated x draws twice, because the fence's `group by` owns
 * aggregation. A row drops out entirely when its x is null (no axis position)
 * or any leg is not a finite number — a candle with one leg missing would lie
 * about the range, and reading the leg as `0` would invent a price.
 */
export interface CandlestickModel {
  readonly candles: readonly Candle[];
}

/** The column bindings a candlestick resolves against result rows. */
export interface CandlestickSpec {
  readonly x: string;
  readonly open: string;
  readonly high: string;
  readonly low: string;
  readonly close: string;
  readonly volume?: string;
}

/**
 * `<CandlestickChart>`'s prop surface: the OHLC bindings plus the card chrome
 * every chart carries. `volumeFmt` formats the volume band's ticks and tooltip
 * row (defaulting to whole numbers); `upColor`/`downColor` repaint the candle
 * bodies, defaulting to the page's `--positive`/`--negative` so a rise reads
 * the same here as in a table's delta.
 */
export interface CandlestickChartProps extends CandlestickSpec {
  readonly data: string;
  readonly filters?: FilterIds;
  readonly xFmt?: string;
  readonly yFmt?: string;
  readonly volumeFmt?: string;
  readonly upColor?: string;
  readonly downColor?: string;
  readonly title?: string;
  readonly subtitle?: string;
  readonly xTitle?: string;
  readonly yTitle?: string;
  readonly height?: number;
  readonly renderer?: ChartRenderer;
}

/**
 * The mark one combo measure draws. `area` is a filled line; `scatter`
 * draws its points without a connecting line.
 */
export type ComboMark = "bar" | "line" | "area" | "scatter";

/**
 * One measure a combo draws: the result column (`y`), the mark it paints,
 * the value axis it reads (`y1` unless `axis="y2"`), and the format code
 * its tooltip row and its axis ticks read. The record is named rather than
 * a positional tuple so a mark and its axis cannot silently swap.
 */
export interface ComboMeasure {
  readonly y: string;
  readonly mark: ComboMark;
  readonly axis?: "y1" | "y2";
  readonly fmt?: string;
}

/** The column bindings a combo resolves against result rows. */
export interface ComboSpec {
  readonly x: string;
  readonly measures: readonly ComboMeasure[];
}

/**
 * `<ComboChart>`'s prop surface: the shared x and the measure list plus the
 * card chrome every chart carries. There is no `y`/`series`: a combo draws
 * exactly the measures it declares, each on its own mark and axis, and it
 * groups by nothing — `measures` replaces both. `fmt` lives on the measure,
 * so a two-axis chart carries one unit per axis instead of one `yFmt` that
 * would format both. This is the one series-family chart with no `color` or
 * `seriesColors`: its marks are told apart by shape, not paint.
 */
export interface ComboChartProps extends ComboSpec {
  readonly data: string;
  /** `<ReferenceLine>`/`<ReferenceArea>`/`<ReferencePoint>` marks to draw. */
  readonly children?: ReactNode;
  readonly filters?: FilterIds;
  readonly select?: "crossfilter";
  readonly xFmt?: string;
  readonly legend?: boolean;
  readonly title?: string;
  readonly subtitle?: string;
  readonly xTitle?: string;
  readonly yTitle?: string;
  readonly y2Title?: string;
  readonly height?: number;
  readonly renderer?: ChartRenderer;
}

/**
 * How one waterfall bar relates to the running total: a rise adds to it, a
 * fall subtracts from it, and a total stands on its own from zero.
 */
export type WaterfallBarKind = "increase" | "decrease" | "total";

/**
 * One bar of a waterfall bridge, already positioned against the running
 * total. `x` is the raw result cell (the bar's label); the axis formats it,
 * so the model never carries a formatted string. `value` is the change for an
 * increase/decrease and the absolute figure for a total, while `start`/`end`
 * are the running total on either side of the bar — a total always spans
 * `0..value`. `isComputedTotal` marks the bar the chart appended itself, so a
 * tooltip can say it did not come from the query.
 */
export interface WaterfallStep {
  readonly x: unknown;
  readonly kind: WaterfallBarKind;
  readonly value: number;
  readonly start: number;
  readonly end: number;
  readonly isComputedTotal: boolean;
}

/**
 * The bars a waterfall chart draws, in the query's order. The fence owns the
 * rows and their order; this only computes the running total, and a row that
 * cannot draw honestly (no x, or a change with no finite value) is absent
 * rather than drawn as a zero.
 */
export interface WaterfallModel {
  readonly steps: readonly WaterfallStep[];
}

/**
 * The column bindings and bridge rules a waterfall resolves against result
 * rows. `barType` names a column whose `total`/`subtotal` value marks a row as
 * a total; `totals` names the same rows by their x cell's text when the query
 * has no marker column. `total` appends a closing bar (default on) labelled
 * `totalLabel` unless the last row is already a total.
 */
export interface WaterfallSpec {
  readonly x: string;
  readonly y: string;
  readonly barType?: string;
  readonly totals?: readonly string[];
  readonly total?: boolean;
  readonly totalLabel?: string;
}

/**
 * `<WaterfallChart>`'s prop surface: the bridge rules plus the card chrome
 * every chart carries. `labels` prints each bar's value at its free end
 * (default on) and asks the axis for the room a below-bar label needs;
 * `connectors` draws the guide from each bar's end to the next (default on).
 * `seriesColors` repaints the kinds by the label they read — `Increase`,
 * `Decrease`, `Total` — defaulting to `--positive`, `--negative` and the
 * first palette colour. There is no `select`: a bar spans two running
 * totals, not the `[x, y]` tuple a point click predicates.
 */
export interface WaterfallChartProps extends WaterfallSpec {
  readonly data: string;
  readonly filters?: FilterIds;
  readonly xFmt?: string;
  readonly yFmt?: string;
  readonly labels?: boolean;
  readonly connectors?: boolean;
  readonly seriesColors?: Readonly<Record<string, string>>;
  readonly title?: string;
  readonly subtitle?: string;
  readonly xTitle?: string;
  readonly yTitle?: string;
  readonly height?: number;
  readonly renderer?: ChartRenderer;
}

/** How a reference line is drawn — the flat style surface for an annotation. */
export type ReferenceLineStyle = "solid" | "dashed" | "dotted";

/**
 * One reference line authored as a `<ReferenceLine>` child of a cartesian
 * chart: exactly one of `y` (horizontal), `x` (vertical) or the sloped
 * quartet `x1`/`y1`/`x2`/`y2`. With `source` set (the tag's `data`), the
 * coordinate props name columns of that fence's rows and one line per row is
 * drawn; without it they carry the value itself.
 */
export interface ChartReferenceLineSpec {
  readonly kind: "line";
  readonly source?: string;
  readonly x?: unknown;
  readonly y?: unknown;
  readonly x1?: unknown;
  readonly y1?: unknown;
  readonly x2?: unknown;
  readonly y2?: unknown;
  readonly label?: string;
  readonly fmt?: string;
  readonly color?: string;
  readonly style?: ReferenceLineStyle;
  /** Which value axis the line reads — the right axis on a combo chart. */
  readonly axis?: "y2";
  /** Print the label's text alone, with no value beside it. */
  readonly hideValue?: boolean;
}

/**
 * One reference band: every bound given is drawn, every bound omitted
 * extends to the plot's edge, so a y-only area is a horizontal band across
 * the whole width.
 */
export interface ChartReferenceAreaSpec {
  readonly kind: "area";
  readonly source?: string;
  readonly xMin?: unknown;
  readonly xMax?: unknown;
  readonly yMin?: unknown;
  readonly yMax?: unknown;
  readonly label?: string;
  readonly color?: string;
}

/** One reference point at a data-space `[x, y]` coordinate. */
export interface ChartReferencePointSpec {
  readonly kind: "point";
  readonly source?: string;
  readonly x?: unknown;
  readonly y?: unknown;
  readonly label?: string;
  readonly color?: string;
}

/** A reference mark a chart tag accepts as a child, before resolution. */
export type ChartReferenceSpec =
  ChartReferenceLineSpec | ChartReferenceAreaSpec | ChartReferencePointSpec;

/** The `<ReferenceLine>` tag's prop surface (the authored form of a line spec). */
export interface ReferenceLineProps {
  readonly data?: string;
  readonly x?: unknown;
  readonly y?: unknown;
  readonly x1?: unknown;
  readonly y1?: unknown;
  readonly x2?: unknown;
  readonly y2?: unknown;
  readonly label?: string;
  readonly fmt?: string;
  readonly color?: string;
  readonly style?: ReferenceLineStyle;
  readonly axis?: "y2";
  readonly hideValue?: boolean;
}

/** The `<ReferenceArea>` tag's prop surface. */
export interface ReferenceAreaProps {
  readonly data?: string;
  readonly xMin?: unknown;
  readonly xMax?: unknown;
  readonly yMin?: unknown;
  readonly yMax?: unknown;
  readonly label?: string;
  readonly color?: string;
}

/** The `<ReferencePoint>` tag's prop surface. */
export interface ReferencePointProps {
  readonly data?: string;
  readonly x?: unknown;
  readonly y?: unknown;
  readonly label?: string;
  readonly color?: string;
}
