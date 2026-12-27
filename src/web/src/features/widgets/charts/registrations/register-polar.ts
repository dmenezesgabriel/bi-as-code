import * as echarts from "echarts/core";
import { PolarComponent } from "echarts/components";

// Loaded on demand by a polar chart's EChart host; its bars use the base
// BarChart family.
echarts.use([PolarComponent]);
