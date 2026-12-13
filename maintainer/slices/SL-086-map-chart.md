# SL-086 — A map chart from a geo column or a GeoJSON file

Milestone: Chart parity, remainder · State: in-progress (awaiting visual approval) · Depends on: SL-080 (share charts, `visualMap` strip) · Closes: —

## Outcome

A page draws a map from a query: `<Map>` fills the regions a GeoJSON document names with a measure, or places a dot per row at a latitude and longitude, with the same title, filter, colour-strip, empty/error faces and cross-filter click every other chart has.

## Demo

Run by the agent, in `playwright-cli` (headless), on the real app:

1. `bin/biac dev` → `http://localhost:5175/revenue-map`: two chart hosts ready, `aria-label` `map of revenue by country` and `map of orders at lat and lon`, 0 alerts, 0 px sideways scroll at 1440×900 and 375×812, light and dark. The choropleth fills the 30 countries the CSV names and leaves every other shape on the page surface; the strip reads `$38,000 → $1,204,000`.
2. `dispatchAction({type:"showTip", name:"Brazil"})` → tooltip `Brazil / revenue: $486,000` (`valueFmt="usd0"`).
3. Click Brazil (`convertToPixel({seriesIndex: 0}, [-53, -10])`) → the page's `country_revenue` `<Table filters="country">` narrows to 1 row, `Brazil`; the map keeps its own rows (Germany still painted at 442,000). A second click on Brazil clears the clause and the table returns to 10 rows per page of 30.
4. `bin/biac build` (1.59 s) + `bin/biac preview` → `/data/world-countries.geojson` answers `200` with `Content-Type: application/geo+json`; `/revenue-map` renders both maps, same aria labels, 0 alerts.
5. `bin/biac dev docs` → `/components/map`: 11 chart hosts, 0 alerts, 0 px sideways scroll (the `docs-widgets.spec.ts` sweep asserts the same at 375 px in light and dark).

## Who else implements this

| Repo      | Has it  | Entry points                                                                                                                                   | Approach in one line                                                                                                                                                                                               |
| --------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| evidence  | FULL    | `core/src/user-components/tags/map/` (`Map.svelte`, `area_layer/`, `point_layer/`, `heatmap_layer/`, `custom_map/`), `docs/components/map.mdx` | `<Map>` + layer children over deck.gl; `area_layer` joins `area_id` to a GeoJSON property, colours by `value`; built-in `us_states`/`us_counties` or `geojson_url` + `geojson_id`; `point_layer` takes `lat`/`lng` |
| framework | PARTIAL | `docs/data-loaders.md`, `docs/getting-started.md`                                                                                              | no map widget: a map is a hand-written ` ```js ` cell — `Plot.geo(...)` (Observable Plot) or Leaflet in the docs' own example                                                                                      |
| mosaic    | PARTIAL | `packages/vgplot/spec/src/spec/marks/Geo.ts`                                                                                                   | a spec-level `geo` mark for GeoJSON geometry, no map widget and no join: a choropleth is assembled by the page author                                                                                              |
| streamlit | PARTIAL | `lib/streamlit/elements/map.py`, `lib/streamlit/elements/deck_gl_json_chart.py`                                                                | `st.map` draws points only (PyDeck), `latitude`/`longitude` auto-detected from `lat`/`lon`/`latitude`/`longitude`, `color`, `size`, `zoom`, auto-fit                                                               |

**Count:** 4 of 4 ship geo; 1 of 4 ships a first-class choropleth widget joined on a region column; 3 of 4 place lat/lon points. Building the widget is parity, not invention. A column of raw GeoJSON geometry per row is present in none of them, so it is not built here.

## Implementation inventory

### evidence

| Concern                        | Files                                                                                                                                                                        |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Data model / schema            | `core/src/user-components/tags/map/schema.ts`, `.../area_layer/schema.ts`, `.../point_layer/schema.ts`, `.../heatmap_layer/schema.ts`                                        |
| Pipeline / execution           | `.../map/area_layer/AreaLayerModel.svelte.ts`, `.../map/point_layer/PointLayerModel.svelte.ts`, `.../map/layer-state.ts`                                                     |
| Client / state                 | `.../map/map-context.ts`, `.../map/map.action.ts`, `.../map/map-gl.ts`                                                                                                       |
| UI entry point                 | `.../map/Map.svelte`, `.../map/area_layer/AreaLayer.svelte`, `.../map/point_layer/PointLayer.svelte`, `.../map/MapLegend.svelte`                                             |
| Persistence of state           | none — layer state lives in the component; the page's filters carry selection                                                                                                |
| Empty / error / loading states | `.../map/Map.svelte`, `.../map/MapTestHarness.svelte`                                                                                                                        |
| Accessibility specifics        | `.../map/Map.svelte` (deck.gl canvas, `aria-*` on the host), `MapLegend.svelte`                                                                                              |
| Edge cases it handles          | `.../map/area_layer/state-fips.ts` (state FIPS to name), `.../map/area_layer/geographies.ts` (built-in documents), `.../tags/custom_map/` (a sandboxed custom map component) |

### framework

`docs/data-loaders.md` (`Plot.geo(land, …)` inside a JS cell beside a plot), `docs/getting-started.md` (Leaflet in a JS cell + `map.fitBounds`). No model, no widget: the author writes the layer.

### mosaic

`packages/vgplot/spec/src/spec/marks/Geo.ts` — `GeoOptions.geometry` (the GeoJSON object or iterable, default identity) and `r`; the projection is the plot's top-level one. No join, no legend, no selection.

### streamlit

| Concern                        | Files                                                                                      |
| ------------------------------ | ------------------------------------------------------------------------------------------ |
| Data model / schema            | `lib/streamlit/elements/map.py` (`lat`/`lon` column defaults, `color`, `size`, `zoom`)     |
| Pipeline / execution           | `lib/streamlit/elements/map.py` `to_deckgl_json`, `_get_viewport_details` (auto-fit)       |
| Client / state                 | none — every rerun re-emits the deck JSON                                                  |
| UI entry point                 | `lib/streamlit/elements/map.py` (`st.map`), `lib/streamlit/elements/deck_gl_json_chart.py` |
| Empty / error / loading states | `map.py` raises `StreamlitAPIException` for a missing lat/lon column                       |
| Accessibility specifics        | none in `map.py`                                                                           |
| Edge cases it handles          | column-name auto-detection, `_convert_color_arg_or_column`, per-row colour tuples          |

**Where the references disagree:** evidence builds a choropleth from a join plus a hosted geography catalogue, and layers several maps on one canvas; streamlit draws points only and auto-detects the coordinate columns. Ours follows evidence for the join (explicit columns, no auto-detection) and streamlit for the coordinate pair, as two shapes of one tag rather than two tags with children.

## Trade-offs and what we adopt

| Axis         | Options seen (repo → approach)                                       | Trade-off                                                                                              | Our choice, and why                                                                                                                           |
| ------------ | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Tag surface  | evidence `<Map>` + layer children; streamlit one call                | children allow +area +points on one canvas at the cost of a child-inspection layer and per-child state | one `<Map>`, one layer, mode read off the bindings: the MDX pipeline already carries child tags for reference marks, but one layer needs none |
| Shape source | evidence hosted catalogue + `geojson_url`; streamlit tiles           | a catalogue is one prop and no file, but adds a third-party request to every page                      | project-relative `data/*.geojson` only: offline-first, one spelling in dev/preview/build, no geodata service                                  |
| Join         | evidence `area_id` + `geojson_id`; streamlit none                    | two props are precise, one is shorter                                                                  | `id` (column) plus `feature` (GeoJSON property, default `name`) — the same split, one default fewer                                           |
| Region keys  | evidence offers FIPS/name/abbr; streamlit none                       | normalising keys is real work and hides a data problem                                                 | exact match on the feature property; a row that matches nothing draws nothing (the fence's `group by` owns the join key)                      |
| Coordinates  | streamlit auto-detects `lat`/`lon` columns                           | auto-detection is one prop saved, and a silent wrong guess when a page has both                        | explicit `lat`/`lon`; a half-bound pair reports what is missing                                                                               |
| Colour ramp  | evidence `color_scale`/`min`/`max`/`midpoint`; streamlit raw colours | `midpoint` and stops are expressive, and a fourth ramp policy to test                                  | `colorScale` through `chart-colour-ramp.ts`, shared with the heatmap and calendar; dots take the same ramp plus a 0.5 px edge                 |
| Selection    | evidence layers publish; streamlit none                              | selection per layer needs a gesture per layer                                                          | region click only (`select="crossfilter"`), predicating the `id` column; points stay inert this slice                                         |
| Movement     | evidence `zoomable`/`pannable` default true; streamlit zoom only     | default-on movement is expected on a map, and steals the page's wheel                                  | `roam` off by default, `zoom`/`roam` opt-in                                                                                                   |

## Gap analysis — what we already have vs the references

| Concern                                | Ours today (file)                                                                                     | Best reference (file)                                                                  | Gap                                                                        |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Map widget                             | `src/web/src/features/widgets/charts/map.tsx`                                                         | `evidence/.../map/Map.svelte`                                                          | built: choropleth + point layer, one layer per tag                         |
| Shape document read                    | `src/web/src/features/widgets/charts/map-geojson.ts`                                                  | `evidence/.../area_layer/geographies.ts`                                               | built: project file only, typed errors, cached per source                  |
| Choropleth join                        | `src/web/src/features/widgets/charts/to-map-area.ts`                                                  | `evidence/.../area_layer/AreaLayerModel.svelte.ts`                                     | built: exact match on `feature`, last row wins, unmatched rows dropped     |
| Point placement                        | `src/web/src/features/widgets/charts/to-map-points.ts`                                                | `streamlit/lib/streamlit/elements/map.py`                                              | built: explicit columns, bounds-checked, optional colour                   |
| Option build                           | `src/web/src/features/widgets/charts/to-map-option.ts`                                                | `evidence/.../map/area_layer/AreaLayer.svelte`                                         | built: `map`/`geo`, strip, tooltip, aria, fixed inset box                  |
| Layer state / registry                 | `src/web/src/features/widgets/charts/use-map-source.ts` (module cache + `registerMap`)                | `evidence/.../map/layer-state.ts`                                                      | built: read-once cache, registration, three faces                          |
| Region selection                       | `src/web/src/features/widgets/charts/use-region-select.ts`, `bound-chart.tsx` `regionField`           | `evidence/.../map/map.action.ts`                                                       | built: point/list/none clause on the id column, dimming, reset hook        |
| Served media type                      | `src/engine/data-media-type.ts`                                                                       | —                                                                                      | built: `.geojson` → `application/geo+json`                                 |
| Docs + demo                            | `docs/pages/components/map.md`, `src/web/src/features/widgets/charts/map.mdx`, `pages/revenue-map.md` | `evidence/docs/components/map.mdx`                                                     | built                                                                      |
| Raw-geometry rows                      | —                                                                                                     | none of the 4                                                                          | not built: an invention with no reference                                  |
| Point labels, clustering, size, shapes | —                                                                                                     | `evidence/.../point_layer/schema.ts` (`point_title`, `cluster`, `size_value`, `shape`) | not built: later slice                                                     |
| Multi-layer maps                       | one layer per tag                                                                                     | `evidence/.../map/Map.svelte` (layers as children)                                     | not built: a second `<Map>` draws a second map                             |
| Built-in geographies                   | —                                                                                                     | `evidence/.../area_layer/geographies.ts`                                               | not built: a catalogue adds a hosted request; a project ships its own file |

The ledger's `maintainer/research/feature-census.md` row "Maps / geo" records ours as absent at census time; it survived — this slice adds the capability rather than repairing a claim.

## Deviations

- No hosted geography catalogue (evidence's `geo.evidence.work`): a page's shapes are its own file. Stated in `docs/pages/components/map.md` ("Nothing leaves the site").
- No auto-detected coordinate columns (streamlit): a half-bound pair is a located error instead.
- A map's aria description is built by `describeMap` in `to-option.ts` rather than by widening `describeChart`'s prop dispatch — a map binds a shape document, not the axis/category bag that dispatch reads.

## Open decisions

All seven settled before building, each with the evidence above: one tag (not children), project file only, region keys or lat/lon (not raw geometry), a public-domain Natural Earth 110m document with 2 dp coordinates, colour-only points (no size/cluster/shape), region-only selection, `roam` off by default.

## Surface

| Layer  | Files                                                                                                                                                                                                                                                                                                                               |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| engine | `src/engine/data-media-type.ts` (+ unit test)                                                                                                                                                                                                                                                                                       |
| client | `src/web/src/features/widgets/charts/{map-geojson,to-map-area,to-map-points,to-map-option,use-map-source,use-region-select,mark-selection,use-mark-select}.ts`, `map.tsx`, `types.ts`, `bound-chart.tsx`, `to-option.ts` (`describeMap`), `echart.tsx` (`MapChart`, `GeoComponent`), `src/web/src/features/pages/markdown-page.tsx` |
| ui     | `src/web/src/features/widgets/charts/{map.stories.tsx,map.mdx,map.fixture.ts}`, `docs/pages/components/map.md`, `docs/biac.config.ts`, `pages/revenue-map.md`                                                                                                                                                                       |
| tests  | the six `*.unit.test.ts(x)` and `*.property.test.ts` beside the modules, `test/e2e-browser/map-regions.spec.ts`, `test/e2e-browser/docs-pages.ts`                                                                                                                                                                                   |
| data   | `data/{world-countries.geojson,country-revenue.csv,city-orders.csv}`, `docs/data/{world-countries.geojson,country-revenue.csv,city-orders.csv}`                                                                                                                                                                                     |

## Tasks

- [x] T1 `.geojson` served as `application/geo+json` — `feat(engine): serve a GeoJSON document as application/geo+json`
- [x] T2 Shape document reader, choropleth join, point projection, with unit and property tests — `feat(web): draw a map from a GeoJSON document and a query`
- [x] T3 Option builder for both shapes (geo, strip, tooltip, aria, inset box), with unit and property tests — same commit
- [x] T4 `useMapSource` (cache, registration, three faces) and `map.tsx` (layers, misuse, faces), registered as `Map` in the page's MDX components — same commit
- [x] T5 Region-click cross-filter interactor + `BoundChart.regionField`, with unit tests — same commit
- [x] T6 Demo page, project data, docs page, Storybook MDX, `WIDGET_PAGES` row, region-click e2e, budgets — `feat(web): document the map and demo it on a page`

## Out of scope

Point labels (`point_title`), clustering, per-point size and shape, heatmap layers, multi-layer maps, hosted geography catalogues, raw-geometry rows, and exporting a map with `export="name"` (the widget-module entry renders `BarChart` only).
