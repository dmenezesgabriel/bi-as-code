import { keymap } from "@codemirror/view";
import type { Extension } from "@codemirror/state";

/**
 * Binds `key` (CodeMirror's `Mod-s`, `Mod-Enter`) to `onKey` with the current
 * document. `preventDefault` keeps the browser's own handling of the key —
 * the "Save page as" dialog for `Mod-s` — from firing even when a handler
 * declines it.
 *
 * @example
 * new EditorView({ extensions: [editorKeymap("Mod-s", (doc) => putPageSource(doc))] });
 */
export function editorKeymap(
  key: string,
  onKey: (doc: string) => void,
): Extension {
  return keymap.of([
    {
      key,
      preventDefault: true,
      run: (view) => {
        onKey(view.state.doc.toString());
        return true;
      },
    },
  ]);
}
