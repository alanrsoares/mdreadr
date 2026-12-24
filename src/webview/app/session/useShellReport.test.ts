import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import type { ShellState } from "@mdreadr/domain";
import { reportUntilHeard } from "./useShellReport.ts";

const state: ShellState = { document: "a.md", unsaved: ["a.md"] };

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

/** An API whose first `failures` reports are lost. */
function flakyApi(failures: number) {
  const heard: ShellState[] = [];
  let calls = 0;
  return {
    heard,
    calls: () => calls,
    log: () => {},
    reportShell: async (next: ShellState) => {
      calls += 1;
      if (calls <= failures) throw new Error("lost");
      heard.push(next);
    },
  };
}

/** Lets the pending report settle, then runs the wait before the next one. */
async function nextTry(): Promise<void> {
  for (let i = 0; i < 5; i++) await Promise.resolve();
  jest.runOnlyPendingTimers();
}

test("a lost report is sent again until it arrives, and then no more", async () => {
  const api = flakyApi(2);
  reportUntilHeard(api, state);
  for (let i = 0; i < 5; i++) await nextTry();

  expect(api.heard).toEqual([state]);
  expect(api.calls()).toBe(3);
});

test("a report that a newer one replaced is not sent again", async () => {
  const api = flakyApi(9);
  const stop = reportUntilHeard(api, state);
  stop();
  for (let i = 0; i < 3; i++) await nextTry();

  expect(api.calls()).toBe(1);
});
