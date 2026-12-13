# ADR-0044 — A map's shapes are a project GeoJSON file and one tag draws one layer

Status: accepted
Date: 2026-12-13

## Context

A page that wants a geographic view needs shapes to draw on and rows to colour or place. The references that ship a map disagree on where the shapes come from: one hosts a geography catalogue (world, states, countries) and lets a map take a layer child per overlay; the other draws points over a tile service and auto-detects the coordinate columns. Both tie every map to a third-party request and to a shape vocabulary the project does not own.

This project already treats data as files a project ships and the page pipeline serves — a CSV beside the pages, read in dev, build and preview alike. Shapes are data. A hosted catalogue would be a second, differently-spelled source of geography with its own availability, and a built site would depend on it at read time.

## Decision drivers

- A page's shapes must work offline and identically under `biac dev`, `build` and `preview`.
- One spelling for "where the shapes live" — the same project-relative path the data files use.
- The tag surface should stay small enough to learn from one docs page.
- A map's selection must flow through the page's existing filter clauses, not a private channel.
- A map must not steal the page's wheel by default.

## Options considered

| Option                                                   | Pro                                                               | Con                                                                                                                 |
| -------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| A hosted geography catalogue plus per-map layer children | Built-in world/states/countries; many overlays on one canvas      | A third-party request on every page; a vocabulary outside the project; a child-inspection layer and per-child state |
| A project GeoJSON file, one layer per tag                | Offline-first; one path spelling; the file is the page's own data | Every project ships its own shapes; a second layer is a second tag                                                  |
| A tile service (points only)                             | No shapes to ship; familiar basemap                               | Another network dependency; no choropleth; the basemap's colours compete with the data                              |
| A column of raw GeoJSON geometry per row                 | One query returns everything                                      | No reference does it; the join and the shape document collapse into one opaque cell                                 |

## Decision

A `<Map>` reads its shapes from a project-relative `data/*.geojson` path, served as `application/geo+json`; the document is fetched, parsed and registered under its path once per page, so a second map over the same file costs no request.

One `<Map>` draws one layer, chosen by its bindings: `id` and `value` fill each shape the row names and colour it by the measure; `lat` and `lon` place a dot per row. There are no layer children. `feature` names the GeoJSON property a row's `id` matches (default `name`); the match is exact, a row that matches nothing draws nothing, and a shape no row names keeps the page surface.

`lat` and `lon` are explicit; a half-bound pair reports which one is missing rather than guessing from the column names. Region clicks `select="crossfilter"` publish clauses on the `id` column, and the page's `FilterBar` names the clause and clears it in one click; a map's own query narrows only when it lists `filters`. `roam` is off unless a page asks for it, so the wheel keeps scrolling the page.

## Consequences

- No built-in world map: a project ships its own document (Natural Earth 110m countries is 170 kB with coordinates at 2 dp) and is responsible for its licence and property names.
- A second overlay is a second `<Map>`; points and regions on one canvas would need a new design, not a new prop.
- The map, heatmap and calendar share `chart-colour-ramp.ts`. On a light surface the ramp starts at the palest tint of the accent that clears WCAG 2.2 SC 1.4.11's 3:1 graphical floor against the card and ends on the accent or a darker version of it, graded over 30+ L\*; the page background is reserved for a shape with no row, so the lowest data region is never mistaken for an empty one. On a dark surface it runs from the colour, lifted to the same floor, to a lighter version. Each strip end is formatted by its own magnitude (`38k → 1.2M`, not `0.0M → 1.2M`).
- A shape document that cannot be read, is not a `FeatureCollection`, or carries none of the join property names names the file and the reason where the map would be; a filtered-empty fence keeps the map's height with its "0 rows" face.
- Adding a layer kind means extending the tag's binding read and its option builder together; a new geography is a new file, not a new code path.
