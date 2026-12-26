import { withCard } from "../widgets/card/with-card";
import {
  ReferenceArea,
  ReferenceLine,
  ReferencePoint,
} from "../widgets/charts/reference-tags";
import { lazyChart } from "./lazy-chart";
import { ButtonGroup } from "../widgets/inputs/button-group";
import { DateRange } from "../widgets/inputs/date-range";
import { DimensionGrid } from "../widgets/inputs/dimension-grid";
import { Dropdown } from "../widgets/inputs/dropdown";
import { FilterBar } from "../widgets/inputs/filter-bar";
import { MultiSelect } from "../widgets/inputs/multi-select";
import { Search } from "../widgets/inputs/search";
import { Slider } from "../widgets/inputs/slider";
import { TextInput } from "../widgets/inputs/text-input";
import { Toggle } from "../widgets/inputs/toggle";
import { Conditional } from "../widgets/logic/conditional";
import { Else } from "../widgets/logic/else-branches";
import { ElseIf, If } from "../widgets/logic/if";
import { Repeat } from "../widgets/logic/repeat";
import { Accordion, AccordionItem } from "../widgets/markdown/accordion";
import { Callout } from "../widgets/markdown/callout";
import { Details } from "../widgets/markdown/details";
import { LineBreak } from "../widgets/markdown/line-break";
import { Note } from "../widgets/markdown/note";
import { PageBreak } from "../widgets/markdown/page-break";
import { PrintGroup } from "../widgets/markdown/print-group";
import { Row } from "../widgets/markdown/row";
import { Stack } from "../widgets/markdown/stack";
import { Tab, Tabs } from "../widgets/markdown/tabs";
import { Column } from "../widgets/table/column";
import { Table } from "../widgets/table/table";
import { TableFilter } from "../widgets/table/table-filter";
import { BigValue } from "../widgets/value/big-value";
import { Delta } from "../widgets/value/delta";
import { Sparkline } from "../widgets/value/sparkline-widget";
import { Value } from "../widgets/value/value";
import {
  ProseBlockquote,
  ProseH1,
  ProseH2,
  ProseH3,
  ProseH4,
  ProseH5,
  ProseH6,
  ProseImage,
  ProseLink,
  ProseOrderedList,
  ProseParagraph,
  ProseTable,
  ProseTd,
  ProseTh,
  ProseUnorderedList,
} from "./prose-elements";
import { SqlBlockPre } from "./sql-block";
import type { MdxComponentMap } from "./types";

/**
 * MDX element overrides. `h1`–`h6` and `p` give markdown text the page type
 * scale; `ul`, `ol` and `blockquote` stop at the same reading measure;
 * `table`, `th` and `td` pad and rule GFM tables; `a` styles links and routes
 * absolute-path ones through the client router so page-to-page navigation
 * never reloads the SPA; `pre` sets a fence on its page surface and pairs
 * named sql fences with their query results, the tokens having been emitted
 * by the compile step; the widgets (`Table` with its `Column` carrier,
 * `BigValue`, `Value`, `Delta`, `Sparkline`, `BarChart`, `LineChart`,
 * `AreaChart`, `ScatterChart`, `Histogram`, `Heatmap`, `CalendarHeatmap`,
 * `PieChart`, `FunnelChart`, `Treemap`, `SankeyChart`, `RadarChart`,
 * `PolarChart`, `CandlestickChart`) resolve `data` against that same
 * registry; the input widgets (`Dropdown`, `MultiSelect`, `Slider`,
 * `ButtonGroup`, `TextInput`, `Search`, `Toggle`, `DateRange`) write the page
 * filters those consumers declare, and `FilterBar` is their presentational
 * sticky container; the markdown widgets (`Callout`, `Note`, `LineBreak`,
 * `Details`, `Tabs`, `Tab`, `Accordion`, `AccordionItem`, `Row`, `Stack`,
 * `PageBreak`, `PrintGroup`) render prose chrome and paper control, and the
 * logic blocks (`Conditional` with `If`/`ElseIf`/`Else`) branch a section on a
 * fence's row count or a filter's value, while `Repeat` repeats a section once
 * per distinct value of a column. The charts, `Table` and `BigValue` are
 * wrapped once in `withCard`, so a page with `cards` on puts each on its own
 * card without remounting it.
 *
 * It lives in its own module rather than beside the page renderer for two
 * reasons: the map is the thing `@contract/page-tags` is typed against, so a
 * test reads it directly, and a module that exports only the map keeps the
 * Fast Refresh rule — files exporting components export only components.
 */
export const mdxComponents: MdxComponentMap = {
  h1: ProseH1,
  h2: ProseH2,
  h3: ProseH3,
  h4: ProseH4,
  h5: ProseH5,
  h6: ProseH6,
  p: ProseParagraph,
  ul: ProseUnorderedList,
  ol: ProseOrderedList,
  blockquote: ProseBlockquote,
  table: ProseTable,
  th: ProseTh,
  td: ProseTd,
  a: ProseLink,
  img: ProseImage,
  pre: SqlBlockPre,
  Table: withCard(Table),
  TableFilter,
  Column,
  BigValue: withCard(BigValue),
  Value,
  Delta,
  Sparkline,
  BarChart: withCard(
    lazyChart(() =>
      import("../widgets/charts/bar-chart").then((mod) => mod.BarChart),
    ),
  ),
  CandlestickChart: withCard(
    lazyChart(() =>
      import("../widgets/charts/candlestick-chart").then(
        (mod) => mod.CandlestickChart,
      ),
    ),
  ),
  ComboChart: withCard(
    lazyChart(() =>
      import("../widgets/charts/combo-chart").then((mod) => mod.ComboChart),
    ),
  ),
  LineChart: withCard(
    lazyChart(() =>
      import("../widgets/charts/line-chart").then((mod) => mod.LineChart),
    ),
  ),
  ReferenceLine,
  ReferenceArea,
  ReferencePoint,
  AreaChart: withCard(
    lazyChart(() =>
      import("../widgets/charts/area-chart").then((mod) => mod.AreaChart),
    ),
  ),
  ScatterChart: withCard(
    lazyChart(() =>
      import("../widgets/charts/scatter-chart").then((mod) => mod.ScatterChart),
    ),
  ),
  Histogram: withCard(
    lazyChart(() =>
      import("../widgets/charts/histogram-chart").then((mod) => mod.Histogram),
    ),
  ),
  Heatmap: withCard(
    lazyChart(() =>
      import("../widgets/charts/heatmap-chart").then((mod) => mod.Heatmap),
    ),
  ),
  Map: withCard(
    lazyChart(() =>
      import("../widgets/charts/map").then((mod) => mod.MapWidget),
    ),
  ),
  CalendarHeatmap: withCard(
    lazyChart(() =>
      import("../widgets/charts/calendar-heatmap").then(
        (mod) => mod.CalendarHeatmap,
      ),
    ),
  ),
  PieChart: withCard(
    lazyChart(() =>
      import("../widgets/charts/pie-chart").then((mod) => mod.PieChart),
    ),
  ),
  FunnelChart: withCard(
    lazyChart(() =>
      import("../widgets/charts/funnel-chart").then((mod) => mod.FunnelChart),
    ),
  ),
  Treemap: withCard(
    lazyChart(() =>
      import("../widgets/charts/treemap").then((mod) => mod.Treemap),
    ),
  ),
  SankeyChart: withCard(
    lazyChart(() =>
      import("../widgets/charts/sankey-chart").then((mod) => mod.SankeyChart),
    ),
  ),
  RadarChart: withCard(
    lazyChart(() =>
      import("../widgets/charts/radar-chart").then((mod) => mod.RadarChart),
    ),
  ),
  PolarChart: withCard(
    lazyChart(() =>
      import("../widgets/charts/polar-chart").then((mod) => mod.PolarChart),
    ),
  ),
  WaterfallChart: withCard(
    lazyChart(() =>
      import("../widgets/charts/waterfall-chart").then(
        (mod) => mod.WaterfallChart,
      ),
    ),
  ),
  Dropdown,
  MultiSelect,
  DimensionGrid,
  Slider,
  ButtonGroup,
  TextInput,
  Search,
  Toggle,
  DateRange,
  FilterBar,
  Callout,
  Note,
  LineBreak,
  PageBreak,
  PrintGroup,
  Details,
  Tabs,
  Tab,
  Accordion,
  AccordionItem,
  Row,
  Stack,
  Conditional,
  If,
  ElseIf,
  Else,
  Repeat,
};
