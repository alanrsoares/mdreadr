import { expect, it } from "bun:test";
import { tabAfterClosing } from "./tabs.ts";

it.each([
  ["a", "b"],
  ["b", "c"],
  ["c", "b"],
])("closing %p of a, b, c brings %p to the front", (closed, next) => {
  expect(tabAfterClosing(["a", "b", "c"], closed)).toBe(next);
});

it("leaves nothing in front after the only Tab closes", () => {
  expect(tabAfterClosing(["a"], "a")).toBeNull();
});
