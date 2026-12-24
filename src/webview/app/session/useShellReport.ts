import { ShellStateSchema } from "@mdreadr/domain";
import { APP_NAME } from "@mdreadr/shared/constants";
import { useEffect } from "react";
import type { ReaderApi } from "./reader-api.ts";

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
    api.reportShell(state).catch((error: unknown) => {
      api.log(`Could not report the window's state: ${String(error)}`);
    });
  }, [api, report]);
}
