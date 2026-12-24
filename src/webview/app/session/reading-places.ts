import { storageSet } from "@re-reduced/react";
import { readStoredJson, storageInterpreters } from "../state/storage.ts";

/** Where the reader stopped in a Document: the block under the fold, and how
 *  far into it, in pixels. The block and not a scroll offset, which means
 *  nothing once the text size or the window is different. */
export type ReadingPlace = { blockId: string; offset: number };

/** Oldest first, so the ones to forget are at the front. */
export type ReadingPlaces = readonly (readonly [path: string, place: ReadingPlace])[];

const STORAGE_KEY = "mdreadr-reading-places";
const MAX_PLACES = 100;

const isEntry = (raw: unknown): raw is [string, ReadingPlace] =>
  Array.isArray(raw) &&
  typeof raw[0] === "string" &&
  typeof raw[1]?.blockId === "string" &&
  typeof raw[1]?.offset === "number";

export const parseReadingPlaces = (raw: unknown): ReadingPlaces =>
  Array.isArray(raw) ? raw.filter(isEntry) : [];

/** The places with this Document's moved to the end, or gone when it is back at its top. */
export const withReadingPlace = (
  places: ReadingPlaces,
  path: string,
  place: ReadingPlace | null,
): ReadingPlaces => {
  const others = places.filter(([other]) => other !== path);
  return place ? [...others, [path, place] as const].slice(-MAX_PLACES) : others;
};

/** Held here once read: a write is debounced, so storage can be behind. */
let places: ReadingPlaces | null = null;
const current = (): ReadingPlaces => {
  places ??= readStoredJson(STORAGE_KEY, parseReadingPlaces);
  return places;
};

export const readingPlaceOf = (path: string): ReadingPlace | undefined =>
  current().find(([other]) => other === path)?.[1];

export function rememberReadingPlace(path: string, place: ReadingPlace | null): void {
  places = withReadingPlace(current(), path, place);
  storageInterpreters.storageSet(storageSet(STORAGE_KEY, places));
}
