import { Suspense, lazy, type ComponentType, type ReactElement } from "react";
import { DEFAULT_CHART_HEIGHT } from "../widgets/charts/chart-height";
import { ChartLoading } from "../widgets/charts/states";

/**
 * Wraps a chart widget's module behind a dynamic import: the chart engine
 * (echarts/zrender) and every chart option builder leave the entry graph and
 * load only on a route that actually renders a chart. Suspense reserves the
 * chart's own height with the same loading skeleton the query state uses,
 * so nothing shifts when the module arrives.
 *
 * @example
 * const BarChart = lazyChart(() => import("../widgets/charts/bar-chart").then((m) => m.BarChart));
 */
export function lazyChart<Props extends { readonly height?: number }>(
  load: () => Promise<ComponentType<Props>>,
): ComponentType<Props> {
  const Lazy = lazy(async () => ({ default: await load() }));
  function LazyChart(props: Props): ReactElement {
    return (
      <Suspense
        fallback={
          <ChartLoading height={props.height ?? DEFAULT_CHART_HEIGHT} />
        }
      >
        <Lazy {...props} />
      </Suspense>
    );
  }
  LazyChart.displayName = "LazyChart";
  return LazyChart;
}
