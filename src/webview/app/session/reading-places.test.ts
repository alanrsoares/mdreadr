import { expect, test } from "bun:test";
import { parseReadingPlaces, type ReadingPlaces, withReadingPlace } from "./reading-places.ts";

const place = { blockId: "p-1", offset: 12 };

test("moves a Document's place to the end when it is read again", () => {
  const places: ReadingPlaces = [
    ["/a.md", place],
    ["/b.md", place],
  ];

  expect(withReadingPlace(places, "/a.md", { blockId: "p-9", offset: 0 })).toEqual([
    ["/b.md", place],
    ["/a.md", { blockId: "p-9", offset: 0 }],
  ]);
});

test("forgets the place of a Document that is back at its top", () => {
  expect(withReadingPlace([["/a.md", place]], "/a.md", null)).toEqual([]);
});

test("keeps the last hundred", () => {
  let places: ReadingPlaces = [];
  for (let index = 0; index < 120; index += 1) {
    places = withReadingPlace(places, `/${index}.md`, place);
  }

  expect(places).toHaveLength(100);
  expect(places[0]?.[0]).toBe("/20.md");
});

test.each([undefined, null, "x", {}, [1], [["/a.md"]], [["/a.md", { blockId: 1, offset: 0 }]]])(
  "reads %p from storage as no places",
  (raw) => {
    expect(parseReadingPlaces(raw)).toEqual([]);
  },
);
