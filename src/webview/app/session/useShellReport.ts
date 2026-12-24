import { type ShellState, ShellStateSchema } from "@mdreadr/domain";
import { APP_NAME } from "@mdreadr/shared/constants";
import { useEffect, useMemo } from "react";
import type { ReaderApi } from "./reader-api.ts";

const RETRY_MS = 2000;

/**
 * Sends the newest state, one report at a time and until it arrives. A quit is
 * answered from the last report the main process heard, so a lost one, or an
 * older one that came in late, would let a Draft go without a question.
 */
export function createShellReporter(
  api: Pick<ReaderApi, "reportShell" | "log">,
): (state: ShellState) => void {
  let next: ShellState | null = null;
  let isSending = false;

  const send = async () => {
    if (isSending) return;
    isSending = true;
    while (next) {
      const state = next;
      try {
        await api.reportShell(state);
        if (next === state) next = null;
      } catch (error) {
        api.log(`Could not report the window's state: ${String(error)}`);
        await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
      }
    }
    isSending = false;
  };

  return (state) => {
    next = state;
    void send();
  };
}

/**
 * Tells the main process what the window holds: the name to put on it, and the
 * Drafts a quit would lose. Reported on every change rather than asked for,
 * because the main process has to answer a quit before it could ask.
 */
export function useShellReport(
  api: ReaderApi,
  document: string | null,
  unsaved: readonly string[],
): void {
  const report = useMemo(() => createShellReporter(api), [api]);
  // A string, so an equal list on the next render is not a new report.
  const reported = JSON.stringify({ document, unsaved });

  useEffect(() => {
    const state = ShellStateSchema.parse(JSON.parse(reported));
    window.document.title = state.document ?? APP_NAME;
    report(state);
  }, [report, reported]);
}
