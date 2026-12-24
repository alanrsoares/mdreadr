import { Button } from "@astryxdesign/core/Button";
import { useToast } from "@astryxdesign/core/Toast";
import { useCallback } from "react";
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
    (name: string, onDiscard: () => void) =>
      toast({
        type: "info",
        body: `${name} changed on disk. Save to keep your draft, or discard it to read the new version.`,
        isAutoHide: false,
        uniqueID: `disk-change-${name}`,
        endContent: <Button label="Discard draft" variant="ghost" size="sm" onClick={onDiscard} />,
      }),
    [toast],
  );

  return { showError, showSuccess, showDiskChange };
}
