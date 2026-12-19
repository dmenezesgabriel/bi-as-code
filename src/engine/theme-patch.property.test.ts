import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { BrandTheme } from "./types.js";
import { mergeBrandTheme } from "./theme-patch.js";

const NO_BRAND: BrandTheme = {
  colors: { primary: { light: "#154886", dark: "#60a5fa" } },
  palette: { light: ["#1e40af"] },
  scale: {},
  fonts: { body: "sans-serif" },
};

const patchValue = fc.oneof(
  fc.string(),
  fc.integer(),
  fc.boolean(),
  fc.array(fc.string(), { maxLength: 3 }),
  fc.dictionary(
    fc.constantFrom("light", "dark", "primary", "body", "x"),
    fc.oneof(fc.string(), fc.array(fc.string(), { maxLength: 2 })),
    { maxKeys: 3 },
  ),
);

describe("mergeBrandTheme invariants", () => {
  it("never mutates the base brand or the patch", () => {
    fc.assert(
      fc.property(
        fc.dictionary(
          fc.constantFrom("colors", "palette", "scale", "fonts", "extra"),
          patchValue,
          { maxKeys: 4 },
        ),
        (patch) => {
          const baseBefore = JSON.stringify(NO_BRAND);
          const patchBefore = JSON.stringify(patch);

          mergeBrandTheme(NO_BRAND, patch);

          expect(JSON.stringify(NO_BRAND)).toBe(baseBefore);
          expect(JSON.stringify(patch)).toBe(patchBefore);
        },
      ),
    );
  });

  it("replaces arrays instead of concatenating them", () => {
    fc.assert(
      fc.property(fc.array(fc.string(), { maxLength: 4 }), (colours) => {
        const merged = mergeBrandTheme(NO_BRAND, {
          palette: { light: colours },
        });

        expect((merged.palette as Record<string, unknown>).light).toEqual(
          colours,
        );
      }),
    );
  });

  it("keeps every base key the patch omits", () => {
    fc.assert(
      fc.property(
        fc.dictionary(
          fc.constantFrom("colors", "palette", "scale", "fonts"),
          fc.dictionary(
            fc.constantFrom("light", "dark", "body", "primary"),
            fc.oneof(fc.string(), fc.integer()),
            { maxKeys: 2 },
          ),
          { maxKeys: 2 },
        ),
        (patch) => {
          const merged = mergeBrandTheme(NO_BRAND, patch) as unknown as Record<
            string,
            Record<string, unknown>
          >;

          for (const key of Object.keys(NO_BRAND) as (keyof BrandTheme)[]) {
            if (key in patch) continue;
            expect(merged[key]).toEqual(
              NO_BRAND[key] as unknown as Record<string, unknown>,
            );
          }
        },
      ),
    );
  });
});
