---
title: Map
icon: map
sidebar_position: 320
keywords:
  [
    map,
    geo map,
    choropleth,
    geographic,
    geojson,
    regions,
    points,
    latitude,
    longitude,
    Map,
  ]
---

# Map

`<Map>` draws one layer over a geography a project file defines. `geojson` names a GeoJSON document in `data/` — the shapes — and the bindings decide the layer: `id` and `value` fill each shape a row names (a choropleth), `lat` and `lon` place a dot per row. One tag draws one layer; a second map draws a second layer.

The shapes are the page's, not a built-in list: a world, a country's states or a region's districts is a GeoJSON file beside the data. Two pages reading the same file read it once — the document is fetched, parsed and registered under its path, and the second map on the page costs no request. Nothing leaves the site: a page never asks a geodata service for its shapes.

The examples on this page read these queries. A widget names a query by the name after ` ```sql `, so `data="…"` below is always one of these names.

`revenue_by_country`:

```sql revenue_by_country echo
select country, revenue
from countries
order by revenue desc
```

`country_names`:

```sql country_names echo
select country
from countries
order by country
```

`orders_by_city`:

```sql orders_by_city echo
select city, lat, lon, orders
from cities
order by orders desc
```

## Examples

### Regions from a query

`id` names the column whose cells the shapes' names match, `value` the numeric column that colours each region. The strip under the map shows the span; hover a region to read its name and its value. A row whose id no shape names draws nothing, and a shape no row names keeps the page surface behind it.

```mdx echo
<Map
  data="revenue_by_country"
  geojson="data/world-countries.geojson"
  id="country"
  value="revenue"
/>
```

### Points from coordinates

`lat` and `lon` name the coordinate columns and the map places one dot per row on the shapes' projection — the same document supplies the geography the coordinates sit on. With `value` bound the dots are coloured through the strip; without it they are one colour.

```mdx echo
<Map
  data="orders_by_city"
  geojson="data/world-countries.geojson"
  lat="lat"
  lon="lon"
  value="orders"
/>
```

### Value format

`valueFmt` formats the strip's ends and the value in the tooltip with a [format code](/components/value#format-codes).

```mdx echo
<Map
  data="revenue_by_country"
  geojson="data/world-countries.geojson"
  id="country"
  value="revenue"
  valueFmt="usd0"
/>
```

### Colour scale

`colorScale` sets the colours the regions run through. One CSS colour becomes a ramp that clears WCAG's 3:1 graphical floor at both ends: on a light surface from a visible tint of it to the colour (or a darker version, when the colour sits too close to the page surface to grade), on a dark one from the colour to a lighter version. The page background stays the empty state, so a region with a small value never reads as one with no row.

```mdx echo
<Map
  data="revenue_by_country"
  geojson="data/world-countries.geojson"
  id="country"
  value="revenue"
  colorScale="#0369a1"
/>
```

### Without the colour strip

`legend={false}` hides the strip and gives its room back to the shapes; the tooltip still reads each region's value.

```mdx echo
<Map
  data="revenue_by_country"
  geojson="data/world-countries.geojson"
  id="country"
  value="revenue"
  legend={false}
/>
```

### Title and subtitle

`title` heads the map and `subtitle` sits under it, both above the shapes.

```mdx echo
<Map
  data="revenue_by_country"
  geojson="data/world-countries.geojson"
  id="country"
  value="revenue"
  title="Revenue by country"
  subtitle="Quarter to date, US dollars"
/>
```

### Height

`height` sets the map's height in pixels; the width always fills the column.

```mdx echo
<Map
  data="revenue_by_country"
  geojson="data/world-countries.geojson"
  id="country"
  value="revenue"
  height={460}
/>
```

### SVG renderer

`renderer="svg"` draws the shapes as SVG instead of on a canvas, which keeps them sharp when zoomed or printed.

```mdx echo
<Map
  data="revenue_by_country"
  geojson="data/world-countries.geojson"
  id="country"
  value="revenue"
  renderer="svg"
/>
```

### Zoom and pan

A map that took the wheel by default would swallow the page's scroll, so `roam` is off unless the page asks for it. `roam` lets the wheel zoom and a drag pan; `zoom` sets the initial scale.

```mdx echo
<Map
  data="revenue_by_country"
  geojson="data/world-countries.geojson"
  id="country"
  value="revenue"
  roam
  zoom={1.6}
/>
```

### Narrow with a filter

`filters` names the page filters whose selections narrow the map's query. A filter narrows on its `valueColumn`, so the query must return a column of that name. Pick a country below and the map keeps only that region; clear it and every region returns.

```mdx echo
<Dropdown
  id="country"
  data="country_names"
  valueColumn="country"
  title="Country"
/>

<Map
  data="revenue_by_country"
  geojson="data/world-countries.geojson"
  id="country"
  value="revenue"
  filters="country"
/>
```

### Select on a region

`select="crossfilter"` publishes a region click into the selection of the column `id` names: a plain click picks one region, a shift-click adds or removes one, and a click on the lone held region clears. Every widget declaring that column in `filters` re-queries; the map keeps its own rows. Pick a country below and the table narrows to it.

```mdx echo
<Map
  data="revenue_by_country"
  geojson="data/world-countries.geojson"
  id="country"
  value="revenue"
  select="crossfilter"
/>

<Table data="revenue_by_country" filters="country" />
```

## Props

| Prop         | Type                  | Default                  | What it does                                                                                   |
| ------------ | --------------------- | ------------------------ | ---------------------------------------------------------------------------------------------- |
| `data`       | string                | required                 | The name of a ` ```sql ` fence on the page                                                     |
| `geojson`    | string                | required                 | A project-relative GeoJSON path, e.g. `data/world.geojson`                                     |
| `id`         | string                | none                     | Choropleth: the column whose cells name the shapes                                             |
| `value`      | string                | none                     | The numeric column that colours regions or points                                              |
| `lat`        | string                | none                     | Points: the numeric latitude column                                                            |
| `lon`        | string                | none                     | Points: the numeric longitude column                                                           |
| `feature`    | string                | `name`                   | The GeoJSON property a row's id matches                                                        |
| `valueFmt`   | string                | auto-scaled number       | A [format code](/components/value#format-codes) for the values                                 |
| `colorScale` | string or string\[\]  | the theme's scale colour | One colour to ramp from a visible tint to (or a darker version), or the colours to run through |
| `legend`     | boolean               | `true`                   | Show the colour strip                                                                          |
| `title`      | string                | none                     | The map's heading                                                                              |
| `subtitle`   | string                | none                     | A line under the title                                                                         |
| `height`     | number                | `300`                    | The map's height in pixels                                                                     |
| `roam`       | boolean               | `false`                  | Let the wheel zoom and a drag pan                                                              |
| `zoom`       | number                | fit the shapes           | The initial zoom scale                                                                         |
| `select`     | `"crossfilter"`       | none                     | Publish region clicks as clauses on the `id` column                                            |
| `renderer`   | `"canvas"` or `"svg"` | `"canvas"`               | How the map is drawn                                                                           |
| `filters`    | string or string\[\]  | none                     | Page filter ids whose selections narrow the query                                              |

## Errors

A mistake in a map's markup shows as a message where the map would be, and the rest of the page still renders. The message names what is wrong: a `geojson` file that answers non-200, is not valid JSON, is not a `FeatureCollection`, has no features, or carries the join property on none of them (with the properties it does carry); an `id` whose rows match no shape; a tag that binds neither layer or only half of a pair; a `data` that names no fence on the page; or an `id`, `value`, `lat` or `lon` the query does not return (with the columns it does return). A query that returns no rows, or none that names a shape or carries a coordinate, shows "0 rows" in the map's place, at the map's height.
