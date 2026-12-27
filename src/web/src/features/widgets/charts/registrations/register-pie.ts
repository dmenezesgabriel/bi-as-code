import * as echarts from "echarts/core";
import { PieChart } from "echarts/charts";

// Loaded on demand by a pie chart's EChart host so a cartesian-only page does
// not fetch the pie family.
echarts.use([PieChart]);
