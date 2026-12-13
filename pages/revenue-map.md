---
title: Revenue by country
icon: globe
sql:
  countries: data/country-revenue.csv
  cities: data/city-orders.csv
---

# Revenue by country

```sql country_names
select country
from countries
order by country
```

<FilterBar>
  <Dropdown id="country" data="country_names" valueColumn="country" title="Country" />
</FilterBar>

Every order ships somewhere. This page fills a world map with the quarter's
revenue per country and places the cities the orders came from, from two flat
files and one GeoJSON document in `data/`.

## Revenue on the map

`revenue_by_country` returns one row per country; the map fills the country
the row names and colours it by revenue. Countries the store does not sell to
keep the page surface — a shape with no row paints nothing.

```sql revenue_by_country
select country, revenue
from countries
order by revenue desc
```

<Map
  data="revenue_by_country"
  geojson="data/world-countries.geojson"
  id="country"
  value="revenue"
  valueFmt="usd0"
  select="crossfilter"
  title="Revenue by country"
  subtitle="Quarter to date, US dollars"
  height={360}
/>

Click a country to narrow the page to it; the table below reads the same
filter, so it lists only the country you picked. Clear it from the filter bar
above, or click the country again.

```sql country_revenue
select country, revenue
from countries
order by revenue desc
```

<Table data="country_revenue" filters="country" />

## Where the orders came from

The same document places points this time: `lat` and `lon` name the columns
that locate each row, and `value` colours the dot by the orders it carries.
The document is read once for the page, so the second map costs no fetch.

```sql orders_by_city
select city, lat, lon, orders
from cities
order by orders desc
```

<Map
  data="orders_by_city"
  geojson="data/world-countries.geojson"
  lat="lat"
  lon="lon"
  value="orders"
  title="Orders by city"
  subtitle="Coloured by order count"
  height={420}
/>
