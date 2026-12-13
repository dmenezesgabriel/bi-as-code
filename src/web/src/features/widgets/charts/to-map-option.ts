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
/** The room the colour strip keeps at the host's foot: the map gives it up. */
const LEGEND_SIZE = "88%";
const LEGEND_CENTER: readonly [string, string] = ["50%", "44%"];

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
  const [layoutCenter, layoutSize] = layout(legend);
  return {
    series: [
      {
        type: "map",
        map: mapName,
        ...nameProperty(props),
        layoutCenter,
        layoutSize,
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
  const [layoutCenter, layoutSize] = layout(legend);
  return {
    geo: {
      map: mapName,
      ...nameProperty(props),
      layoutCenter,
      layoutSize,
      roam: props.roam ?? false,
      ...(props.zoom === undefined ? {} : { zoom: props.zoom }),
      label: { show: false },
      itemStyle: { areaColor: tokens.background, borderColor: tokens.border },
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
        ...(coloured ? {} : { itemStyle: { color: tokens.series[0] } }),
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
 * The map's box inside the host: a shaded map gives the colour strip the
 * foot; an unshaded one fills the whole host.
 */
function layout(legend: boolean): readonly [readonly [string, string], string] {
  return legend ? [LEGEND_CENTER, LEGEND_SIZE] : [["50%", "50%"], "100%"];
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
    text: [
      safeFormat(max, props.valueFmt, span),
      safeFormat(min, props.valueFmt, span),
    ],
    formatter: (value: unknown) => safeFormat(value, props.valueFmt, span),
    inRange: { color: colorRamp(props.colorScale, tokens) },
  };
}

/** A region's tooltip: its feature name as the header, the measure under it. */
function areaTooltip(
  param: TooltipParam,
  props: MapProps,
  span: FormatRange | undefined,
): string {
  const name = escapeHtml(param.name ?? "");
  const value = escapeHtml(safeFormat(param.value, props.valueFmt, span));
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
  if (props.value === undefined) return `<b>${header}</b>`;
  return `<b>${header}</b><br/>${escapeHtml(props.value)}: ${escapeHtml(safeFormat(value, props.valueFmt, span))}`;
}
