import { mkdir } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";

/**
 * The home directory mdreadr writes under.
 *
 * Under `bun test` it is a scratch directory: a suite that starts the server or
 * opens a fixture was rewriting the developer's own agent configs and recents.
 * One per process, because parallel test workers would write over each other.
 */
export const homeDir = (): string =>
  process.env.NODE_ENV === "test"
    ? `${tmpdir()}/mdreadr-test-home-${process.pid}`
    : (process.env.HOME ?? homedir());

/**
 * Everything mdreadr keeps between launches lives here: recents, the window
 * frame, the open Tabs.
 */
export const configDir = (): string =>
  process.env.MDREADR_CONFIG_DIR || `${homeDir()}/.config/mdreadr`;

export const configFilePath = (filename: string): string => `${configDir()}/${filename}`;

export async function ensureConfigDir(): Promise<void> {
  await mkdir(configDir(), { recursive: true });
}
