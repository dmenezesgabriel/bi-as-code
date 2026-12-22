import { createRef } from "react";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { act, render } from "@testing-library/react";
import { ThemeModeProvider } from "../chrome/theme-mode";
import { CodeEditor } from "./code-editor";
import { mountedView } from "./editor-test-view";
import type { CodeEditorHandle } from "./types";

const LABEL = "Page source";

/**
 * The console's page writes each edit back through `replaceDocument`, so a
 * replacement that repeats the text the buffer already holds must be a no-op:
 * it may never move the caret a reader is typing at, whatever the text and
 * wherever the caret sits.
 */
describe("CodeEditor's replaceDocument", () => {
  it("leaves the document and its caret alone for text the buffer already holds", () => {
    // Arrange
    const handle = createRef<CodeEditorHandle>();
    render(
      <ThemeModeProvider mode="light">
        <CodeEditor doc="" label={LABEL} ref={handle} />
      </ThemeModeProvider>,
    );
    const view = mountedView(LABEL);

    // Act / Assert
    fc.assert(
      fc.property(fc.string(), fc.nat(), (text, offset) => {
        act(() => handle.current?.replaceDocument(text));
        const caret = Math.min(offset, text.length);
        view.dispatch({ selection: { anchor: caret } });

        act(() => handle.current?.replaceDocument(text));

        expect(view.state.doc.toString()).toBe(text);
        expect(view.state.selection.main.head).toBe(caret);
      }),
      { numRuns: 50 },
    );
  });
});
