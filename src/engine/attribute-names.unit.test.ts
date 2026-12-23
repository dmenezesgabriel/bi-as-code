import { describe, expect, it } from "vitest";
import { attributeValue } from "../../test/lib/mdx-attribute.js";
import { unboundIdentifier } from "./attribute-names.js";

/** The name the reader reports for one page source and its bindings. */
function read(
  source: string,
  bound: readonly string[] = [],
): string | undefined {
  return unboundIdentifier(attributeValue(source), new Set(bound));
}

describe("a data value spelling a name", () => {
  it.each([
    [
      "an identifier the page does not bind",
      "<Table data={orders} />",
      "orders",
    ],
    ["a longer identifier", "<Table data={islandCounts} />", "islandCounts"],
  ])("reads %s as that name", (_case, source, expected) => {
    expect(read(source)).toBe(expected);
  });

  it("reads the name when the page binds a different one", () => {
    expect(read("<Table data={orders} />", ["island"])).toBe("orders");
  });

  it.each([
    ["a string", '<Table data="orders" />'],
    ["a string literal", '<Table data={"orders"} />'],
    ["an array literal", '<Table data={["orders"]} />'],
    ["a member expression", "<Table data={queries.orders} />"],
    ["a call expression", "<Table data={pick()} />"],
    ["a template literal", "<Table data={`orders`} />"],
    ["a concatenation", '<Table data={"ord" + "ers"} />'],
    ["an object literal", '<Table data={{ name: "orders" }} />'],
  ])("reads nothing for %s", (_case, source) => {
    expect(read(source)).toBeUndefined();
  });
});

describe("a data value naming an identifier the page binds", () => {
  it("reads nothing: the page owns the value's meaning", () => {
    expect(read("<Table data={orders} />", ["orders"])).toBeUndefined();
  });

  it("reads nothing when the page binds it to a query file path", () => {
    expect(read("<Table data={island} />", ["island"])).toBeUndefined();
  });
});
