import { afterEach, describe, expect, test } from "bun:test";
import { blockIdForCode, blockIdForParagraph } from "@mdreadr/domain";
import { anchorDisplayLabel, collectBlockIds, keepTaskFocus } from "./anchors.ts";
import { preprocessReaderMarkdown } from "./preprocess.ts";

describe("anchorDisplayLabel", () => {
  test("label wins over headingPath and kind", () => {
    expect(
      anchorDisplayLabel({
        kind: "paragraph",
        blockId: "x",
        label: "My label",
        headingPath: ["A", "B"],
      }),
    ).toBe("My label");
  });

  test("falls back to the heading path when there is no label", () => {
    expect(
      anchorDisplayLabel({
        kind: "heading",
        blockId: "x",
        headingPath: ["A", "B"],
      }),
    ).toBe("A › B");
  });

  test("falls back to kind when there is neither label nor headingPath", () => {
    expect(anchorDisplayLabel({ kind: "code", blockId: "x" })).toBe("code");
  });
});

describe("collectBlockIds", () => {
  const doc = ["# Title", "", "First paragraph.", "", "```ts", "const a = 1;", "```"].join("\n");

  test("covers headings, paragraphs and code blocks", () => {
    expect([...collectBlockIds(preprocessReaderMarkdown(doc))]).toEqual([
      "heading-title",
      blockIdForParagraph("First paragraph.", 0),
      blockIdForCode("const a = 1;", "ts", 0),
    ]);
  });

  test("an edited paragraph is the only id that differs across revisions", () => {
    const edited = doc.replace("First paragraph.", "First paragraph, revised.");

    const before = collectBlockIds(preprocessReaderMarkdown(doc));
    const after = collectBlockIds(preprocessReaderMarkdown(edited));
    const added = [...after].filter((id) => !before.has(id));

    expect(added).toEqual([blockIdForParagraph("First paragraph, revised.", 0)]);
  });

  test("an untouched revision has no changed ids", () => {
    const before = collectBlockIds(preprocessReaderMarkdown(doc));
    const after = collectBlockIds(preprocessReaderMarkdown(doc));

    expect([...after].filter((id) => !before.has(id))).toEqual([]);
  });
});

describe("keepTaskFocus", () => {
  const original = {
    document: globalThis.document,
    Node: globalThis.Node,
    requestAnimationFrame: globalThis.requestAnimationFrame,
  };
  afterEach(() => {
    Object.assign(globalThis, original);
  });

  const FOLLOWING = 4;
  const PRECEDING = 2;

  /** Ticks `ticked` while an editor stands in for the first of three tasks or
   *  the last, and says which box has focus once the editor is closed. */
  const focusAfter = (ticked: string, shown: string[], editorSide: number): string => {
    let focused = "none";
    const boxNamed = (name: string) =>
      ({ name, focus: () => (focused = name) }) as unknown as HTMLElement;
    const all = ["first", "second", "third"].map(boxNamed);
    const drawn = shown.map(boxNamed);
    let boxes = drawn;
    Object.assign(globalThis, {
      Node: { DOCUMENT_POSITION_FOLLOWING: FOLLOWING },
      document: {
        querySelectorAll: () => boxes,
        querySelector: () => ({ compareDocumentPosition: () => editorSide }),
      },
      requestAnimationFrame: (run: () => void) => run(),
    });

    keepTaskFocus(drawn[shown.indexOf(ticked)] as HTMLElement, () => {
      boxes = all;
      return true;
    });
    return focused;
  };

  test("a task below the editor that closes keeps focus", () => {
    expect(focusAfter("second", ["second", "third"], FOLLOWING)).toBe("second");
  });

  test("a task above the editor that closes keeps focus", () => {
    expect(focusAfter("second", ["first", "second"], PRECEDING)).toBe("second");
  });
});
