import { useEffect, useState } from "react";
import { useColorScheme } from "../theme/ColorSchemeContext.tsx";
import type { ColorScheme } from "../theme/color-scheme-container.ts";

export type DrawDiagram = (
  chart: string,
  colorScheme: ColorScheme,
  /** True once nobody is waiting for this drawing any more. */
  isCancelled: () => boolean,
) => Promise<string | undefined>;

type DiagramState =
  | { state: "loading"; svgContent: string | null; errorMessage: null }
  | { state: "ready"; svgContent: string; errorMessage: null }
  | { state: "error"; svgContent: null; errorMessage: string };

const CACHED_DRAWINGS = 64;

/**
 * Finished drawings, so a diagram that comes back (a mode toggle, an edit to
 * the block beside it) is on screen in the first frame at its full height,
 * instead of collapsing to "loading" and pushing the page around.
 */
const drawings = new Map<string, string>();

function remember(key: string, svg: string): void {
  drawings.set(key, svg);
  const [oldest] = drawings.keys();
  if (drawings.size > CACHED_DRAWINGS && oldest !== undefined) drawings.delete(oldest);
}

const ready = (svgContent: string): DiagramState => ({
  state: "ready",
  svgContent,
  errorMessage: null,
});

/**
 * Draws `chart` in the reader's own scheme: not the OS preference and not an
 * attribute read off the document, but the value the rest of the page is
 * painted from. `draw` must be a stable function; `kind` keeps two renderers'
 * drawings of the same text apart.
 */
export function useDiagram(kind: string, chart: string, draw: DrawDiagram): DiagramState {
  const { colorScheme } = useColorScheme();
  const key = `${kind}\n${colorScheme}\n${chart}`;
  const [diagram, setDiagram] = useState<DiagramState>(() => {
    const drawn = drawings.get(key);
    return drawn ? ready(drawn) : { state: "loading", svgContent: null, errorMessage: null };
  });

  useEffect(() => {
    const drawn = drawings.get(key);
    if (drawn) {
      setDiagram(ready(drawn));
      return;
    }

    let cancelled = false;
    draw(chart, colorScheme, () => cancelled).then(
      (svg) => {
        if (svg !== undefined) remember(key, svg);
        if (!cancelled && svg !== undefined) setDiagram(ready(svg));
      },
      (error: unknown) => {
        if (cancelled) return;
        const errorMessage = error instanceof Error ? error.message : "Diagram failed to render";
        setDiagram({ state: "error", svgContent: null, errorMessage });
      },
    );

    return () => {
      cancelled = true;
    };
    // The drawing already on screen stays up while the next one is prepared;
    // clearing it first would blank every diagram on the way through a toggle.
  }, [key, chart, colorScheme, draw]);

  return diagram;
}
