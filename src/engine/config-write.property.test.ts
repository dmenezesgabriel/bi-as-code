import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { BrandTheme } from "./types.js";
import { rewriteConfigSource } from "./config-write.js";

const BRAND: BrandTheme = {
  colors: { primary: { light: "#154886", dark: "#60a5fa" } },
  palette: { light: ["#1e40af"] },
  scale: {},
  fonts: { body: "serif" },
};

const snippetText = fc.string({
  minLength: 0,
  maxLength: 20,
  unit: fc.constantFrom(
    "a",
    "z",
    " ",
    "{",
    "}",
    ":",
    ",",
    "/",
    "*",
    "'",
    '"',
    "theme",
    "brand",
  ),
});

const headerComment = fc.oneof(
  snippetText.map((text) => `// ${text.replace(/\n/g, " ")}`),
  snippetText.map((text) => `/* ${text.replace(/\*/g, "x")} */`),
);

const unrelatedValue = fc.oneof(
  snippetText.map((text) => JSON.stringify(text)),
  fc.integer(),
  fc.boolean(),
  fc.constant("null"),
  fc
    .array(fc.string({ maxLength: 8 }), { maxLength: 3 })
    .map((xs) => JSON.stringify(xs)),
  fc
    .dictionary(
      fc.constantFrom("url", "label", "value", "theme", "brand"),
      fc.oneof(
        fc.string({ maxLength: 8 }).map((s) => JSON.stringify(s)),
        fc.integer(),
      ),
      { maxKeys: 3 },
    )
    .map((obj) => JSON.stringify(obj)),
);

const unrelatedProperty = fc.record({
  name: fc.constantFrom("title", "nav", "layout", "sql", "sources", "base"),
  value: unrelatedValue,
  comment: fc.option(headerComment, { nil: undefined }),
});

const configCase = fc.record({
  header: fc.option(headerComment, { nil: undefined }),
  footer: fc.option(headerComment, { nil: undefined }),
  hasTheme: fc.boolean(),
  hasBrand: fc.boolean(),
  trailingComma: fc.boolean(),
  properties: fc.array(unrelatedProperty, { maxLength: 4 }),
  writeTheme: fc.option(fc.constantFrom("light", "dark", "system"), {
    nil: undefined,
  }),
  writeBrand: fc.option(fc.boolean(), { nil: undefined }),
});

function buildSource(input: {
  header?: string;
  footer?: string;
  hasTheme: boolean;
  hasBrand: boolean;
  trailingComma: boolean;
  properties: {
    name: string;
    value: unknown;
    comment?: string;
  }[];
}): string {
  const lines: string[] = [];
  if (input.header !== undefined) lines.push(input.header);
  lines.push("export default {");
  const properties: { line: string; comment?: string }[] = input.properties.map(
    (property) => ({
      line: `  ${property.name}: ${property.value}`,
      ...(property.comment === undefined
        ? {}
        : { comment: `  ${property.comment}` }),
    }),
  );
  if (input.hasTheme) properties.push({ line: '  theme: "system"' });
  if (input.hasBrand) properties.push({ line: "  brand: { colors: {} }" });
  if (properties.length === 0) {
    lines.push("};");
  } else {
    for (const [index, property] of properties.entries()) {
      if (property.comment !== undefined) lines.push(property.comment);
      const comma =
        index < properties.length - 1 || input.trailingComma ? "," : "";
      lines.push(`${property.line}${comma}`);
    }
    lines.push("};");
  }
  if (input.footer !== undefined) lines.push(input.footer);
  return `${lines.join("\n")}\n`;
}

function refusedWrite(requested: string) {
  if (requested === "theme") return { theme: "dark" as const };
  if (requested === "brand") return { brand: BRAND };
  return { theme: "dark" as const, brand: BRAND };
}

function refusedNames(requested: string): string[] {
  if (requested === "both") return ["theme", "brand"];
  return [requested];
}

describe("config source rewrite invariants", () => {
  it("keeps header, footer, comments, strings and unrelated properties verbatim", () => {
    fc.assert(
      fc.property(configCase, (generated) => {
        const patch = {
          ...(generated.writeTheme === undefined
            ? {}
            : { theme: generated.writeTheme }),
          ...(generated.writeBrand === undefined ? {} : { brand: BRAND }),
        };
        if (patch.theme === undefined && patch.brand === undefined) return;
        const source = buildSource(generated);
        const expectedComments = [
          generated.header,
          generated.footer,
          ...generated.properties.map((property) => property.comment),
        ].filter((comment): comment is string => comment !== undefined);

        const next = rewriteConfigSource(source, patch);

        for (const comment of expectedComments) {
          expect(next).toContain(comment);
        }
        const totalProperties =
          generated.properties.length +
          Number(generated.hasTheme) +
          Number(generated.hasBrand);
        for (const [index, property] of generated.properties.entries()) {
          const comma =
            index < totalProperties - 1 || generated.trailingComma ? "," : "";
          expect(next).toContain(`${property.name}: ${property.value}${comma}`);
        }
      }),
    );
  });

  it("is idempotent when the same write is applied twice", () => {
    fc.assert(
      fc.property(configCase, (generated) => {
        const patch = {
          ...(generated.writeTheme === undefined
            ? {}
            : { theme: generated.writeTheme }),
          ...(generated.writeBrand === undefined ? {} : { brand: BRAND }),
        };
        if (patch.theme === undefined && patch.brand === undefined) return;
        const source = buildSource(generated);

        const once = rewriteConfigSource(source, patch);
        const twice = rewriteConfigSource(once, patch);

        expect(twice).toBe(once);
      }),
    );
  });

  it("refuses every non-object default export naming each requested property", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(
          "export default makeConfig();\n",
          'const config = { theme: "light" };\nexport default config;\n',
          "export default function config() { return {}; }\n",
        ),
        fc.constantFrom("theme", "brand", "both"),
        (source, requested) => {
          const write = refusedWrite(requested);
          const names = refusedNames(requested);

          expect(() => rewriteConfigSource(source, write)).toThrow(
            // Test assertion joins fixed property names selected by the test into an alternation.
            // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp
            new RegExp(names.join(".*")),
          );
        },
      ),
    );
  });
});
