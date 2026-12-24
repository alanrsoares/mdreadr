import { expect, test } from "bun:test";
import { parseStoredColorScheme, preferenceFor } from "./color-scheme-container.ts";

test("follows the desktop until the reader has chosen otherwise", () => {
  expect(parseStoredColorScheme(null)).toBe("system");
  expect(parseStoredColorScheme("dark")).toBe("dark");
  expect(parseStoredColorScheme("sepia")).toBe("system");
});

test("choosing the desktop's own appearance goes back to following it", () => {
  expect(preferenceFor("light", "dark")).toBe("light");
  expect(preferenceFor("dark", "dark")).toBe("system");
});
