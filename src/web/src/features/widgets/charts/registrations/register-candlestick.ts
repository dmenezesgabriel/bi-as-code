import * as echarts from "echarts/core";
import { CandlestickChart } from "echarts/charts";

// Loaded on demand by a candlestick chart's EChart host; its volume bars use
// the base BarChart family.
echarts.use([CandlestickChart]);
