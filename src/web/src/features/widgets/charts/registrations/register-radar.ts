import * as echarts from "echarts/core";
import { RadarChart } from "echarts/charts";
import { RadarComponent } from "echarts/components";

// Loaded on demand by a radar chart's EChart host.
echarts.use([RadarChart, RadarComponent]);
