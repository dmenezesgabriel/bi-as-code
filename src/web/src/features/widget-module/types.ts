import type { DuckDbService } from "../data/data-service";
import type { SqlBlock, SqlTableMap } from "../pages/types";
import type { SeriesChartProps } from "../widgets/charts/types";

/**
 * The widgets a module can export — one widget per module, the backlog
 * row's contract. Grows as more widgets become exportable.
 */
export type ExportableWidget = "BarChart";

/**
 * What the build bakes into an exported widget module and `mountWidget`
 * consumes: the widget tag's props, the named sql blocks its query depends
 * on (the build computes the transitive closure through `{{queries.*}}`),
 * the `data/…` sources those blocks register, and the page's `cards`
 * setting so the widget looks as it does on its page.
 */
export interface WidgetSpec {
  readonly widget: ExportableWidget;
  readonly props: SeriesChartProps;
  readonly sqlBlocks: readonly SqlBlock[];
  readonly sqlTables: SqlTableMap;
  readonly cards: boolean;
}

/** The colour mode the mounted widget renders in. */
export type MountMode = "light" | "dark";

/**
 * Options of `mountWidget`. `db` injects the data port — the live
 * DuckDB-WASM service by default, a fake for tests and stories. `dataBase`
 * moves the `data/…` tree beside the module (the build passes
 * `moduleDataBase()`); `mode` picks the token set the widget renders with.
 */
export interface MountOptions {
  readonly mode?: MountMode;
  readonly db?: DuckDbService;
  readonly dataBase?: string;
}

/** Stops a mount: unmounts the widget and releases its runtime. */
export type MountTeardown = () => void;
