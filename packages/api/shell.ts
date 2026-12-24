import type { ShellState } from "../domain/index.ts";

type ShellHandler = (state: ShellState) => void;

let handler: ShellHandler = () => {};

/**
 * What the webview tells the main process about its Documents. Drafts live in
 * the webview alone, and the window title and the question before quitting are
 * the main process's to show.
 */
export const shellService = {
  setHandler(next: ShellHandler) {
    handler = next;
  },
  stateChanged(state: ShellState) {
    handler(state);
  },
};
