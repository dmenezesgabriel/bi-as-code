import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { EditorView, runScopeHandlers } from "@codemirror/view";
import { ThemeModeProvider } from "../chrome/theme-mode";
import type { ThemeMode } from "../chrome/theme";
import { CodeEditor } from "./code-editor";
import { syntaxNodeNames } from "./editor-test-syntax";
import { mountedView, pressModEnter, pressModS } from "./editor-test-view";
import { sqlLanguage } from "./sql-language";
import type { CodeEditorHandle, CodeEditorProps } from "./types";

const LABEL = "Page source";

function editorUnder(mode: ThemeMode, props: Partial<CodeEditorProps> = {}) {
  return (
    <ThemeModeProvider mode={mode}>
      <CodeEditor
        doc={"# Orders\n"}
        label={LABEL}
        onSave={vi.fn()}
        {...props}
      />
    </ThemeModeProvider>
  );
}

describe("CodeEditor", () => {
  it("shows the initial document in a labelled editable region", () => {
    // Arrange / Act
    render(editorUnder("light"));

    // Assert
    const textbox = screen.getByRole("textbox", { name: LABEL });
    expect(textbox).toHaveTextContent("# Orders");
    expect(mountedView(LABEL).state.doc.toString()).toBe("# Orders\n");
  });

  it("reports every edit through onChange with the whole document", () => {
    // Arrange
    const onChange = vi.fn();
    render(editorUnder("light", { onChange }));

    // Act
    mountedView(LABEL).dispatch({ changes: { from: 0, insert: "x" } });

    // Assert
    expect(onChange).toHaveBeenCalledExactlyOnceWith("x# Orders\n");
  });

  it("replaces the whole document through its handle, cursor at the end", () => {
    // Arrange
    const onChange = vi.fn();
    const handle = createRef<CodeEditorHandle>();
    render(editorUnder("light", { ref: handle, onChange }));
    const viewBefore = mountedView(LABEL);

    // Act
    act(() => handle.current?.replaceDocument("select 1"));

    // Assert
    expect(mountedView(LABEL)).toBe(viewBefore);
    expect(mountedView(LABEL).state.doc.toString()).toBe("select 1");
    expect(mountedView(LABEL).state.selection.main.head).toBe(
      "select 1".length,
    );
    expect(onChange).toHaveBeenCalledExactlyOnceWith("select 1");
  });

  it("calls the latest callbacks after a re-render without rebuilding the view", () => {
    // Arrange
    const firstSave = vi.fn();
    const latestSave = vi.fn();
    const { rerender } = render(editorUnder("light", { onSave: firstSave }));
    const viewBefore = mountedView(LABEL);

    // Act
    rerender(editorUnder("light", { onSave: latestSave, doc: "ignored" }));
    pressModS(mountedView(LABEL));

    // Assert
    expect(mountedView(LABEL)).toBe(viewBefore);
    expect(firstSave).not.toHaveBeenCalled();
    expect(latestSave).toHaveBeenCalledExactlyOnceWith("# Orders\n");
  });

  it("follows the theme mode without losing the buffer", () => {
    // Arrange
    const { rerender } = render(editorUnder("light"));
    const viewBefore = mountedView(LABEL);
    viewBefore.dispatch({ changes: { from: 0, insert: "edited " } });

    // Act
    rerender(editorUnder("dark"));

    // Assert
    const view = mountedView(LABEL);
    expect(view).toBe(viewBefore);
    expect(view.state.facet(EditorView.darkTheme)).toBe(true);
    expect(view.state.doc.toString()).toBe("edited # Orders\n");
  });

  it("runs the document on Mod-Enter when the surface gives onRun", () => {
    // Arrange
    const onRun = vi.fn();
    render(editorUnder("light", { onRun }));

    // Act
    pressModEnter(mountedView(LABEL));

    // Assert
    expect(onRun).toHaveBeenCalledExactlyOnceWith("# Orders\n");
  });

  it("claims no Mod-s when the surface has nothing to save", () => {
    // Arrange
    render(editorUnder("light", { onSave: undefined }));

    // Act
    const handled = runScopeHandlers(
      mountedView(LABEL),
      new KeyboardEvent("keydown", {
        key: "s",
        ctrlKey: true,
        cancelable: true,
      }),
      "editor",
    );

    // Assert
    expect(handled).toBe(false);
  });

  it("highlights with the language it is given", () => {
    // Arrange
    const doc = "# Orders\n";

    // Act
    const { unmount } = render(
      editorUnder("light", { doc, language: sqlLanguage }),
    );
    const sqlNames = syntaxNodeNames(mountedView(LABEL).state);
    unmount();
    render(editorUnder("light", { doc }));
    const pageNames = syntaxNodeNames(mountedView(LABEL).state);

    // Assert
    expect(pageNames).toContain("ATXHeading1");
    expect(sqlNames).not.toContain("ATXHeading1");
  });

  it("starts light when the mode is light", () => {
    // Arrange / Act
    render(editorUnder("light"));

    // Assert
    expect(mountedView(LABEL).state.facet(EditorView.darkTheme)).toBe(false);
  });
});
