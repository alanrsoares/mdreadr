import { redo, undo } from "@codemirror/commands";
import { EditorView } from "@codemirror/view";
import { getNearestEditorFromDOMNode, REDO_COMMAND, UNDO_COMMAND } from "lexical";

/**
 * Bridges the native Edit menu to the webview's undo/redo.
 *
 * The menu items used to rely on macOS roles, which dispatch `undo:`/`redo:`
 * down the responder chain into WebKit's own editing stack. CodeMirror and
 * Lexical each keep a separate history, so that route meant two competing undo
 * stacks reconciling by accident, and no route at all on Linux, where those
 * selectors don't exist. Instead the menu now sends an explicit action that the
 * bun process forwards here, so there is exactly one history and both platforms
 * behave the same.
 */

const GLOBAL_KEY = "__MDREADR_EDIT__";

type Direction = "undo" | "redo";

// Focus decides the target, and is asked rather than kept: every Tab has its
// own editors, and only the one the caret is in is the one the reader means.
// Any other field (note composer, search) has only the browser's own stack.
function run(direction: Direction): boolean {
  const focused = document.activeElement;
  if (focused instanceof HTMLElement) {
    // `findFromDOM` looks below the element too, and with nothing focused that
    // is the whole page: it would answer with the editor of a hidden Tab.
    const source = EditorView.findFromDOM(focused);
    if (source?.dom.contains(focused)) return (direction === "undo" ? undo : redo)(source);

    const write = getNearestEditorFromDOMNode(focused);
    if (write) {
      return write.dispatchCommand(direction === "undo" ? UNDO_COMMAND : REDO_COMMAND, undefined);
    }
  }
  try {
    return document.execCommand(direction);
  } catch {
    return false;
  }
}

type EditBridge = Record<Direction, () => boolean>;

/** Exposes the bridge on `window` so the bun process can call it by name. */
export function installEditBridge(): void {
  const bridge: EditBridge = { undo: () => run("undo"), redo: () => run("redo") };
  (window as unknown as Record<string, EditBridge>)[GLOBAL_KEY] = bridge;
}
