import { APP_PREBUNDLED_DEPS } from "../app-prebundled-deps.ts";

/**
 * Packages Storybook's dev server pre-bundles at every start. Left to
 * discovery, Vite finds each of them only when the first story that imports
 * it loads, re-optimizes dependencies mid-run, and answers the requests in
 * flight with `504 (Outdated Optimize Dep)`, so a story's lazy import fails
 * ("Failed to fetch dynamically imported module"). Listing them puts them in
 * the pre-bundle up front (https://vite.dev/guide/dep-pre-bundling).
 *
 * The list is the SPA's own list — `biac dev` forces the same packages, so it
 * is imported rather than copied — plus what only Storybook's stories reach.
 * `prebundled-deps.unit.test.ts` fails in both directions: a package imported
 * but not listed re-optimizes mid-sweep, and a package listed but never
 * imported is dead weight in every cold start.
 */
export const STORYBOOK_PREBUNDLED_DEPS: readonly string[] = [
  ...APP_PREBUNDLED_DEPS,
  // The editor's syntax helper imports this one directly; it is a transitive
  // of `codemirror` at runtime, but Vite optimizes the bare specifier it sees.
  "@codemirror/language",

  // Base UI ships one entry per component, and each wrap site under
  // `src/web/src/components/` re-exports its own.
  "@base-ui/react/accordion",
  "@base-ui/react/autocomplete",
  "@base-ui/react/collapsible",
  "@base-ui/react/combobox",
  "@base-ui/react/input",
  "@base-ui/react/menu",
  "@base-ui/react/popover",
  "@base-ui/react/slider",
  "@base-ui/react/switch",
  "@base-ui/react/tabs",
  "@base-ui/react/toggle",
  "@base-ui/react/toggle-group",

  // ECharts is registered per module in `src/web/src/features/widgets/charts/`.
  "echarts/charts",
  "echarts/components",
  "echarts/core",
  "echarts/features",
  "echarts/renderers",

  // `@/components/page-icon-catalog.ts` and `icons.tsx` import each icon as
  // its own `lucide-react/icons/*` module; the package root is imported for
  // types only, so it is never a runtime dependency. Vite's `include` glob
  // for a package's deep imports does not expand this one (measured: the
  // pattern stays a single unresolved entry and every icon is then
  // discovered at runtime), so each icon is named.
  "lucide-react/icons/activity",
  "lucide-react/icons/arrow-down",
  "lucide-react/icons/arrow-up",
  "lucide-react/icons/arrow-up-down",
  "lucide-react/icons/banknote",
  "lucide-react/icons/book-open",
  "lucide-react/icons/briefcase",
  "lucide-react/icons/building",
  "lucide-react/icons/calendar",
  "lucide-react/icons/chart-area",
  "lucide-react/icons/chart-bar",
  "lucide-react/icons/chart-column",
  "lucide-react/icons/chart-line",
  "lucide-react/icons/chart-pie",
  "lucide-react/icons/check",
  "lucide-react/icons/chevron-down",
  "lucide-react/icons/chevron-left",
  "lucide-react/icons/chevron-right",
  "lucide-react/icons/chevrons-left",
  "lucide-react/icons/chevrons-right",
  "lucide-react/icons/circle-help",
  "lucide-react/icons/clock",
  "lucide-react/icons/cloud",
  "lucide-react/icons/coins",
  "lucide-react/icons/columns-3",
  "lucide-react/icons/credit-card",
  "lucide-react/icons/database",
  "lucide-react/icons/dollar-sign",
  "lucide-react/icons/download",
  "lucide-react/icons/factory",
  "lucide-react/icons/file",
  "lucide-react/icons/file-text",
  "lucide-react/icons/filter",
  "lucide-react/icons/flag",
  "lucide-react/icons/folder",
  "lucide-react/icons/gauge",
  "lucide-react/icons/globe",
  "lucide-react/icons/grip-vertical",
  "lucide-react/icons/house",
  "lucide-react/icons/info",
  "lucide-react/icons/key",
  "lucide-react/icons/languages",
  "lucide-react/icons/layers",
  "lucide-react/icons/layout-dashboard",
  "lucide-react/icons/list-checks",
  "lucide-react/icons/list-filter",
  "lucide-react/icons/loader-circle",
  "lucide-react/icons/lock",
  "lucide-react/icons/mail",
  "lucide-react/icons/map",
  "lucide-react/icons/map-pin",
  "lucide-react/icons/moon",
  "lucide-react/icons/package",
  "lucide-react/icons/panel-left",
  "lucide-react/icons/percent",
  "lucide-react/icons/printer",
  "lucide-react/icons/receipt",
  "lucide-react/icons/search",
  "lucide-react/icons/server",
  "lucide-react/icons/settings",
  "lucide-react/icons/sheet",
  "lucide-react/icons/shield",
  "lucide-react/icons/shopping-cart",
  "lucide-react/icons/store",
  "lucide-react/icons/sun",
  "lucide-react/icons/table",
  "lucide-react/icons/target",
  "lucide-react/icons/trending-down",
  "lucide-react/icons/trending-up",
  "lucide-react/icons/truck",
  "lucide-react/icons/user",
  "lucide-react/icons/users",
  "lucide-react/icons/wallet",
  "lucide-react/icons/warehouse",
  "lucide-react/icons/wrench",
  "lucide-react/icons/x",

  // The class-name helpers every component loads, and the story-side helpers:
  // `storybook/test` in a play function, `@testing-library/react` in the story
  // harnesses, duckdb-wasm and apache-arrow behind the data widgets' stories.
  "clsx",
  "tailwind-merge",
  "react-dom",
  "react-dom/client",
  "@duckdb/duckdb-wasm",
  "@testing-library/react",
  "apache-arrow",
  "storybook/test",
];
