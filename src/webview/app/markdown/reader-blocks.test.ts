import { describe, expect, test } from "bun:test";
import { parseMarkdown } from "@astryxdesign/core/Markdown/utils";
import {
  blockIdForCode,
  blockIdForList,
  blockIdForParagraph,
  blockIdForTable,
} from "@mdreadr/domain";
import { Glob } from "bun";
import { preprocessReaderMarkdown } from "./preprocess.ts";
import { blockIdsIn, readerBlocks, reuseBlocks } from "./reader-blocks.ts";

const blocksOf = (...lines: string[]) => readerBlocks(preprocessReaderMarkdown(lines.join("\n")));

const idsOf = (...lines: string[]) => blocksOf(...lines).flatMap(blockIdsIn);

const rootDir = `${import.meta.dir}/../../../..`;
const documents = [...new Glob("{*.md,docs/**/*.md}").scanSync(rootDir)];

describe("readerBlocks", () => {
  test.each(documents)("draws %s block by block exactly as it parses whole", async (path) => {
    const prepared = preprocessReaderMarkdown(await Bun.file(`${rootDir}/${path}`).text());
    const alone = readerBlocks(prepared).flatMap(({ source, definitions }) =>
      parseMarkdown(`${source}\n\n${definitions}`, { autolink: "gfm" }),
    );
    expect(alone).toEqual(parseMarkdown(prepared, { autolink: "gfm" }));
  });

  test("gives every kind of block its own Anchor, in document order", () => {
    const blocks = blocksOf(
      "# Document",
      "",
      "Intro",
      "",
      "- One",
      "- Two",
      "",
      "| A | B |",
      "| --- | --- |",
      "| 1 | 2 |",
      "",
      "```ts",
      "const x = 1",
      "```",
    );
    expect(blocks.flatMap(blockIdsIn)).toEqual([
      "heading-document",
      blockIdForParagraph("Intro", 0),
      blockIdForList("One\nTwo", 0),
      blockIdForTable("A | B\n1 | 2", 0),
      blockIdForCode("const x = 1", "ts", 0),
    ]);
    expect(blocks.map((block) => block.kind)).toEqual(["flow", "flow", "list", "table", "flow"]);
  });

  test("numbers repeated blocks and keeps every key unique", () => {
    const blocks = blocksOf("Same", "", "Same", "", "---", "", "Mid", "", "---");
    expect(blocks.flatMap(blockIdsIn).slice(0, 2)).toEqual([
      blockIdForParagraph("Same", 0),
      blockIdForParagraph("Same", 1),
    ]);
    expect(new Set(blocks.map((block) => block.key)).size).toBe(blocks.length);
  });

  test("a comment in a shell fence does not shift the headings after it", () => {
    expect(idsOf("# Setup", "", "```bash", "# install", "```", "", "## Usage")).toEqual([
      "heading-setup",
      blockIdForCode("# install", "bash", 0),
      "heading-usage",
    ]);
  });

  test("blocks drawn by their own renderer take no Anchor and shift no id", () => {
    expect(
      idsOf(
        "```mermaid",
        "graph TD",
        "```",
        "",
        '<div align="center">',
        "",
        "# Hero",
        "",
        "</div>",
      ),
    ).toEqual([]);
  });

  test("a blockquote hands each child its Anchor by position", () => {
    const [quote] = blocksOf("> One", ">", "> - a list", ">", "> Two", ">", "> > Nested");
    expect(quote?.slot.children?.map((slot) => slot.anchor?.blockId)).toEqual([
      blockIdForParagraph("One", 0),
      undefined,
      blockIdForParagraph("Two", 0),
      undefined,
    ]);
  });

  test("carries the heading trail", () => {
    const trails = blocksOf("# A", "", "## B", "", "### C", "", "## D").map(
      (block) => block.slot.anchor?.headingPath,
    );
    expect(trails).toEqual([["A"], ["A", "B"], ["A", "B", "C"], ["A", "D"]]);
  });

  test("a reference link still resolves when a list comes between it and its definition", () => {
    const [paragraph] = blocksOf("See [docs][d].", "", "- item", "", "[d]: https://example.com");
    const [parsed] = parseMarkdown(`${paragraph?.source}\n\n${paragraph?.definitions}`);
    expect(JSON.stringify(parsed)).toContain("https://example.com");
  });
});

describe("reuseBlocks", () => {
  const before = blocksOf("# Title", "", "First", "", "Second", "", "- item");

  test("an edit to one block hands back every other block untouched", () => {
    const after = reuseBlocks(
      before,
      blocksOf("# Title", "", "Edited", "", "Second", "", "- item"),
    );
    expect(after.map((block) => before.includes(block))).toEqual([true, false, true, true]);
  });

  test("a formatting change that keeps the text, and so the id, is still a change", () => {
    const after = reuseBlocks(
      before,
      blocksOf("# Title", "", "**First**", "", "Second", "", "- item"),
    );
    expect(after.map((block) => before.includes(block))).toEqual([true, false, true, true]);
    expect(after[1]?.key).toBe(before[1]?.key ?? "");
  });
});
