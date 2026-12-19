import { FakeFilterUrlPort } from "./fake-url-port";
import { Filters } from "./filters";

/** Two filters with seeded URL values, shared by the page-control tool tests. */
export function filtersWithRegion(): {
  filters: Filters;
  port: FakeFilterUrlPort;
} {
  const port = new FakeFilterUrlPort("?region=West&span=7");
  const filters = new Filters(port);
  filters.ensure("region");
  filters.ensure("span", { column: false });
  return { filters, port };
}
