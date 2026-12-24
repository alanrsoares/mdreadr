import { Button } from "@astryxdesign/core/Button";
import { useToast } from "@astryxdesign/core/Toast";
import { useCallback } from "react";
import { pathFileName } from "../components/path-display.ts";
import { apiErrorMessage } from "../session/reader-api.ts";

const errorMessage = (error: unknown): string =>
  error instanceof Error ? error.message : apiErrorMessage(error);

export function useMutationToast() {
  const toast = useToast();

  const showError = useCallback(
    (action: string, error: unknown) => {
      toast({
        type: "error",
        body: `${action} failed: ${errorMessage(error)}`,
        isAutoHide: false,
        uniqueID: `error-${action}`,
      });
    },
    [toast],
  );

  const showSuccess = useCallback(
    (message: string) => {
      toast({ type: "info", body: message, uniqueID: `success-${message}` });
    },
    [toast],
  );

  /** A Document with a Draft changed on disk. Returns what takes the notice down. */
  const showDiskChange = useCallback(
    (path: string, onDiscard: () => void) =>
      toast({
        type: "info",
        body: `${pathFileName(path)} changed on disk. Save to keep your draft, or discard it to read the new version.`,
        isAutoHide: false,
        // The path: two open Documents can share a file name.
        uniqueID: `disk-change-${path}`,
        endContent: <Button label="Discard draft" variant="ghost" size="sm" onClick={onDiscard} />,
      }),
    [toast],
  );

  return { showError, showSuccess, showDiskChange };
}
