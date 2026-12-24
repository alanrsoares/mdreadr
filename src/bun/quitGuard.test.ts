import { expect, test } from "bun:test";
import { createQuitGuard } from "./quitGuard.ts";

test("lets the app go when every Draft is saved, and asks nothing", async () => {
  const guard = createQuitGuard(() => {
    throw new Error("asked");
  });

  expect(guard.mayLeave()).toBe(true);
  expect(await guard.confirm()).toBe(true);
});

test("holds the app while a Draft is unsaved and the reader keeps it", async () => {
  const asked: string[][] = [];
  const guard = createQuitGuard(async (names) => {
    asked.push([...names]);
    return false;
  });
  guard.unsavedChanged(["notes.md"]);

  expect(guard.mayLeave()).toBe(false);
  expect(await guard.confirm()).toBe(false);
  expect(guard.mayLeave()).toBe(false);
  expect(asked).toEqual([["notes.md"]]);
});

test("a yes is good for one quit", async () => {
  const guard = createQuitGuard(async () => true);
  guard.unsavedChanged(["notes.md"]);

  expect(await guard.confirm()).toBe(true);
  expect(guard.mayLeave()).toBe(true);
  expect(guard.mayLeave()).toBe(false);
});

test("a yes for a quit that fell through is taken back", async () => {
  const guard = createQuitGuard(async () => true);
  guard.unsavedChanged(["notes.md"]);

  expect(await guard.confirm()).toBe(true);
  guard.forget();
  expect(guard.mayLeave()).toBe(false);
});

test("a second quit while the question is up does not ask twice", async () => {
  let answer: (isYes: boolean) => void = () => {};
  let asked = 0;
  const guard = createQuitGuard(() => {
    asked += 1;
    return new Promise((resolve) => {
      answer = resolve;
    });
  });
  guard.unsavedChanged(["notes.md"]);

  const first = guard.confirm();
  expect(await guard.confirm()).toBe(false);
  answer(true);
  expect(await first).toBe(true);
  expect(asked).toBe(1);
});

test("a yes does not cover a Draft that came after it", async () => {
  const guard = createQuitGuard(async () => true);
  guard.unsavedChanged(["notes.md"]);

  expect(await guard.confirm()).toBe(true);
  guard.unsavedChanged(["notes.md", "plan.md"]);
  expect(guard.mayLeave()).toBe(false);
});

test("a Draft that comes while the question is up is asked about too", async () => {
  const asked: (readonly string[])[] = [];
  const guard = createQuitGuard(async (names) => {
    asked.push(names);
    if (asked.length === 1) guard.unsavedChanged(["notes.md", "plan.md"]);
    return asked.length === 1;
  });
  guard.unsavedChanged(["notes.md"]);

  expect(await guard.confirm()).toBe(false);
  expect(asked).toEqual([["notes.md"], ["notes.md", "plan.md"]]);
  expect(guard.mayLeave()).toBe(false);
});

test("a no stays a no when the last Draft was saved while the question was up", async () => {
  const guard = createQuitGuard(async () => {
    guard.unsavedChanged([]);
    return false;
  });
  guard.unsavedChanged(["notes.md"]);

  expect(await guard.confirm()).toBe(false);
});
