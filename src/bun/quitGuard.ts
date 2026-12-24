/** Asks the reader whether these Documents may lose their Drafts. */
type AskToDiscard = (names: readonly string[]) => Promise<boolean>;

/**
 * Stands between the reader and a quit that would lose a Draft. Drafts live in
 * the webview's memory only, so once the process goes they are gone.
 */
export function createQuitGuard(ask: AskToDiscard) {
  let unsaved: readonly string[] = [];
  /** What the reader agreed to lose. A Draft that came later is not in it. */
  let agreed: readonly string[] = [];
  let isAsking = false;

  const isAgreed = (): boolean =>
    unsaved.length <= agreed.length && unsaved.every((name) => agreed.includes(name));

  return {
    unsavedChanged(names: readonly string[]): void {
      unsaved = names;
    },
    /** Whether the app may go now. Spends the answer, so the next quit asks again. */
    mayLeave(): boolean {
      const isAllowed = isAgreed();
      agreed = [];
      return isAllowed;
    },
    /** Takes a yes back, when the quit it was given for did not happen. */
    forget(): void {
      agreed = [];
    },
    /** Asks if there is anything to lose, and again if a Draft came while it asked.
     *  `false` while the question is already up. */
    async confirm(): Promise<boolean> {
      if (unsaved.length === 0) return true;
      if (isAsking) return false;
      isAsking = true;
      try {
        agreed = [];
        while (!isAgreed()) {
          const names = unsaved;
          const isYes = await ask(names);
          agreed = isYes ? names : [];
          if (!isYes) return false;
        }
        return true;
      } finally {
        isAsking = false;
      }
    },
  };
}
