import { useMemo, type ReactElement, type ReactNode } from "react";
import { cn } from "../../../lib/cn";
import { useThemeMode } from "../../chrome/theme-mode";
import type { Row } from "../../data/types";
import type { FilterIds } from "../../filters/filter-ids";
import { useQueryResults } from "../../pages/query-registry";
import { ChartFigure } from "./chart-heading";
import { EChart } from "./echart";
import { ChartEmpty, ChartError, ChartResult } from "./states";
import { BRUSH_OPTION } from "./use-brush-select";
import type {
  BrushAxis,
  ChartAggregate,
  ChartOption,
  ChartReferenceSpec,
  ChartRenderer,
  EChartEvents,
  LegendTarget,
} from "./types";
import { useChartRows } from "./use-chart-rows";
import { useBrushSelect } from "./use-brush-select";
import { useChartReferences } from "./use-chart-references";
import { useLegendSelect } from "./use-legend-select";
import { usePointSelect } from "./use-point-select";
import { useRegionSelect } from "./use-region-select";

interface BoundChartProps<M> {
  data: string;
  /** Text above the plot, kept over every state face (`ChartFigure`). */
  title?: string;
  subtitle?: string;
  height?: number;
  filters?: FilterIds;
  renderer?: ChartRenderer;
  /**
   * `"crossfilter"`: the chart publishes its selection gestures as clauses
   * into the interacted field's selection; consumers declaring that field
   * in `filters` re-query while the chart's own clause skips it.
   */
  select?: "crossfilter";
  /** The column a mark click predicates — the `x` binding on series and scatter charts. */
  pointField?: string;
  /**
   * The column a *region* click predicates — a map's `id` binding. A map
   * datum is `{name, value}`, not an `[x, y]` tuple, so its click reads the
   * feature's name through its own interactor rather than `pointField`.
   */
  regionField?: string;
  /**
   * The reference marks the chart tag authored as children, or the misuse
   * that must replace the plot. Resolved against this page's registry (a
   * `source` fence is one the page already runs) before the option is built.
   */
  references?: readonly ChartReferenceSpec[] | Error;
  /**
   * The axis the interval brush predicates, projected from the rendered
   * model — the `x` binding on series/scatter charts, the binned `value`
   * column on histograms. Wired only under `select="crossfilter"`.
   */
  brushAxis?: (model: M) => BrushAxis | undefined;
  /**
   * The legend publish target under `select="crossfilter"` — `series`
   * bound and single-`y` charts only (legend names read "<value> - <y>"
   * under multi-`y` and can't predicate one field). A toggle publishes
   * `clauseList(field, enabled)`; native hide/show is the local emphasis.
   */
  legendTarget?: (model: M) => LegendTarget | undefined;
  model: (rows: readonly Row[]) => M;
  /**
   * The same projection over the fence's own, unfiltered rows — the names
   * the chart's palette is keyed by. A chart narrowed by `filters` draws
   * fewer rows while the colours of the names it still draws must not
   * move: the whole page reads one colour per category (a channel keeps
   * the donut's colour in the sankey, a stage keeps the funnel's colour in
   * the treemap). Omit it when the chart paints no name-dependent colour.
   */
  domainModel?: (rows: readonly Row[]) => M;
  /**
   * Aggregate the cross-filtered re-query in SQL instead of re-fetching the
   * fence's raw rows — `aggregate.model` projects those rows; the
   * registry's unfiltered rows still go through `model`.
   */
  aggregate?: ChartAggregate<M>;
  /**
   * When the projected model carries nothing to draw — e.g. a histogram of
   * an all-non-numeric column — show the empty face rather than bare axes.
   */
  isEmpty?: (model: M) => boolean;
  /**
   * Chrome that reads the drawn model and hangs under the plot — a waterfall's
   * kind key. Rendered only while a plot is drawn: the empty, loading, error
   * and unknown-name faces have no bars for a key to name, so the projection
   * that feeds it never runs there.
   */
  belowPlot?: (model: M) => ReactNode;
  option: (
    model: M,
    domain?: M,
    references?: readonly ChartReferenceSpec[],
  ) => ChartOption;
}

/**
 * The frame every registry-bound chart widget shares: resolve `data` against
 * the page's query registry, render the title above whichever face shows
 * — so a re-query never dims it — and the state face (alert / loading / empty)
 * at chart height, else project rows through `model` and paint `option`.
 * A cross-filter re-query in flight keeps the painted chart, dimmed and
 * `aria-busy`, until its rows land (ADR-0007).
 * The projection runs inside `ChartResult`'s callback so its typed errors
 * (ColumnError/FormatError) land on the chart's error face.
 * `belowPlot` hangs a chart's own key row under the plot, fed the model that
 * was drawn, so no key ever names a kind the chart is not showing.
 * `select="crossfilter"` wires the gestures the bound fields support —
 * `pointField` attaches the mark-click interactor, `brushAxis` the interval
 * brush (whose option fragment rides along, the `brush` key being what
 * makes the component model exist).
 *
 * @example
 * <BoundChart data="orders" select="crossfilter" pointField="region" brushAxis={(m) => seriesBrushAxis(m.xType, "region", m.xDomain)} model={(r) => toScatterSeries(r, spec)} option={(m) => toScatterOption(m, props, tokens)} />
 */
export function BoundChart<M>(props: BoundChartProps<M>): ReactElement {
  const { result, height, client, filtered, pending } = useChartRows(
    props.data,
    props.height,
    props.filters,
    props.aggregate?.query,
  );
  const point = usePointSelect(
    props.select === "crossfilter" ? props.pointField : undefined,
    client,
  );
  const legend = useLegendSelect(client);
  const region = useRegionSelect(props.regionField, client);
  const brush = useBrushSelect(client);
  const refs = useChartReferences(props.references);
  const rows = result?.status === "success" ? result.rows : undefined;
  // The memo keys on rows identity (plus theme mode — the projection's
  // only non-rows input: a mode flip must repaint — and the name domain,
  // whose unfiltered model decides the palette): a cross-filter
  // publish re-renders every consumer, but the publisher's own clause
  // skips it — the same `rows` must yield the same `option` reference or
  // EChart's notMerge setOption rebuilds the brush controller mid-drag
  // and the gesture dies there. Projection errors ride the {error}
  // sentinel so they rethrow inside ChartResult's own boundary, same face
  // as before.
  const mode = useThemeMode();
  // The fence's own rows: the registry runs every named block unfiltered,
  // so the names a chart colours by are one read away, never a second
  // query. A projection failure here is not the chart's to report — the
  // drawn model's own names stand in.
  const registryRows = useQueryResults()[props.data];
  const unfiltered =
    registryRows?.status === "success" ? registryRows.rows : undefined;
  /* eslint-disable react-doctor/exhaustive-deps -- the deps stay rows-based
     on purpose: each projection is a pure closure over static MDX bindings,
     fresh each render, so the rows identity (a new query result), the theme
     mode and the resolved reference marks (memoised on their own content)
     are the only real inputs. The second memo also keys on the unfiltered
     model the palette is read from. `filtered` never flips without the rows
     object changing with it: registry rows and re-query rows are distinct
     results. */
  const domain = useMemo(() => {
    if (!unfiltered || !props.domainModel) return undefined;
    try {
      return props.domainModel(unfiltered);
    } catch {
      return undefined;
    }
  }, [unfiltered]);
  const painted = useMemo(() => {
    if (!rows?.length) return undefined;
    try {
      const model =
        filtered && props.aggregate
          ? props.aggregate.model(rows)
          : props.model(rows);
      const selecting = props.select === "crossfilter";
      const axis = selecting ? props.brushAxis?.(model) : undefined;
      const legendTarget = selecting ? props.legendTarget?.(model) : undefined;
      const option = axis
        ? { ...props.option(model, domain, refs.references), ...BRUSH_OPTION }
        : props.option(model, domain, refs.references);
      return { model, axis, legendTarget, option } as const;
    } catch (error) {
      return { error } as const;
    }
  }, [rows, mode, domain, refs.references]);
  /* eslint-enable react-doctor/exhaustive-deps */
  if (refs.error !== undefined) {
    return (
      <ChartFigure title={props.title} subtitle={props.subtitle}>
        <ChartError
          name={props.data}
          message={refs.error.message}
          height={height}
        />
      </ChartFigure>
    );
  }
  return (
    <ChartFigure title={props.title} subtitle={props.subtitle}>
      <div
        aria-busy={pending || undefined}
        className={cn("transition-opacity", pending && "opacity-60")}
        data-warm-intent={
          props.select === "crossfilter" || props.filters !== undefined
            ? ""
            : undefined
        }
      >
        <ChartResult name={props.data} result={result} height={height}>
          {() => {
            if (painted === undefined) return <ChartEmpty height={height} />;
            if ("error" in painted) throw painted.error;
            const { model, axis, legendTarget, option } = painted;
            if (props.isEmpty?.(model)) return <ChartEmpty height={height} />;
            // The events bag rebuilds per render, binding the current model's
            // axis/targets — no ref, no render-phase mutation. `optionApplied`
            // composes every interactor's restore so a notMerge repaint keeps
            // the brush extent, the point dim, and the held legend toggles.
            const click = point.click ?? region.click;
            const events: EChartEvents | undefined =
              click || axis || legendTarget
                ? {
                    click,
                    ...(axis
                      ? {
                          brushSelected: (params) =>
                            brush.selected(params, axis),
                          brushEnd: (params) => brush.ended(params, axis),
                        }
                      : {}),
                    ...(legendTarget
                      ? {
                          legendSelectChanged: (params) =>
                            legend.changed(params, legendTarget),
                        }
                      : {}),
                    optionApplied: (instance) => {
                      if (axis) brush.optionApplied(instance);
                      point.optionApplied(instance);
                      region.optionApplied(instance);
                      legend.optionApplied(instance);
                    },
                  }
                : undefined;
            return (
              <>
                <EChart
                  option={option}
                  height={height}
                  renderer={props.renderer}
                  events={events}
                />
                {props.belowPlot?.(model)}
              </>
            );
          }}
        </ChartResult>
      </div>
    </ChartFigure>
  );
}
