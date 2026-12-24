import { expect, test } from "bun:test";

const artwork = await Bun.file(`${import.meta.dir}/../assets/reader-logo.svg`).text();

// A line without `--i` makes its whole `animation` invalid, so it would show
// from the first frame, on top of the closed book.
test("every line of the book can be inked in turn", () => {
  const detail = artwork.slice(artwork.indexOf('<g id="detail"'));
  const lines = detail.match(/<path[^>]*>/g) ?? [];

  expect(lines.length).toBeGreaterThan(0);
  for (const line of lines) {
    expect(line).toContain('pathLength="1"');
    expect(line).toMatch(/style="--i:\d+"/);
  }
});

test("the parts the stylesheet moves are in the artwork", () => {
  for (const id of ["tile-shape", "book", "leaf", "leaf-page", "mark"]) {
    expect(artwork).toContain(`id="${id}"`);
  }
});
