import type { Ref } from "react";
import type { Extension } from "@codemirror/state";

/**
 * A mounted `CodeEditor`'s document, writable from outside the editor. The
 * editor still owns cursor, selection, scroll and undo: a write is one
 * transaction, as pasting over a selection of all is.
 */
export interface CodeEditorHandle {
  /**
   * Replaces the whole document and leaves the cursor at its end; a no-op
   * when the buffer already holds `text`, so a surface that writes back the
   * statement it just read keeps the caret a reader is typing at.
   */
  replaceDocument(text: string): void;
}

/** Props of `CodeEditor`, the source editor surface. */
export type CodeEditorProps = {
  /** The initial document. Later changes to this prop are ignored: the
   * editor owns its buffer so cursor, selection and scroll survive the
   * parent's re-renders. Write through `ref` to replace it. */
  doc: string;
  /** Accessible name of the editable region. */
  label: string;
  /** Builds the highlighting language when the editor mounts; a later change
   * to this prop is ignored, like `doc`. Defaults to the page-source grammar;
   * `sqlLanguage` gives a surface a bare SQL statement instead. */
  language?: () => Extension;
  /** Called with the whole document after every edit. */
  onChange?: (doc: string) => void;
  /** Called with the whole document on `Mod-s`. A surface with nothing to
   * save passes none and the key stays the browser's. */
  onSave?: (doc: string) => void;
  /** Called with the whole document on `Mod-Enter` — the run key of a
   * surface that executes what it holds, such as the query console. */
  onRun?: (doc: string) => void;
  /** Receives the mounted editor's writable document, for a surface an agent
   * writes into such as the query console. */
  ref?: Ref<CodeEditorHandle>;
};

/**
 * Read/write access to one page's source on the dev server. `file` is the
 * manifest's project-relative path, e.g. "pages/weekly-review.md". Both
 * methods reject with an error naming the file and the HTTP status.
 */
export interface PageSourcePort {
  read(file: string): Promise<string>;
  save(file: string, source: string): Promise<void>;
}

/**
 * Where the page editor's buffer stands against the file on disk.
 * `saving.editedDuringSave` remembers keystrokes typed while a `PUT` was in
 * flight, so a finished save never claims `saved` over unsaved text.
 */
export type EditorStatus =
  | { readonly kind: "loading" }
  | { readonly kind: "loadFailed"; readonly message: string }
  | { readonly kind: "clean" }
  | { readonly kind: "dirty" }
  | { readonly kind: "saving"; readonly editedDuringSave: boolean }
  | { readonly kind: "saved" }
  | { readonly kind: "saveFailed"; readonly message: string };

/** What happened to the buffer or its round-trip to the dev server. */
export type EditorStatusEvent =
  | { readonly type: "loaded" }
  | { readonly type: "loadFailed"; readonly message: string }
  | { readonly type: "edited" }
  | { readonly type: "saveStarted" }
  | { readonly type: "saveSucceeded" }
  | { readonly type: "saveFailed"; readonly message: string };
