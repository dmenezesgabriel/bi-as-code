# Widget catalog — parity list across the 4 references

**Ephemeral.** Phase-1-scoped like [`feature-census.md`](feature-census.md). Every row is one widget a user could expect; the `Refs` column names which references implement it; `Status` maps it to a backlog slice or marks it `later`. Verified against `evidence/docs/components/*.mdx`, `evidence/core/src/user-components/tags/`, `framework/docs/inputs/*.md`, `mosaic/packages/vgplot/inputs/src/` + `plot/interactors.js`, `streamlit/lib/streamlit/elements/`.

Status vocabulary: `SL-NNN` backlog row · `later` deferred milestone · `—` not planned (would need justification).

## Data display

| Widget            | Refs                                                                                 | Status                   |
| ----------------- | ------------------------------------------------------------------------------------ | ------------------------ |
| `<Table>`         | evidence `table` · framework `Inputs.table` · streamlit `dataframe`                  | SL-004                   |
| `<BigValue>`      | evidence `big_value` · streamlit `metric`                                            | SL-005                   |
| `<Value>` inline  | evidence `value`                                                                     | SL-005                   |
| delta/comparison  | evidence `delta`/`benchmark_comparison`/`target_comparison` · streamlit metric delta | later                    |
| `<ProgressBars>`  | evidence `progress_bars` · streamlit `progress`                                      | later                    |
| `<Sparkline>`     | evidence `sparkline`                                                                 | SL-005 (inside BigValue) |
| `<DimensionGrid>` | evidence `dimension_grid`                                                            | later                    |
| `<Pivot>`         | evidence `pivot`                                                                     | SL-079                   |
| `<Download>`      | evidence `download` · streamlit `download_button`                                    | later                    |
| `<Clock>`         | evidence `clock`                                                                     | later                    |
| `<Html>`          | evidence `html` · framework inline HTML                                              | SL-008 (mdx raw html)    |

## Charts (ECharts engine — chart-type names follow evidence's docs)

| Widget              | Refs                                          | Status |
| ------------------- | --------------------------------------------- | ------ |
| `<BarChart>`        | evidence `bar_chart`/`horizontal_bar_chart`   | SL-006 |
| `<LineChart>`       | evidence `line_chart`                         | SL-006 |
| `<AreaChart>`       | evidence `area_chart`                         | SL-006 |
| `<ScatterChart>`    | evidence `scatter_chart`                      | SL-007 |
| `<Histogram>`       | evidence `histogram`                          | SL-007 |
| `<Heatmap>`         | evidence `heatmap`/`heat_grid`                | SL-007 |
| `<PieChart>`        | evidence `pie_chart`                          | SL-080 |
| `<FunnelChart>`     | evidence `funnel_chart`                       | SL-080 |
| `<SankeyChart>`     | evidence `sankey_chart`                       | SL-081 |
| `<Treemap>`         | evidence `treemap`                            | SL-081 |
| `<Candlestick>`     | evidence `candlestick`                        | SL-083 |
| `<RadarChart>`      | evidence `radar_chart`                        | SL-082 |
| `<PolarChart>`      | evidence `polar_chart`                        | SL-082 |
| `<ComboChart>`      | evidence `combo_chart`                        | SL-083 |
| `<WaterfallChart>`  | evidence `waterfall_chart`                    | SL-083 |
| `<BubbleChart>`     | evidence `bubble_chart`                       | later  |
| `<ChordChart>`      | evidence `chord_chart`                        | later  |
| `<CalendarHeatmap>` | evidence `calendar_heatmap`                   | SL-084 |
| `<Map>`             | evidence `map`/`custom_map` · streamlit `map` | later  |
| reference marks     | evidence `reference_line/area/point`          | SL-085 |
| custom spec         | evidence `custom_echart`                      | later  |

## Filter inputs

| Widget                   | Refs                                                                                                | Status                      |
| ------------------------ | --------------------------------------------------------------------------------------------------- | --------------------------- |
| `<Dropdown>`             | evidence `dropdown` · framework `Inputs.select` · mosaic `Menu` · streamlit `selectbox`             | SL-010                      |
| `<MultiSelect>` + search | evidence dropdown multi · mosaic `Search`/`Menu` · streamlit `multiselect` (search, max-selections) | SL-010                      |
| `<Slider>`               | evidence `slider` · mosaic `Slider` · streamlit `slider`/`select_slider`                            | SL-011                      |
| `<DateRange>`            | evidence `range_calendar` · streamlit `date_input`                                                  | SL-011                      |
| `<TextInput>`            | evidence `text_input` · framework `Inputs.text` · streamlit `text_input`                            | SL-011                      |
| `<ButtonGroup>`          | evidence `button_group`/`input_tabs` · streamlit `segmented_control`/`pills`                        | SL-011                      |
| `<Toggle>`               | evidence `toggle` · framework `Inputs.toggle` · streamlit `toggle`/`checkbox`                       | SL-011                      |
| `<DateGrainSelector>`    | evidence `date_grain_selector`                                                                      | later                       |
| `<ComparisonSelector>`   | evidence `comparison_selector`                                                                      | later                       |
| `<FilterBar>`            | evidence `filter_bar`                                                                               | SL-012                      |
| `<TableFilter>`          | evidence `table_filter`                                                                             | SL-077                      |
| search input             | framework `Inputs.search` · mosaic `Search`                                                         | SL-010 (inside MultiSelect) |

## Cross-filter interactions (from mosaic `interactors.js`)

| Interaction                                | Maps to clause  | Status |
| ------------------------------------------ | --------------- | ------ |
| intervalX / intervalY / intervalXY brush   | `interval`      | SL-014 |
| point click on a mark                      | `point`         | SL-014 |
| toggleX/Y/Z/color (legend/category toggle) | `list`          | SL-014 |
| nearestX/Y/XY (pointer-driven)             | `point`         | later  |
| region (rectangular lasso)                 | `interval`×2    | later  |
| highlight (hover emphasis, no filter)      | — (visual only) | later  |

## Layout & structure

| Widget           | Refs                                      | Status           |
| ---------------- | ----------------------------------------- | ---------------- |
| `<Row>`          | evidence `row` · framework `hconcat`      | SL-008           |
| `<Stack>`/`Grid` | evidence `stack` · framework `vconcat`    | SL-008           |
| `<Tabs>`         | evidence `tab`/`tabs` · streamlit `tabs`  | SL-008           |
| `<Accordion>`    | evidence `accordion`/`accordion_item`     | SL-008           |
| `<Details>`      | evidence `details` · streamlit `expander` | SL-008           |
| `<Modal>`        | evidence `modal` · streamlit `dialog`     | later            |
| `<InputTabs>`    | evidence `input_tabs`                     | later            |
| `<Repeat>`       | evidence `repeat`                         | SL-087           |
| `<If>`/`<Else>`  | evidence `if`/`else`/`else_if`            | SL-087           |
| `<Partial>`      | evidence `partial`                        | SL-088           |
| `<PageBreak>`    | evidence `page_break`                     | SL-091           |
| `<PrintGroup>`   | evidence `print_group`                    | SL-091           |
| `<LineBreak>`    | evidence `line_break`                     | SL-008 (trivial) |

## Markdown content

| Widget                 | Refs                                             | Status         |
| ---------------------- | ------------------------------------------------ | -------------- |
| `<Callout>`            | evidence `callout` · streamlit `alert`           | SL-008         |
| `<Note>`               | evidence `note`                                  | SL-008         |
| `<Commentary>`         | evidence `commentary`                            | later          |
| `<Info>`               | evidence `info`                                  | later          |
| `<Icon>`               | evidence `icon`                                  | later          |
| `<Image>`              | evidence `image` · streamlit `image`             | later          |
| `<Iframe>`             | evidence `iframe` · streamlit `iframe`           | later          |
| `<Audio>`/media        | evidence `audio` · streamlit media               | later          |
| `<File>`               | evidence `file`                                  | later          |
| `<Logo>`               | evidence `logo`                                  | later          |
| code fence + highlight | evidence `fence` · framework fenced blocks       | SL-001 (shiki) |
| ` ```sql ` block       | evidence + framework                             | SL-003         |
| `<LinkButton>`         | evidence `link_button` · streamlit `link_button` | later          |
| `<Badge>`/`chip`       | (none directly; streamlit `badge`)               | later          |

## Page chrome / app shell

| Surface           | Refs                                           | Status |
| ----------------- | ---------------------------------------------- | ------ |
| sidebar nav tree  | evidence `PageNavTree` · framework `sidebar`   | SL-002 |
| table of contents | evidence `TableOfContents` · framework `toc`   | SL-002 |
| theme light/dark  | evidence `theme` · framework `themes`          | SL-002 |
| breadcrumbs       | (framework header nav; streamlit `navigation`) | SL-002 |
| search            | framework `search`                             | later  |
| language menu     | evidence `LanguageMenuItems`                   | later  |
| period picker     | evidence `PeriodPicker`/`workflow_period`      | later  |

## Execution-model widgets (streamlit-only semantics — recorded for completeness)

| Widget                                 | Note                                                                                                                                        | Status                                              |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| form batching                          | streamlit `form` defers widget rerun until submit — our URL/selection model has no rerun loop; closest analog is a "apply filters" deferral | later, only if interaction-reference shows the need |
| `data_editor`                          | editable grid — write-back is outside BI-read model                                                                                         | —                                                   |
| `file_uploader`/`camera`/`audio_input` | upload inputs — outside Phase-1 scope                                                                                                       | later                                               |
| `chat`/feedback widgets                | conversational UX — out of scope                                                                                                            | —                                                   |
| `balloons`/`snow`                      | decorative                                                                                                                                  | —                                                   |

---

## Gaps

| Id      | Gap                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Reference                                                                                                                                                                                     | Closed by |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| GAP-100 | `<Table>` and the `display` sql fence have no way to take their rows away: no CSV serializer, no file-saving helper, no download icon (`grep -rli download src` found no export code, 2026-11-11). Closed 2026-11-12: `Download CSV` under every non-empty table, in `src/web/src/features/widgets/table/data-table.tsx` (`grep -rl 'saveCsv' src` finds 6 files: `data-table.tsx`, `save-csv.ts` and four unit tests)                                                                                                                                                                                                                                                                                                                                                                                                                                                               | evidence `core/src/user-components/tags/table/TableDownloadButton.svelte` (xlsx), streamlit `DataFrame/hooks/useDataExporter.ts` (CSV with BOM); framework and mosaic have none               | SL-070    |
| GAP-101 | The `display` sql fence's reference page and its Storybook page name the `Download CSV` button its table carries: `grep -ci download docs/pages/sql/sql-tables-and-fences.md src/web/src/features/pages/sql-block.mdx` → 2 and 2, once in the flags table's `display` row and once in `### Display` on each page, each linking to `/components/table#download`, which holds the CSV semantics. `sql-block.stories.tsx` asserts the button in `DisplayOnly` as well as `EchoAndDisplay`, so each canvas proves its own state. Closed 2026-12-07 (measured 2026-11-12)                                                                                                                                                                                                                                                                                                                 | [ADR-0006](adr/0006-component-stories-are-the-ui-validation-surface.md): a `docs/` reference page and its MDX page follow each other                                                          | SL-071    |
| GAP-102 | `table.stories.tsx` now asserts both download behaviours `docs/pages/components/table.md` documents: `Filtered` clicks the download and reads the one West row it kept, and the new `Empty` story shows `0 rows` with no table and no `Download CSV` button. Closed 2026-12-07 — `grep -c "Download CSV" src/web/src/features/widgets/table/table.stories.tsx` → 5, in `Download`, `Filtered` and `Empty` (measured 2026-11-12)                                                                                                                                                                                                                                                                                                                                                                                                                                                      | [ADR-0006](adr/0006-component-stories-are-the-ui-validation-surface.md): every meaningful state has a story                                                                                   | SL-071    |
| GAP-116 | A live `<Table>` of four or more columns is wider than its scroll container at 375 px: its right edge is cut mid-word (`Reven`) and nothing signals that the rest scrolls. Measured 2026-12-21 with `playwright-cli` on `bin/biac dev` at 375×812 — `/orders-dashboard` 4 columns, wrapper `clientWidth` 293 against `scrollWidth` 331 (38 px over; the last header's right edge 372 against the wrapper's 334), `/printable-report` 4 columns 293/331 (38 px) and 5 columns 293/402 (109 px), `/warehouse` 5 columns 327/422 (95 px), `/dimension-grid` 4 columns 327/361 (34 px). Every live table of three columns or fewer fits exactly (`/regional-orders` 3 and 2, `/quarterly-review` 3, `/weekly-orders` 3, `/` 3: `scrollWidth` = `clientWidth`), and no page scrolls sideways (page overflow 0 px on all of them), so the widget is the cause, not the page that mounts it | evidence `core/src/user-components/tags/table/Table.svelte:760` also scrolls its table inside an `overflow-auto` container and also shows no overflow cue — the gap is shared, not ours alone | — (open)  |
