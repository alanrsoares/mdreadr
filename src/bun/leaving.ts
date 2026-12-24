import { type ElectrobunEvent, Utils } from "electrobun/main";
import { createQuitGuard } from "./quitGuard.ts";

const KEEP_EDITING = 0;
const QUIT_WITHOUT_SAVING = 1;

/** The app's one quit guard: a close, a quit and an update all pass through it. */
export const quitGuard = createQuitGuard(async (names) => {
  const { response } = await Utils.showMessageBox({
    type: "warning",
    title: "Unsaved changes",
    // All of it in `message`: macOS does not show `detail`.
    message:
      names.length === 1
        ? `${names[0]} has unsaved changes. They are lost if you quit now.`
        : `These documents have unsaved changes. They are lost if you quit now.\n\n${names.join("\n")}`,
    buttons: ["Keep Editing", "Quit Without Saving"],
    defaultId: KEEP_EDITING,
    cancelId: KEEP_EDITING,
  });
  return response === QUIT_WITHOUT_SAVING;
});

/** The window and the app both ask before they go, and take a `false` here. */
export type LeaveEvent = Pick<ElectrobunEvent<unknown, { allow: boolean }>, "response">;

/**
 * Answers a close or a quit. A veto has to be given before this returns, and
 * the message box cannot open until it has: the native side is waiting on the
 * answer, and the box needs the same thread.
 */
export function holdUnsavedWork(event: LeaveEvent): void {
  if (quitGuard.mayLeave()) return;
  event.response = { allow: false };
  setTimeout(() => {
    void quitGuard.confirm().then((isConfirmed) => {
      if (isConfirmed) Utils.quit();
    });
  }, 0);
}
