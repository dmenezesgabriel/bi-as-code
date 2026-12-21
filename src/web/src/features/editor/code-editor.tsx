import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactElement,
} from "react";
import { basicSetup } from "codemirror";
import { Compartment, Prec, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { oneDark } from "@codemirror/theme-one-dark";
import { useThemeMode } from "../chrome/theme-mode";
import type { ThemeMode } from "../chrome/theme";
import { pageSourceLanguage } from "./page-source-language";
import { editorKeymap } from "./editor-keymap";
import type { CodeEditorProps } from "./types";

type EditorCallbacks = Pick<CodeEditorProps, "onChange" | "onSave" | "onRun">;

/** Light keeps `basicSetup`'s default highlight style; dark swaps in One Dark. */
function editorTheme(mode: ThemeMode): Extension {
  return mode === "dark" ? oneDark : [];
}

/**
 * The view's extensions. Callbacks go through `callbacks` so a parent
 * passing new closures never forces a rebuild of the view (and with it the
 * loss of cursor, selection and scroll). A surface binds only the keys it
 * gives a handler for: the page editor saves, the query console runs.
 */
function editorExtensions(
  label: string,
  language: () => Extension,
  themeSlot: Compartment,
  mode: ThemeMode,
  callbacks: { readonly current: EditorCallbacks },
): Extension[] {
  const { onSave, onRun } = callbacks.current;
  return [
    basicSetup,
    language(),
    // `Prec.highest` because `basicSetup`'s default keymap already binds
    // `Mod-Enter` to insert a blank line, and a surface's own run key has to
    // win over it.
    onSave === undefined
      ? []
      : Prec.highest(
          editorKeymap("Mod-s", (doc) => callbacks.current.onSave?.(doc)),
        ),
    onRun === undefined
      ? []
      : Prec.highest(
          editorKeymap("Mod-Enter", (doc) => callbacks.current.onRun?.(doc)),
        ),
    EditorView.updateListener.of((update) => {
      if (update.docChanged)
        callbacks.current.onChange?.(update.state.doc.toString());
    }),
    EditorView.contentAttributes.of({ "aria-label": label }),
    themeSlot.of(editorTheme(mode)),
  ];
}

/**
 * A CodeMirror editor for a source document: SQL highlighted inside
 * ```` ```sql ```` fences and widget tags closed the JSX way when
 * `language` is the default page-source grammar, bare SQL when it is
 * `sqlLanguage`, plus the app's light/dark mode and the keys the surface
 * binds — `Mod-s` to save, `Mod-Enter` to run. The editor owns its buffer —
 * `doc` seeds it once and `ref` replaces it wholesale.
 *
 * @example
 * <CodeEditor doc={source} label="Page source" onChange={markDirty} onSave={save} />
 * <CodeEditor doc="" label="SQL statement" language={sqlLanguage} onRun={run} ref={editor} />
 */
export function CodeEditor({
  doc,
  label,
  language = pageSourceLanguage,
  onChange,
  onSave,
  onRun,
  ref,
}: CodeEditorProps): ReactElement {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const mode = useThemeMode();
  // Mount-time inputs: the view is built once and must not rebuild when
  // the parent re-renders with a new `doc`, `label`, `language` or `mode`.
  const [initial] = useState(() => ({ doc, label, language, mode }));
  const [themeSlot] = useState(() => new Compartment());
  // Synced in an effect, not during render: React can replay or discard
  // uncommitted render work.
  const callbacks = useRef<EditorCallbacks>({ onChange, onSave, onRun });
  useEffect(() => {
    callbacks.current = { onChange, onSave, onRun };
  });

  useEffect(() => {
    const view = new EditorView({
      parent: hostRef.current ?? undefined,
      doc: initial.doc,
      extensions: editorExtensions(
        initial.label,
        initial.language,
        themeSlot,
        initial.mode,
        callbacks,
      ),
    });
    viewRef.current = view;
    return () => {
      viewRef.current = null;
      view.destroy();
    };
  }, [initial, themeSlot]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: themeSlot.reconfigure(editorTheme(mode)),
    });
  }, [mode, themeSlot]);

  // The only way into the buffer from outside: `doc` seeds it once and a
  // re-render must not clobber typing. One transaction, so undo restores what
  // was replaced, exactly as a paste over a selection of all would. Text the
  // buffer already holds is not a replacement: the console writes its own
  // statement back on every edit, and a rewrite would move the caret to the
  // end mid-word and defeat the editor's bracket auto-close.
  useImperativeHandle(
    ref,
    () => ({
      replaceDocument: (text: string) => {
        const view = viewRef.current;
        if (view === null) return;
        if (view.state.doc.toString() === text) return;
        view.dispatch({
          changes: { from: 0, to: view.state.doc.length, insert: text },
          selection: { anchor: text.length },
        });
      },
    }),
    [],
  );

  return <div ref={hostRef} className="h-full min-h-0 [&_.cm-editor]:h-full" />;
}
