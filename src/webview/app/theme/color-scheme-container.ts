import { defineContainer, storageSet } from "@re-reduced/react";
import { readStoredJson } from "../state/storage.ts";

export type ColorScheme = "light" | "dark";

/** What the reader asked for. `system` follows the desktop's own appearance,
 *  now and whenever it changes. */
export type ColorSchemePreference = ColorScheme | "system";

export const STORAGE_KEY = "mdreadr-color-scheme";

/** Accepts both the JSON the interpreter writes and the bare `dark` written
 *  before persistence moved into the container. */
export const parseStoredColorScheme = (raw: unknown): ColorSchemePreference =>
  raw === "light" || raw === "dark" ? raw : "system";

/** Asking for the appearance the desktop already has is asking to follow it. */
export const preferenceFor = (wanted: ColorScheme, system: ColorScheme): ColorSchemePreference =>
  wanted === system ? "system" : wanted;

export const colorSchemeContainer = defineContainer("color-scheme", {
  state: { colorScheme: readStoredJson(STORAGE_KEY, parseStoredColorScheme) },
  actions: (on) => ({
    colorSchemeChanged: on<ColorSchemePreference>((_s, colorScheme) => ({ colorScheme })),
  }),
  effects: (fx) => [
    fx.onChange(
      (s) => s.colorScheme.value,
      (colorScheme) => storageSet(STORAGE_KEY, colorScheme),
    ),
  ],
});
