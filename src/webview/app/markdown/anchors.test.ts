import { describe, expect, test } from "bun:test";
import { blockIdForCode, blockIdForParagraph } from "@mdreadr/domain";
import { anchorDisplayLabel, collectBlockIds } from "./anchors.ts";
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
