import { describe, expect, it } from "vitest";
import { translationText } from "./translations.js";

describe("translationText", () => {
  describe("a key that names text", () => {
    it("gives the text at a top-level key", () => {
      // Arrange
      const translations = { title: "Weekly review" };

      // Act
      const text = translationText(translations, "title");

      // Assert
      expect(text).toBe("Weekly review");
    });

    it("gives the text at a dotted nested key", () => {
      // Arrange
      const translations = {
        report: { title: { short: "Weekly review" } },
        other: "Elsewhere",
      };

      // Act
      const text = translationText(translations, "report.title.short");

      // Assert
      expect(text).toBe("Weekly review");
    });

    it("gives the empty text a key declares as empty", () => {
      // Arrange
      const translations = { subtitle: "" };

      // Act
      const text = translationText(translations, "subtitle");

      // Assert
      expect(text).toBe("");
    });
  });

  describe("a key that names no text", () => {
    it("gives undefined for a key no map declares", () => {
      // Arrange
      const translations = { title: "Weekly review" };

      // Act
      const text = translationText(translations, "subtitle");

      // Assert
      expect(text).toBeUndefined();
    });

    it("gives undefined when the path breaks midway", () => {
      // Arrange
      const translations = { report: { title: "Weekly review" } };

      // Act
      const text = translationText(translations, "report.missing.short");

      // Assert
      expect(text).toBeUndefined();
    });

    it("gives undefined when the path ends on a map of keys, not text", () => {
      // Arrange
      const translations = { report: { title: "Weekly review" } };

      // Act
      const text = translationText(translations, "report");

      // Assert
      expect(text).toBeUndefined();
    });

    it("gives undefined without a translations map", () => {
      // Arrange
      const translations = undefined;

      // Act
      const text = translationText(translations, "title");

      // Assert
      expect(text).toBeUndefined();
    });

    it("gives undefined when a path runs through text", () => {
      // Arrange
      const translations = { title: "Weekly review" };

      // Act
      const text = translationText(translations, "title.short");

      // Assert
      expect(text).toBeUndefined();
    });
  });

  describe("a key that names a prototype member", () => {
    it.each(["constructor", "toString", "__proto__", "hasOwnProperty"])(
      "never resolves %s off the prototype",
      (key) => {
        // Arrange
        const translations = { title: "Weekly review" };

        // Act
        const text = translationText(translations, key);

        // Assert
        expect(text).toBeUndefined();
      },
    );

    it("never resolves a nested prototype member", () => {
      // Arrange
      const translations = { report: { title: "Weekly review" } };

      // Act
      const text = translationText(translations, "report.constructor.name");

      // Assert
      expect(text).toBeUndefined();
    });
  });
});
