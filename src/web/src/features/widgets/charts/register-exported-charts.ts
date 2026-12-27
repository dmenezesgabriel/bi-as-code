import * as echarts from "echarts/core";
import { BarChart } from "echarts/charts";
import {
  AriaComponent,
  GridComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  MarkPointComponent,
  TooltipComponent,
} from "echarts/components";
import { LabelLayout } from "echarts/features";
import { CanvasRenderer } from "echarts/renderers";

// The slim registration for exported widget modules: only the chart family
// the exportable widget list mounts (BarChart) instead of the SPA's base
// cartesian set. The SVG renderer and any other family load on demand through
// chart-registration.ts. Keep in sync with the exportable widgets in
// src/web/src/features/widget-module/mount-widget.tsx.
echarts.use([
  BarChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  MarkAreaComponent,
  MarkLineComponent,
  MarkPointComponent,
  AriaComponent,
  LabelLayout,
  CanvasRenderer,
]);
