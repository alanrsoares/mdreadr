import { afterAll, beforeAll, expect, test } from "bun:test";
import { placeAtFold } from "./useOpeningPlace.ts";

const originalHTMLElement = globalThis.HTMLElement;
beforeAll(() => {
  globalThis.HTMLElement = class {} as unknown as typeof HTMLElement;
});
afterAll(() => {
  globalThis.HTMLElement = originalHTMLElement;
});

/** A page scrolled so that its blocks start at these heights; the fold is at 0. */
const pageWith = (tops: number[]) =>
  ({
    querySelector: () => null,
    getBoundingClientRect: () => ({ top: 0 }),
    querySelectorAll: () =>
      tops.map((top, index) => ({
        dataset: { blockId: `b${index}` },
        getBoundingClientRect: () => ({ top }),
      })),
  }) as unknown as HTMLElement;

test.each([
  [[-300, -200, -40, 60, 160], { blockId: "b2", offset: 40 }],
  [[-300, -200, -100], { blockId: "b2", offset: 100 }],
  [[-50, 0, 0, 80], { blockId: "b2", offset: 0 }],
  [[20, 120], null],
  [[], null],
])("the place in %p is the last block at or above the fold", (tops, place) => {
  expect(placeAtFold(pageWith(tops))).toEqual(place);
});
