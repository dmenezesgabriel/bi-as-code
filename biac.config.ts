export default {
  title: "biac",
  theme: "system",
  nav: { sidebar: true },
  sql: { channels: "data/channels.csv" },
  // The example's own DuckDB database, attached in the browser as the
  // `warehouse` catalog (`pages/warehouse.md` reads `warehouse.orders`).
  // A `BIAC_WAREHOUSE_URL` in the environment — `.env.example` — reads a
  // database on another host instead; an empty value falls back like an
  // unset one.
  sources: {
    warehouse: {
      url: process.env.BIAC_WAREHOUSE_URL || "data/warehouse.duckdb",
    },
  },
  directories: { "pages/nested": { title: "Breakdowns" } },
};
