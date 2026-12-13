import type { ReactElement } from "react";
import { BoundChart } from "./bound-chart";
import { CALENDAR_DEFAULT_HEIGHT } from "./chart-height";
import { chartFrameProps } from "./frame-props";
import { toCalendar } from "./to-calendar";
import { toCalendarOption } from "./to-calendar-option";
import type { CalendarHeatmapProps } from "./types";
import { useChartTokens } from "./use-chart-tokens";

/**
 * The `<CalendarHeatmap>` MDX widget: daily cells bound to a named
 * ```sql fence on the same page. `date` and `value` name result columns —
 * the fence returns one row per day and orders by date. One calendar is
 * drawn per distinct year, each an equal band of `height`, with a
 * continuous `visualMap` strip as the legend (`legend={false}` hides it).
 * `colorScale` steers the ramp: one colour expands to a surface-anchored
 * gradient per theme mode, two or more pass through verbatim. Like every
 * chart it is a registry read — no query of its own; a filtered-empty fence
 * or an all-unusable date/value column renders the empty face, and a bad
 * column or fmt names it on the error face. Weeks start Sunday.
 *
 * @example
 * <CalendarHeatmap data="daily_orders" date="order_date" value="orders" />
 */
export function CalendarHeatmap({
  renderer,
  ...props
}: CalendarHeatmapProps): ReactElement {
  const tokens = useChartTokens();
  const height = props.height ?? CALENDAR_DEFAULT_HEIGHT;
  return (
    <BoundChart
      {...chartFrameProps({ ...props, height })}
      renderer={renderer}
      model={(rows) =>
        toCalendar(rows, { date: props.date, value: props.value })
      }
      isEmpty={(model) => model.days.length === 0}
      option={(model) => toCalendarOption(model, { ...props, height }, tokens)}
    />
  );
}
