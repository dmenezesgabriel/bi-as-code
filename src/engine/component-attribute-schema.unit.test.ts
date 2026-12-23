import { describe, expect, it } from "vitest";
import {
  COMPONENT_ATTRIBUTE_TYPES,
  componentAttributes,
  declaredAttribute,
} from "./component-attribute-schema.js";

const FILE = "components/KpiCard.md";

/** The error `raw` fails to parse with, so a test can read its location too. */
function failureOf(raw: unknown): Error & { loc?: { file?: string } } {
  try {
    componentAttributes(raw, FILE);
  } catch (error) {
    return error as Error & { loc?: { file?: string } };
  }
  throw new Error(
    `expected ${JSON.stringify(raw)} to fail attribute parsing, but it parsed`,
  );
}

describe("a component's attribute declarations", () => {
  it("parses a declaration with every field", () => {
    const attributes = componentAttributes(
      {
        fmt: {
          type: "string",
          required: true,
          default: "usd",
          description: "The format",
          options: ["usd", "eur"],
        },
      },
      FILE,
    );

    expect(attributes).toEqual({
      fmt: {
        type: "string",
        required: true,
        default: "usd",
        description: "The format",
        options: ["usd", "eur"],
      },
    });
  });

  it("marks an attribute without required as optional", () => {
    const attributes = componentAttributes({ value: { type: "number" } }, FILE);

    expect(attributes.value).toEqual({
      type: "number",
      required: false,
      default: undefined,
      description: undefined,
      options: undefined,
    });
  });

  it("accepts no attributes at all", () => {
    expect(componentAttributes(undefined, FILE)).toEqual({});
  });

  it("accepts the four types a page can be checked against", () => {
    expect(COMPONENT_ATTRIBUTE_TYPES).toEqual([
      "string",
      "number",
      "boolean",
      "query",
    ]);
  });
});

describe("a declaration that breaks the rules", () => {
  it("fails attributes written as a list", () => {
    const failure = failureOf([{ type: "string" }]);

    expect(failure.message).toMatch(
      /components\/KpiCard\.md: attributes: expected a mapping of attribute names to declarations, got an array/,
    );
  });

  it("fails a shorthand that names a type", () => {
    const failure = failureOf({ data: "query" });

    expect(failure.message).toMatch(
      /attribute "data" declares a shorthand "query" — declare it as:\n {2}data:\n {4}type: query/,
    );
  });

  it("fails a value written where the type belongs", () => {
    const failure = failureOf({ value: "total" });

    expect(failure.message).toMatch(
      /attribute "value" is declared as "total" — declare a type and a default:\n {2}value:\n {4}type: string\n {4}default: total/,
    );
  });

  it("fails an attribute with no type", () => {
    const failure = failureOf({ value: { required: true } });

    expect(failure.message).toMatch(
      /attribute "value" declares no type — expected one of string, number, boolean, query/,
    );
  });

  it("fails an unknown type", () => {
    const failure = failureOf({ value: { type: "column" } });

    expect(failure.message).toMatch(
      /attribute "value" declares type "column" — expected one of string, number, boolean, query/,
    );
  });

  it("fails a required flag that is not a boolean", () => {
    const failure = failureOf({ value: { type: "string", required: "yes" } });

    expect(failure.message).toMatch(
      /attribute "value" declares required: "yes" — expected true or false/,
    );
  });

  it("fails a description that is not a string", () => {
    const failure = failureOf({ value: { type: "string", description: 3 } });

    expect(failure.message).toMatch(
      /attribute "value" declares description: 3 — expected a string/,
    );
  });

  it("fails options that are not a list of strings", () => {
    const failure = failureOf({ fmt: { type: "string", options: ["usd", 2] } });

    expect(failure.message).toMatch(
      /attribute "fmt" declares options: \["usd",2\] — expected a list of strings/,
    );
  });

  it("fails options on a type they cannot restrict", () => {
    const failure = failureOf({ total: { type: "number", options: ["1"] } });

    expect(failure.message).toMatch(
      /attribute "total" declares options on a number attribute — options restrict a string attribute/,
    );
  });

  it("fails a default that does not match the declared type", () => {
    const failure = failureOf({ value: { type: "number", default: "total" } });

    expect(failure.message).toMatch(
      /attribute "value" declares default: "total" — expected a number/,
    );
  });

  it("fails a default outside the declared options", () => {
    const failure = failureOf({
      fmt: { type: "string", default: "gbp", options: ["usd", "eur"] },
    });

    expect(failure.message).toMatch(
      /attribute "fmt" declares default: "gbp" — expected one of the options usd, eur/,
    );
  });

  it("fails an unknown declaration key with the closest one", () => {
    const failure = failureOf({ value: { type: "string", require: true } });

    expect(failure.message).toMatch(
      /attribute "value" declares unknown key "require" — expected type, required, default, description, options \(did you mean required\?\)/,
    );
  });

  it("fails a name that cannot be written as a body variable", () => {
    const failure = failureOf({ Sales_Total: { type: "number" } });

    expect(failure.message).toMatch(
      /attribute name "Sales_Total" — expected a lowercase letter followed by letters or digits/,
    );
  });

  it("locates every error at the component file", () => {
    const failure = failureOf({ value: { type: "column" } });

    expect(failure.loc).toEqual({ file: FILE });
  });
});

describe("reading a declaration by an author-written name", () => {
  it("finds a declared name that Object.prototype also answers to", () => {
    const attributes = componentAttributes(
      { constructor: { type: "string" } },
      FILE,
    );

    expect(declaredAttribute(attributes, "constructor")).toEqual({
      type: "string",
      required: false,
      default: undefined,
      description: undefined,
      options: undefined,
    });
  });

  it("finds nothing for an inherited name nobody declared", () => {
    const attributes = componentAttributes({ title: { type: "string" } }, FILE);

    expect(declaredAttribute(attributes, "toString")).toBeUndefined();
    expect(declaredAttribute(attributes, "__proto__")).toBeUndefined();
  });
});
