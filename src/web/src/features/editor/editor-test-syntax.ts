import { ensureSyntaxTree } from "@codemirror/language";
import { EditorState, type Extension } from "@codemirror/state";

type SyntaxTree = NonNullable<ReturnType<typeof ensureSyntaxTree>>;

/** A state for `doc` parsed with `extensions`, for asserting on its tree. */
export function parsedState(doc: string, extensions: Extension[]): EditorState {
  return EditorState.create({ doc, extensions });
}

/** `state`'s tree, parsed to the end of the document (5000 ms is a bound
 * no fixture here reaches; the default 50 ms truncates a larger one). */
function syntaxTreeOf(state: EditorState): SyntaxTree {
  const doc = state.doc.toString();
  const tree = ensureSyntaxTree(state, doc.length, 5000);
  if (!tree) throw new Error(`no syntax tree for doc ${JSON.stringify(doc)}`);
  return tree;
}

/** Every node name in `state`'s tree, outermost first. */
export function syntaxNodeNames(state: EditorState): string[] {
  const names: string[] = [];
  syntaxTreeOf(state).iterate({ enter: (node) => void names.push(node.name) });
  return names;
}

/**
 * The innermost node starting at `text`'s first character. `resolveInner`
 * enters the overlay trees nested-language parsers mount on a fence, which
 * a plain `iterate` over the outer tree skips.
 */
export function syntaxNodeAt(state: EditorState, text: string): string {
  const doc = state.doc.toString();
  const at = doc.indexOf(text);
  if (at < 0) throw new Error(`doc ${JSON.stringify(doc)} has no ${text}`);
  return syntaxTreeOf(state).resolveInner(at, 1).name;
}
