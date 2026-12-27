import * as echarts from "echarts/core";
import { MapChart } from "echarts/charts";
import { GeoComponent, VisualMapComponent } from "echarts/components";

// Loaded on demand by a map's EChart host; its point layer uses the base
// ScatterChart family.
echarts.use([MapChart, GeoComponent, VisualMapComponent]);
