import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  translationText,
  type TranslationMap,
  type TranslationValue,
} from "./translations.js";

// A dotted key is split on "." — a segment carrying one would build a path
// the writer never wrote, so the round-trip properties stay on whole segments.
const segment = fc
  .string({ minLength: 1 })
  .filter((part) => !part.includes("."));

const translationTree: fc.Arbitrary<TranslationMap> = fc
  .letrec<{
    value: TranslationValue;
  }>((tie) => ({
    value: fc.oneof(fc.string(), fc.dictionary(fc.string(), tie("value"))),
  }))
  .value.map((value) => (typeof value === "string" ? { text: value } : value));

/** A map whose leaf at `path` is `text`, built the way a translations file nests a key. */
function mapAt(path: readonly string[], text: string): TranslationMap {
  const [head, ...rest] = path;
  if (head === undefined) return { text };
  return { [head]: rest.length === 0 ? text : mapAt(rest, text) };
}

describe("translationText — properties", () => {
  it("resolves every path a map was built with, at any depth", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(segment, { minLength: 1, maxLength: 5 }),
        fc.string(),
        (path, text) => {
          // Arrange
          const translations = mapAt(path, text);

          // Act
          const resolved = translationText(translations, path.join("."));

          // Assert
          expect(resolved).toBe(text);
        },
      ),
    );
  });

  it("gives undefined for any key that runs past the text it names", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(segment, { minLength: 1, maxLength: 5 }),
        fc.string(),
        (path, text) => {
          // Arrange
          const translations = mapAt(path, text);
          const past = `${path.join(".")}.rest`;

          // Act
          const resolved = translationText(translations, past);

          // Assert
          expect(resolved).toBeUndefined();
        },
      ),
    );
  });

  it("never throws and returns only text or undefined, for any tree and key", () => {
    fc.assert(
      fc.property(translationTree, fc.string(), (translations, key) => {
        // Arrange / Act
        const run = () => translationText(translations, key);

        // Assert
        expect(run).not.toThrow();
        const resolved = run();
        expect(resolved === undefined || typeof resolved === "string").toBe(
          true,
        );
      }),
    );
  });
});
