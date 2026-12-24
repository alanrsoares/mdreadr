/** Asks the reader whether these Documents may lose their Drafts. */
type AskToDiscard = (names: readonly string[]) => Promise<boolean>;

/**
 * Stands between the reader and a quit that would lose a Draft. Drafts live in
 * the webview's memory only, so once the process goes they are gone.
 */
export function createQuitGuard(ask: AskToDiscard) {
  let unsaved: readonly string[] = [];
  let isConfirmed = false;
  let isAsking = false;

  return {
    unsavedChanged(names: readonly string[]): void {
      unsaved = names;
    },
    /** Whether the app may go now. Spends the answer, so the next quit asks again. */
    mayLeave(): boolean {
      const isAllowed = unsaved.length === 0 || isConfirmed;
      isConfirmed = false;
      return isAllowed;
    },
    /** Takes a yes back, when the quit it was given for did not happen. */
    forget(): void {
      isConfirmed = false;
    },
    /** Asks if there is anything to lose. `false` while the question is already up. */
    async confirm(): Promise<boolean> {
      if (unsaved.length === 0) return true;
      if (isAsking) return false;
      isAsking = true;
      try {
        isConfirmed = await ask(unsaved);
        return isConfirmed;
      } finally {
        isAsking = false;
      }
    },
  };
}
