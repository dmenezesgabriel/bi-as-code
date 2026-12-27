import { sharedLoader } from "./lazy-chart";

/**
 * One shared promise for the lazy chart-family chunk: whichever chart widget
 * mounts first starts the import, and every chart on the page awaits the
 * same request.
 *
 * @example
 * const { BarChart, LineChart } = await loadChartFamily();
 */
export const loadChartFamily = sharedLoader(() => import("./chart-family"));
