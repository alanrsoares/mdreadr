import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import type { ShellState } from "@mdreadr/domain";
import { createShellReporter } from "./useShellReport.ts";

const clean: ShellState = { document: "a.md", unsaved: [] };
const dirty: ShellState = { document: "a.md", unsaved: ["a.md"] };

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
});

const settle = async (): Promise<void> => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};

/** Lets the pending report settle, then runs the wait before the next one. */
async function nextTry(): Promise<void> {
  await settle();
  jest.runOnlyPendingTimers();
  await settle();
}

/** An API whose first `failures` reports are lost. */
function flakyApi(failures: number) {
  const sent: ShellState[] = [];
  return {
    sent,
    log: () => {},
    reportShell: async (state: ShellState) => {
      sent.push(state);
      if (sent.length <= failures) throw new Error("lost");
    },
  };
}

test("a lost report is sent again until it arrives, and then no more", async () => {
  const api = flakyApi(2);
  createShellReporter(api)(dirty);
  for (let i = 0; i < 5; i++) await nextTry();

  expect(api.sent).toEqual([dirty, dirty, dirty]);
});

test("a lost report that a newer one replaced is not sent again", async () => {
  const api = flakyApi(1);
  const report = createShellReporter(api);
  report(clean);
  await settle();
  report(dirty);
  for (let i = 0; i < 3; i++) await nextTry();

  expect(api.sent).toEqual([clean, dirty]);
});

test("a newer report waits for the one on its way, so it is heard last", async () => {
  const first = Promise.withResolvers<void>();
  const heard: ShellState[] = [];
  const report = createShellReporter({
    log: () => {},
    reportShell: async (state) => {
      if (state === clean) await first.promise;
      heard.push(state);
    },
  });
  report(clean);
  report(dirty);
  await settle();
  first.resolve();
  await settle();

  expect(heard).toEqual([clean, dirty]);
});
