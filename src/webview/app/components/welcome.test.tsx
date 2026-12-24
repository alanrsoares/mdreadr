import { afterEach, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { Welcome } from "./Welcome.tsx";

const originalWindow = globalThis.window;

afterEach(() => {
  globalThis.window = originalWindow;
});

const renderWelcome = (prefersReducedMotion: boolean) => {
  globalThis.window = {
    matchMedia: () => ({ matches: prefersReducedMotion }),
  } as unknown as typeof globalThis.window;
  return renderToStaticMarkup(<Welcome isOpening={false} onOpen={() => {}} />);
};

test("the book opens at launch", () => {
  expect(renderWelcome(false)).toContain("data-opening");
});

// The attribute alone would play the animation when motion is allowed again.
test("with reduced motion the book is open from the start", () => {
  expect(renderWelcome(true)).not.toContain("data-opening");
});
