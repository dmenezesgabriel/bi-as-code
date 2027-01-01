import type { FormatRange } from "../value/types";
import { axisValueRange } from "./value-range";
import { CALENDAR_DEFAULT_HEIGHT } from "./chart-height";
import { colorRamp } from "./chart-colour-ramp";
import {
  describeChart,
  escapeHtml,
  probeFormat,
  safeFormat,
  type TooltipParam,
} from "./to-option";
import type {
  CalendarHeatmapProps,
  CalendarModel,
  ChartOption,
  ChartTokens,
} from "./types";

/** The room the colour strip keeps at the host's foot when it is shown. */
const STRIP_HEIGHT_PX = 38;
/** The room a year label and the month labels need above a day grid. */
const YEAR_TOP_PX = 24;
/** Cell sizes: a lone year may grow, six years must still fit. */
const CELL_HEIGHT_MAX_PX = 24;
const CELL_HEIGHT_MIN_PX = 6;
const DAYS_PER_WEEK = 7;

/**
 * Assembles the `setOption` payload for a calendar model: one `calendar`
 * coordinate and one `heatmap` series per year, one band per year inside the
 * host's `height`, a continuous `visualMap` strip as the legend, and an item
 * tooltip naming the day and its value. The blank grid is transparent with
 * the token border, so it reads the same on a page and inside a card whose
 * surface differs. `tokens` supply the ramp and the border — those colours
 * must be baked into the option, not inherited from the chart theme.
 *
 * @example
 * toCalendarOption(toCalendar(rows, { date: "order_date", value: "orders" }), props, tokens)
 */
export function toCalendarOption(
  model: CalendarModel,
  props: CalendarHeatmapProps,
  tokens: ChartTokens,
): ChartOption {
  const height = props.height ?? CALENDAR_DEFAULT_HEIGHT;
  const legend = props.legend ?? true;
  const band = bandHeight(height, model.years.length, legend);
  const cell = cellHeight(band);
  const top = (index: number): number => bandTop(index, band, cell);
  // The sibling charts' default: a measure whose values are all whole prints
  // whole, so a count of orders reads as a count and a fraction keeps its
  // decimals.
  const span = axisValueRange(model.days.map((entry) => entry.value));
  probeFormat(props.valueFmt, model.days[0]?.value ?? 0);
  return {
    baseOption: {
      calendar: model.years.map((year, index) =>
        calendarConfig(year, top(index), cell, tokens, false),
      ),
      series: model.years.map((year, index) =>
        seriesConfig(model, year, index),
      ),
      visualMap: visualMapOption(model, props, tokens, legend, span),
      tooltip: {
        trigger: "item",
        formatter: (param: TooltipParam) => tooltipHtml(param, props, span),
      },
      aria: {
        enabled: true,
        label: { description: describeChart("calendar", props) },
      },
      animation: false,
    },
    // A phone-width panel holds 53 columns of cells: the month names no
    // longer fit, so they shrink to their first letter, as evidence does.
    media: [
      {
        query: { maxWidth: 400 },
        option: {
          calendar: model.years.map((year, index) =>
            calendarConfig(year, top(index), cell, tokens, true),
          ),
        },
      },
    ],
  } as ChartOption;
}

/** The height of one year's band: the host minus the strip, split evenly. */
function bandHeight(height: number, years: number, legend: boolean): number {
  const area = Math.max(0, height - (legend ? STRIP_HEIGHT_PX : 0));
  return years === 0 ? area : area / years;
}

/** The cell size that fills a band without stretching a lone year's grid. */
function cellHeight(band: number): number {
  const fits = Math.floor((band - YEAR_TOP_PX) / DAYS_PER_WEEK);
  return Math.min(CELL_HEIGHT_MAX_PX, Math.max(CELL_HEIGHT_MIN_PX, fits));
}

/**
 * The grid's `top` in one band: the label gutter, then half the slack the
 * cell cap leaves, so a year too short to fill its band sits centred rather
 * than pinned under its label.
 */
function bandTop(index: number, band: number, cell: number): number {
  const slack = Math.max(0, band - YEAR_TOP_PX - cell * DAYS_PER_WEEK);
  return index * band + YEAR_TOP_PX + slack / 2;
}

/**
 * One year's calendar coordinate: the year range, the band's position and
 * cell size, a transparent blank grid inside the token border, and the
 * month/day/year labels. `mobile` shrinks the labels to a phone's width.
 */
function calendarConfig(
  year: number,
  top: number,
  cell: number,
  tokens: ChartTokens,
  mobile: boolean,
): Record<string, unknown> {
  return {
    range: String(year),
    top,
    left: 40,
    right: 5,
    cellSize: ["auto", mobile ? Math.min(cell, 12) : cell],
    itemStyle: {
      color: "transparent",
      borderWidth: 0.5,
      borderColor: tokens.border,
    },
    splitLine: { show: true, lineStyle: { color: tokens.border } },
    monthLabel: mobile
      ? {
          show: true,
          fontSize: 10,
          color: tokens.mutedForeground,
          formatter: (param: { nameMap: string }) =>
            param.nameMap.substring(0, 1),
        }
      : { show: true, color: tokens.mutedForeground },
    dayLabel: mobile
      ? { show: true, fontSize: 10, margin: 6, color: tokens.mutedForeground }
      : { show: true, color: tokens.mutedForeground },
    yearLabel: {
      show: true,
      fontSize: mobile ? 12 : 14,
      fontWeight: 600,
      margin: 22,
      color: tokens.mutedForeground,
    },
  };
}

/** One year's `heatmap` series over its calendar coordinate. */
function seriesConfig(
  model: CalendarModel,
  year: number,
  index: number,
): Record<string, unknown> {
  return {
    type: "heatmap",
    coordinateSystem: "calendar",
    calendarIndex: index,
    data: model.days
      .filter((entry) => entry.day.startsWith(`${year}-`))
      .map((entry) => [entry.day, entry.value]),
  };
}

/**
 * The colour strip: the observed span, the ends formatted by `valueFmt` and
 * the ramp from `chart-colour-ramp.ts`. The years' bands reserve its height,
 * so it sits at the host's foot under the last grid.
 */
function visualMapOption(
  model: CalendarModel,
  props: CalendarHeatmapProps,
  tokens: ChartTokens,
  legend: boolean,
  span: FormatRange | undefined,
): Record<string, unknown> {
  return {
    show: legend,
    min: model.min,
    max: model.max,
    calculable: false,
    orient: "horizontal",
    left: "center",
    bottom: 0,
    itemWidth: 10,
    textStyle: { fontSize: 11, color: tokens.mutedForeground },
    text: [
      safeFormat(model.max, props.valueFmt, span),
      safeFormat(model.min, props.valueFmt, span),
    ],
    formatter: (value: unknown) => safeFormat(value, props.valueFmt, span),
    inRange: { color: colorRamp(props.colorScale, tokens) },
  };
}

/**
 * The item tooltip: the day as a bold header and one row naming the bound
 * measure, both escaped — cells are data.
 */
function tooltipHtml(
  param: TooltipParam,
  props: CalendarHeatmapProps,
  span: FormatRange | undefined,
): string {
  const pair = Array.isArray(param.value) ? param.value : [];
  const day = escapeHtml(pair[0]);
  const value = escapeHtml(safeFormat(pair[1], props.valueFmt, span));
  // Every value is escaped by escapeHtml before entering the HTML.
  // nosemgrep: javascript.lang.security.html-in-template-string
  return `<b>${day}</b><br/>${escapeHtml(props.value)}: ${value}`;
}
