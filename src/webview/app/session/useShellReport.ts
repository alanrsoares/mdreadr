import { type ShellState, ShellStateSchema } from "@mdreadr/domain";
import { APP_NAME } from "@mdreadr/shared/constants";
import { useEffect } from "react";
import type { ReaderApi } from "./reader-api.ts";

const RETRY_MS = 2000;

/**
 * Sends the state until it arrives: a quit is answered from the last report, so
 * a lost one would let a Draft go without a question. Returns what stops it.
 */
export function reportUntilHeard(
  api: Pick<ReaderApi, "reportShell" | "log">,
  state: ShellState,
): () => void {
  let isStopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const send = () => {
    api.reportShell(state).catch((error: unknown) => {
      api.log(`Could not report the window's state: ${String(error)}`);
      if (!isStopped) timer = setTimeout(send, RETRY_MS);
    });
  };
  send();

  return () => {
    isStopped = true;
    clearTimeout(timer);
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
  // A string, so an equal list on the next render is not a new report.
  const report = JSON.stringify({ document, unsaved });

  useEffect(() => {
    const state = ShellStateSchema.parse(JSON.parse(report));
    window.document.title = state.document ?? APP_NAME;
    return reportUntilHeard(api, state);
  }, [api, report]);
}
