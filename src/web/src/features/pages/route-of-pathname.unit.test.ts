import { describe, expect, it } from "vitest";
import { routeOfPathname, routeWithLeadingSlash } from "./route-of-pathname";

describe("routeOfPathname", () => {
  it.each([
    ["/", "/"],
    ["/weekly-review/", "/weekly-review"],
    ["/weekly-review", "/weekly-review"],
    ["/nested/allocation/", "/nested/allocation"],
  ])(
    "maps the location pathname %s to the manifest route %s",
    (path, route) => {
      // Act
      const matched = routeOfPathname(path);

      // Assert
      expect(matched).toBe(route);
    },
  );
});

describe("routeWithLeadingSlash", () => {
  it.each([
    ["nested", "/nested"],
    ["nested?region=West", "/nested?region=West"],
    ["/nested", "/nested"],
    ["/", "/"],
    ["", "/"],
  ])("normalizes the open_page route %j to %j", (route, expected) => {
    // Act
    const normalized = routeWithLeadingSlash(route);

    // Assert
    expect(normalized).toBe(expected);
  });
});
