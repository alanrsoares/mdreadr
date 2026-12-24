import { afterEach, expect, spyOn, test } from "bun:test";
import { EditorView } from "@codemirror/view";
import { installEditBridge } from "./editorCommands.ts";

const original = {
  window: globalThis.window,
  document: globalThis.document,
  HTMLElement: globalThis.HTMLElement,
};

afterEach(() => {
  Object.assign(globalThis, original);
});

test("undo leaves an editor alone that only sits below the focused element", () => {
  class FakeElement {}
  const fallback: string[] = [];
  const bridge: { __MDREADR_EDIT__?: { undo: () => boolean } } = {};
  Object.assign(globalThis, {
    window: bridge,
    HTMLElement: FakeElement,
    document: {
      activeElement: new FakeElement(),
      execCommand: (command: string) => fallback.push(command) > 0,
    },
  });
  // What CodeMirror answers for the page body: the first editor in it.
  const find = spyOn(EditorView, "findFromDOM").mockReturnValue({
    dom: { contains: () => false },
  } as unknown as EditorView);

  installEditBridge();
  bridge.__MDREADR_EDIT__?.undo();
  find.mockRestore();

  expect(fallback).toEqual(["undo"]);
});
