import { afterEach, describe, expect, it, vi } from "vitest";
import { EditorView, runScopeHandlers } from "@codemirror/view";
import { editorKeymap } from "./editor-keymap";

let view: EditorView | null = null;

afterEach(() => {
  view?.destroy();
  view = null;
});

function mountWithKeymap(
  key: string,
  doc: string,
  onKey: (doc: string) => void,
) {
  view = new EditorView({ doc, extensions: [editorKeymap(key, onKey)] });
  return view;
}

/** jsdom's navigator is not a Mac, so CodeMirror reads `Mod` as Ctrl. */
function keydown(init: KeyboardEventInit): KeyboardEvent {
  return new KeyboardEvent("keydown", { cancelable: true, ...init });
}

describe("editorKeymap", () => {
  it("hands the whole document to its handler on Mod-s and claims the key", () => {
    // Arrange
    const onKey = vi.fn();
    const editor = mountWithKeymap("Mod-s", "# Weekly review\n", onKey);

    // Act
    const handled = runScopeHandlers(
      editor,
      keydown({ key: "s", ctrlKey: true }),
      "editor",
    );

    // Assert
    expect(handled).toBe(true);
    expect(onKey).toHaveBeenCalledExactlyOnceWith("# Weekly review\n");
  });

  it("binds Mod-Enter to the same handler shape", () => {
    // Arrange
    const onKey = vi.fn();
    const editor = mountWithKeymap("Mod-Enter", "select 1\n", onKey);

    // Act
    const handled = runScopeHandlers(
      editor,
      keydown({ key: "Enter", ctrlKey: true }),
      "editor",
    );

    // Assert
    expect(handled).toBe(true);
    expect(onKey).toHaveBeenCalledExactlyOnceWith("select 1\n");
  });

  it("leaves a plain s keystroke to the editor", () => {
    // Arrange
    const onKey = vi.fn();
    const editor = mountWithKeymap("Mod-s", "", onKey);

    // Act
    const handled = runScopeHandlers(editor, keydown({ key: "s" }), "editor");

    // Assert
    expect(handled).toBe(false);
    expect(onKey).not.toHaveBeenCalled();
  });
});
