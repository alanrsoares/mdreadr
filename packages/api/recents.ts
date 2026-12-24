import { okAsync, ResultAsync } from "@onrails/result";
import { z } from "zod";
import { configFilePath, ensureConfigDir } from "./config-paths.ts";

const RECENTS_FILENAME = "recents.json";
const MAX_RECENTS = 20;

const RecentsSchema = z.object({
  paths: z.array(z.string()),
});

export type RecentsError = { _tag: "RecentsIo"; message: string };

const recentsPath = (): string => configFilePath(RECENTS_FILENAME);

export const loadRecents = (): ResultAsync<string[], RecentsError> =>
  ResultAsync.fromPromise(
    (async () => {
      const file = Bun.file(recentsPath());
      if (!(await file.exists())) {
        return [] as string[];
      }
      // A file cut short by a crash reads as an empty list, like one of the
      // wrong shape: opening a Document touches recents, so an error here would
      // refuse every open until someone deleted the file.
      const raw: unknown = await file.json().catch(() => null);
      const parsed = RecentsSchema.safeParse(raw);
      if (!parsed.success) {
        return [] as string[];
      }
      const paths = parsed.data.paths;
      const existingPaths: string[] = [];
      for (const p of paths) {
        if (await Bun.file(p).exists()) {
          existingPaths.push(p);
        }
      }
      if (existingPaths.length !== paths.length) {
        await ensureConfigDir();
        await Bun.write(
          recentsPath(),
          JSON.stringify({ paths: existingPaths.slice(0, MAX_RECENTS) }, null, 2),
        );
      }
      return existingPaths;
    })(),
    (error) => ({
      _tag: "RecentsIo",
      message: error instanceof Error ? error.message : String(error),
    }),
  );

export const saveRecents = (paths: string[]): ResultAsync<void, RecentsError> =>
  ResultAsync.fromPromise(
    (async () => {
      await ensureConfigDir();
      await Bun.write(
        recentsPath(),
        JSON.stringify({ paths: paths.slice(0, MAX_RECENTS) }, null, 2),
      );
    })(),
    (error) => ({
      _tag: "RecentsIo",
      message: error instanceof Error ? error.message : String(error),
    }),
  );

export const touchRecent = (path: string): ResultAsync<string[], RecentsError> =>
  loadRecents().andThen((paths) => {
    const next = [path, ...paths.filter((item) => item !== path)].slice(0, MAX_RECENTS);
    return saveRecents(next).map(() => next);
  });

/** Drops one path from the list. A path that is not in it is not an error:
 *  the caller wanted it gone, and it is. */
export const forgetRecent = (path: string): ResultAsync<string[], RecentsError> =>
  loadRecents().andThen((paths) => {
    const next = paths.filter((item) => item !== path);
    return saveRecents(next).map(() => next);
  });

export const readRecents = (): ResultAsync<string[], RecentsError> =>
  loadRecents().orElse(() => okAsync([]));

export const toRecentsHttpError = (error: RecentsError): { error: string } => ({
  error: error.message,
});
