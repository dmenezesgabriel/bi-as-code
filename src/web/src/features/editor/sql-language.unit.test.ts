import { describe, expect, it } from "vitest";
import {
  parsedState,
  syntaxNodeAt,
  syntaxNodeNames,
} from "./editor-test-syntax";
import { pageSourceLanguage } from "./page-source-language";
import { sqlLanguage } from "./sql-language";

describe("sqlLanguage", () => {
  it("does not parse a markdown heading as a heading", () => {
    // Arrange
    const doc = "# Orders";

    // Act
    const pageNames = syntaxNodeNames(parsedState(doc, [pageSourceLanguage()]));
    const sqlNames = syntaxNodeNames(parsedState(doc, [sqlLanguage()]));

    // Assert
    expect(pageNames).toContain("ATXHeading1");
    expect(sqlNames).not.toContain("ATXHeading1");
  });

  it("parses a statement's keywords as SQL keywords", () => {
    // Arrange
    const state = parsedState("select region from orders", [sqlLanguage()]);

    // Act
    const select = syntaxNodeAt(state, "select");
    const from = syntaxNodeAt(state, "from");

    // Assert
    expect(select).toBe("Keyword");
    expect(from).toBe("Keyword");
  });
});
