import * as echarts from "echarts/core";
import { SVGRenderer } from "echarts/renderers";

// Loaded only when a chart's renderer is "svg"; the app draws canvas.
echarts.use([SVGRenderer]);
