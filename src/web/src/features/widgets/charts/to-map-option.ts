import type { FormatRange } from "../value/types";
import { colorRamp } from "./chart-colour-ramp";
import {
  describeMap,
  escapeHtml,
  probeFormat,
  safeFormat,
  type TooltipParam,
} from "./to-option";
import { axisValueRange } from "./value-range";
import type {
  ChartOption,
  ChartTokens,
  MapModel,
  MapProps,
  MapRegion,
} from "./types";

/** The dot a point layer draws, in px — the same size at every zoom. */
const POINT_SIZE = 6;
/** The room the colour strip keeps at the host's foot, in px. */
const LEGEND_FOOT_PX = 48;
/** The breathing room the shapes keep from the host's edges, in px. */
const MAP_INSET_PX = 8;

/**
 * Assembles the `setOption` payload for either map shape: a choropleth
 * (`series-map`) or a point layer (`geo` + `scatter`), both over the map
 * `mapName` names — the shape document the widget registered. The map fills
 * the host; a colour strip (the `visualMap` legend) takes the foot when the
 * page colours by a measure and leaves it on when `legend` is false. Only
 * `roam`/`zoom` make it move: a map that swallowed the page's wheel by
 * default would be a scroll trap. Colours are baked from `tokens`, so the
 * blank regions read as the page surface and the borders as the chart
 * border, on the page and inside a card alike.
 *
 * @example
 * toMapOption(toMapArea(rows, { id: "country", value: "revenue" }, names), "data/world.geojson", props, tokens)
 */
export function toMapOption(
  model: MapModel,
  mapName: string,
  props: MapProps,
  tokens: ChartTokens,
): ChartOption {
  return model.kind === "area"
    ? areaOption(model, mapName, props, tokens)
    : pointsOption(model, mapName, props, tokens);
}

/** The choropleth: one `map` series, its regions coloured through a strip. */
function areaOption(
  model: Extract<MapModel, { kind: "area" }>,
  mapName: string,
  props: MapProps,
  tokens: ChartTokens,
): ChartOption {
  const legend = props.legend ?? true;
  const span = axisValueRange(model.regions.map((region) => region.value));
  probeFormat(props.valueFmt, model.regions[0]?.value ?? 0);
  return {
    series: [
      {
        type: "map",
        map: mapName,
        ...nameProperty(props),
        ...plotBox(legend),
        roam: props.roam ?? false,
        ...(props.zoom === undefined ? {} : { zoom: props.zoom }),
        data: model.regions.map(regionDatum),
        label: { show: false },
        itemStyle: { areaColor: tokens.background, borderColor: tokens.border },
        emphasis: {
          label: { show: true, color: tokens.foreground },
          itemStyle: { borderColor: tokens.foreground, borderWidth: 1 },
        },
        selectedMode: false,
        animation: false,
      },
    ],
    ...(legend
      ? { visualMap: mapVisualMap(model.min, model.max, props, tokens, span) }
      : {}),
    tooltip: {
      trigger: "item",
      formatter: (param: TooltipParam) => areaTooltip(param, props, span),
    },
    aria: { enabled: true, label: { description: describeMap(props) } },
    animation: false,
  } as ChartOption;
}

/** One region as echarts' map series reads it: the feature's name and its measure. */
function regionDatum(region: MapRegion): Record<string, unknown> {
  return { name: region.id, value: region.value };
}

/** The point layer: a `geo` coordinate over the shapes, dots at each coordinate. */
function pointsOption(
  model: Extract<MapModel, { kind: "points" }>,
  mapName: string,
  props: MapProps,
  tokens: ChartTokens,
): ChartOption {
  const coloured = props.value !== undefined && model.min !== null;
  const legend = (props.legend ?? true) && coloured;
  const span = coloured
    ? axisValueRange(model.points.map((point) => point.value))
    : undefined;
  probeFormat(props.valueFmt, model.points[0]?.value ?? 0);
  return {
    geo: {
      map: mapName,
      ...nameProperty(props),
      ...plotBox(legend),
      roam: props.roam ?? false,
      ...(props.zoom === undefined ? {} : { zoom: props.zoom }),
      label: { show: false },
      // The backdrop carries no data here, so its outline is what places a
      // dot on a country: the axis grey reads where the cell border that
      // suits a filled choropleth would not.
      itemStyle: { areaColor: tokens.background, borderColor: tokens.axis },
      emphasis: {
        label: { show: false },
        itemStyle: { areaColor: tokens.background },
      },
      select: { disabled: true },
    },
    series: [
      {
        type: "scatter",
        coordinateSystem: "geo",
        data: model.points.map((point) =>
          point.value === null
            ? [point.lon, point.lat]
            : [point.lon, point.lat, point.value],
        ),
        symbolSize: POINT_SIZE,
        // The dot's edge separates a 6 px disc from the shape it sits on,
        // whose fill is the page surface: without it the low end of the ramp
        // can blur into a large region.
        itemStyle: coloured
          ? { borderColor: tokens.mutedForeground, borderWidth: 0.5 }
          : { color: tokens.series[0] },
        emphasis: { focus: "self", scale: 1.6 },
        animation: false,
      },
    ],
    ...(legend
      ? {
          visualMap: {
            ...mapVisualMap(model.min!, model.max!, props, tokens, span),
            // A point's measure is the third value of its `[lon, lat, value]`
            // tuple, not the item's scalar.
            dimension: 2,
          },
        }
      : {}),
    tooltip: {
      trigger: "item",
      formatter: (param: TooltipParam) => pointsTooltip(param, props, span),
    },
    aria: { enabled: true, label: { description: describeMap(props) } },
    animation: false,
  } as ChartOption;
}

/**
 * The `nameProperty` the shapes' region names come from: absent leaves
 * echarts' own `name`, so the default document needs no prop at all.
 */
function nameProperty(props: MapProps): { readonly nameProperty?: string } {
  return props.feature === undefined ? {} : { nameProperty: props.feature };
}

/**
 * The box the shapes fill: the host's width, inset at every edge, with the
 * colour strip's foot reserved when it is shown. A rect rather than a
 * `layoutSize` percentage — echarts measures that percentage against the
 * host's shorter side, which draws a world map to a sliver of a wide chart.
 */
function plotBox(legend: boolean): Record<string, number> {
  const foot = legend ? LEGEND_FOOT_PX : MAP_INSET_PX;
  return {
    left: MAP_INSET_PX,
    right: MAP_INSET_PX,
    top: MAP_INSET_PX,
    bottom: foot,
  };
}

/**
 * The colour strip a coloured map reads: the painted span, its ends and its
 * tooltip formatted by `valueFmt`, the ramp from `chart-colour-ramp.ts`.
 */
function mapVisualMap(
  min: number,
  max: number,
  props: MapProps,
  tokens: ChartTokens,
  span: FormatRange | undefined,
): Record<string, unknown> {
  return {
    min,
    max,
    calculable: false,
    orient: "horizontal",
    left: "center",
    bottom: 0,
    itemWidth: 10,
    textStyle: { fontSize: 11, color: tokens.mutedForeground },
    text: [stripFormat(max, props, span), stripFormat(min, props, span)],
    formatter: (value: unknown) => stripFormat(value, props, span),
    inRange: { color: colorRamp(props.colorScale, tokens) },
  };
}

/**
 * A strip end or a hovered strip value, formatted by its own magnitude: the
 * ends of a scale are read one at a time, so a 38k floor beside a 1.2M
 * ceiling reads "38k", never the "0.0M" one shared unit would round it to.
 */
function stripFormat(
  value: unknown,
  props: MapProps,
  span: FormatRange | undefined,
): string {
  const magnitude =
    span !== undefined && typeof value === "number" && Number.isFinite(value)
      ? { min: value, max: value, whole: span.whole }
      : span;
  return safeFormat(value, props.valueFmt, magnitude);
}

/** A region's tooltip: its feature name as the header, the measure under it. */
function areaTooltip(
  param: TooltipParam,
  props: MapProps,
  span: FormatRange | undefined,
): string {
  const name = escapeHtml(param.name ?? "");
  const value = escapeHtml(safeFormat(param.value, props.valueFmt, span));
  // Every value is escaped by escapeHtml before entering the HTML.
  // nosemgrep: javascript.lang.security.html-in-template-string
  return `<b>${name}</b><br/>${escapeHtml(props.value ?? "")}: ${value}`;
}

/**
 * A point's tooltip: its coordinate as the header — latitude first, the way
 * a place is usually read — and the bound measure under it.
 */
function pointsTooltip(
  param: TooltipParam,
  props: MapProps,
  span: FormatRange | undefined,
): string {
  const [lon, lat, value] = Array.isArray(param.value)
    ? (param.value as readonly unknown[])
    : [undefined, undefined, undefined];
  const header = `${escapeHtml(lat)}, ${escapeHtml(lon)}`;
  // header is escaped with escapeHtml; only static tags are added.
  // nosemgrep: javascript.lang.security.html-in-template-string
  if (props.value === undefined) return `<b>${header}</b>`;
  // header and values are escaped with escapeHtml.
  // nosemgrep: javascript.lang.security.html-in-template-string
  return `<b>${header}</b><br/>${escapeHtml(props.value)}: ${escapeHtml(safeFormat(value, props.valueFmt, span))}`;
}
