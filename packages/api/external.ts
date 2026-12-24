import { dirname, isAbsolute } from "node:path";
import { ResultAsync } from "@onrails/result";

export type ExternalOpenError =
  /** A scheme the reader will not hand to the OS. */
  | { _tag: "ExternalSchemeRejected"; url: string }
  /** The platform opener could not be run, or exited non-zero. */
  | { _tag: "ExternalOpenFailed"; url: string; message: string };

export type RevealError =
  | { _tag: "RevealNotFound"; path: string }
  | { _tag: "RevealFailed"; path: string; message: string };

/** Only what a Document legitimately links out to. Anything else (`file:`,
 *  `views:`, `javascript:`) would be handing arbitrary local execution to
 *  whatever markdown the reader happens to have opened. */
const ALLOWED_SCHEMES = new Set(["http:", "https:", "mailto:"]);

/** `open` on macOS, `xdg-open` on Linux: the OS decides which app handles it. */
const openerCommand = (url: string): string[] =>
  process.platform === "darwin" ? ["open", url] : ["xdg-open", url];

/** Finder can point at one file. A Linux desktop has no common way to, so there
 *  the folder opens. Neither ever opens the file itself. */
const revealCommand = (path: string): string[] =>
  process.platform === "darwin" ? ["open", "-R", path] : ["xdg-open", dirname(path)];

/** Runs the platform's opener, and rejects with what it said if it refused. */
async function runOpener(command: string[]): Promise<void> {
  const spawned = Bun.spawn(command, { stdout: "ignore", stderr: "pipe" });
  const code = await spawned.exited;
  if (code === 0) return;
  const stderr = await new Response(spawned.stderr).text();
  throw new Error(stderr.trim() || `opener exited with ${code}`);
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * Hands a link from a Document to the OS. The reader is a webview, so following
 * an external link in place would navigate the app off its own bundle and lose
 * the session; it goes to the system browser instead.
 */
export const openExternalUrl = (url: string): ResultAsync<string, ExternalOpenError> =>
  ResultAsync.fromPromise(
    (async () => {
      const parsed = URL.parse(url);
      if (!parsed || !ALLOWED_SCHEMES.has(parsed.protocol)) {
        throw { _tag: "ExternalSchemeRejected", url } satisfies ExternalOpenError;
      }
      await runOpener(openerCommand(parsed.href));
      return parsed.href;
    })(),
    (error) =>
      typeof error === "object" && error !== null && "_tag" in error
        ? (error as ExternalOpenError)
        : { _tag: "ExternalOpenFailed", url, message: messageOf(error) },
  );

/** Shows a file in the platform's file manager. */
export const revealFile = (path: string): ResultAsync<string, RevealError> =>
  ResultAsync.fromPromise(
    (async () => {
      if (!isAbsolute(path) || !(await Bun.file(path).exists())) {
        throw { _tag: "RevealNotFound", path } satisfies RevealError;
      }
      await runOpener(revealCommand(path));
      return path;
    })(),
    (error) =>
      typeof error === "object" && error !== null && "_tag" in error
        ? (error as RevealError)
        : { _tag: "RevealFailed", path, message: messageOf(error) },
  );
