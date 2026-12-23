import { describe, expect, it } from "vitest";
import type { ComponentAttributes } from "./component-attribute-schema.js";
import {
  planCallSite,
  queryFaults,
  type WrittenAttribute,
} from "./component-call-site.js";

/** A component declaring one attribute of every enforced type. */
const DECLARED: ComponentAttributes = {
  title: { type: "string", required: true },
  value: { type: "number", required: false },
  live: { type: "boolean", required: false },
  data: { type: "query", required: false },
  period: {
    type: "string",
    required: false,
    options: ["YTD", "MTD", "QTD"],
  },
  note: { type: "string", required: false, default: "none" },
};

/** A literal attribute as a page writes it: `title="Q4"`. */
function literal(name: string, text: string): WrittenAttribute {
  return { name, value: { kind: "literal", text } };
}

/** A bare attribute as a page writes it: `live`. */
function bare(name: string): WrittenAttribute {
  return { name, value: { kind: "bare" } };
}

/** A computed attribute as a page writes it: `title={x}`. */
function computed(name: string): WrittenAttribute {
  return { name, value: { kind: "computed" } };
}

/** A spread as a page writes it: `{...props}`. */
const SPREAD: WrittenAttribute = { value: { kind: "spread" } };

/** Plans a call site of `<KpiCard>` with the fixture's declarations. */
function plan(...written: WrittenAttribute[]) {
  return planCallSite("KpiCard", DECLARED, written);
}

/** The messages of every fault, so a test asserts what the author reads. */
function messages(...written: WrittenAttribute[]): string[] {
  return plan(...written).faults.map((fault) => fault.message);
}

describe("a call site the component can expand", () => {
  it("reads every literal as the type its declaration names", () => {
    const callSite = plan(
      literal("title", "Q4"),
      literal("value", "3.50"),
      literal("data", "monthly_revenue"),
    );

    expect(callSite.faults).toEqual([]);
    expect(callSite.values).toEqual({
      title: "Q4",
      value: "3.50",
      data: "monthly_revenue",
    });
  });

  it("keeps a number exactly as the page wrote it", () => {
    expect(
      plan(literal("title", "Q4"), literal("value", "3.50")).values.value,
    ).toBe("3.50");
  });

  it("reads a bare attribute as true and a written boolean as itself", () => {
    expect(plan(literal("title", "Q4"), bare("live")).values.live).toBe(true);
    expect(
      plan(literal("title", "Q4"), literal("live", "false")).values.live,
    ).toBe(false);
  });

  it("accepts an attribute the page omits when a default supplies it", () => {
    expect(plan(literal("title", "Q4")).values).toEqual({ title: "Q4" });
    expect(messages(literal("title", "Q4"))).toEqual([]);
  });

  it("accepts a value from its options", () => {
    expect(messages(literal("title", "Q4"), literal("period", "MTD"))).toEqual(
      [],
    );
  });

  it("lists a declared query's value for the page to resolve", () => {
    const callSite = plan(literal("title", "Q4"), literal("data", "totals"));

    expect(callSite.queries).toEqual([
      { at: 1, name: "data", value: "totals", fromDefault: false },
    ]);
  });
});

describe("a call site the component cannot expand", () => {
  it("names an attribute the component does not declare, with the closest one", () => {
    const faults = plan(literal("title", "Q4"), literal("titel", "Q4")).faults;

    expect(faults).toEqual([
      {
        at: 1,
        message:
          '<KpiCard> has no attribute "titel" — it declares title, value, live, data, period, note (did you mean title?)',
      },
    ]);
  });

  it("does not read a name Object.prototype answers to as declared", () => {
    expect(
      messages(literal("title", "Q4"), literal("constructor", "Q4")),
    ).toEqual([
      '<KpiCard> has no attribute "constructor" — it declares title, value, live, data, period, note',
    ]);
  });

  it("asks for a required attribute no default supplies, at the tag", () => {
    expect(plan().faults).toEqual([
      {
        message:
          '<KpiCard> needs "title" — it is required, and this call site passes no value while the component declares no default',
      },
    ]);
  });

  it("rejects a value computed on the page", () => {
    expect(messages(literal("title", "Q4"), computed("period"))).toEqual([
      "period on <KpiCard> — expected a literal; a value computed on the page is not known at compile",
    ]);
  });

  it("rejects a spread", () => {
    expect(messages(literal("title", "Q4"), SPREAD)).toEqual([
      "<KpiCard> takes one value per attribute — a spread is computed when the page runs, and a component's attributes are known at compile",
    ]);
  });

  it("rejects a number that is not one", () => {
    expect(messages(literal("title", "Q4"), literal("value", "abc"))).toEqual([
      'value="abc" on <KpiCard> — expected a number',
    ]);
    expect(messages(literal("title", "Q4"), literal("value", ""))).toEqual([
      'value="" on <KpiCard> — expected a number',
    ]);
  });

  it("rejects a boolean that is neither true nor false", () => {
    expect(messages(literal("title", "Q4"), literal("live", "yes"))).toEqual([
      'live="yes" on <KpiCard> — expected true or false, or write live for true',
    ]);
  });

  it("rejects a bare attribute that carries a value type", () => {
    expect(messages(literal("title", "Q4"), bare("value"))).toEqual([
      'value on <KpiCard> — expected a number value, write value="…"',
    ]);
    expect(plan(bare("title")).faults[0]?.message).toBe(
      'title on <KpiCard> — expected a string value, write title="…"',
    );
  });

  it("rejects a value outside its declared options", () => {
    expect(messages(literal("title", "Q4"), literal("period", "Q5"))).toEqual([
      'period="Q5" on <KpiCard> — expected one of YTD, MTD, QTD',
    ]);
  });

  it("rejects one name written twice, at the second", () => {
    const faults = plan(
      literal("title", "Q4"),
      literal("period", "YTD"),
      literal("period", "MTD"),
    ).faults;

    expect(faults).toEqual([
      {
        at: 2,
        message: "period on <KpiCard> — written twice; expected one value",
      },
    ]);
  });

  it("reports every fault it finds, in the page's order", () => {
    const faults = plan(
      literal("title", "Q4"),
      literal("titel", "Q4"),
      literal("period", "Q5"),
    ).faults;

    expect(faults.map((fault) => fault.at)).toEqual([1, 2]);
  });
});

describe("the queries a page has", () => {
  const NAMES = {
    blocks: ["monthly_revenue", "totals"],
    files: ["/queries/sales/totals"],
  };
  const queries = [literal("title", "Q4"), literal("data", "monthly_revenue")];

  it("accepts a fence name", () => {
    expect(queryFaults("KpiCard", plan(...queries).queries, NAMES)).toEqual([]);
  });

  it("accepts a query file", () => {
    const passed = plan(
      literal("title", "Q4"),
      literal("data", "/queries/sales/totals"),
    );

    expect(queryFaults("KpiCard", passed.queries, NAMES)).toEqual([]);
  });

  it("names neither a fence nor a file, with the closest of both", () => {
    const passed = plan(literal("title", "Q4"), literal("data", "total"));

    expect(queryFaults("KpiCard", passed.queries, NAMES)).toEqual([
      {
        at: 1,
        message:
          'data="total" on <KpiCard> — names no sql block on this page and no /queries/ file (did you mean totals?)',
      },
    ]);
  });

  it("says when the value is the component's own default", () => {
    const withDefault: ComponentAttributes = {
      title: { type: "string", required: true },
      data: { type: "query", required: false, default: "gone" },
    };
    const passed = planCallSite("KpiCard", withDefault, [
      literal("title", "Q4"),
    ]);

    expect(passed.queries).toEqual([
      { name: "data", value: "gone", fromDefault: true },
    ]);
    expect(queryFaults("KpiCard", passed.queries, NAMES)).toEqual([
      {
        message:
          'data="gone" on <KpiCard> — names no sql block on this page and no /queries/ file; the value is the default the component declares',
      },
    ]);
  });
});
