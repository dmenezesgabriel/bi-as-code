import * as echarts from "echarts/core";
import { HeatmapChart } from "echarts/charts";
import { VisualMapComponent } from "echarts/components";

// Loaded on demand by a heatmap's EChart host.
echarts.use([HeatmapChart, VisualMapComponent]);
