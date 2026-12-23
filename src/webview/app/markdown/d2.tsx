import type { D2 } from "@terrastruct/d2";
import type { ColorScheme } from "../theme/color-scheme-container.ts";
import { DiagramViewer } from "./diagram-viewer.tsx";
import { createRenderTurns } from "./render-turns.ts";
import { type DrawDiagram, useDiagram } from "./useDiagram.ts";

/**
 * d2 ships numbered palettes rather than variables, so the reader's own tokens
 * cannot be handed over the way mermaid's can. The closest is picking the
 * palette that matches the scheme in force — and picking again when it changes.
 *
 * Naming both at once, as this used to, makes d2 emit one SVG carrying both and
 * switch between them on `prefers-color-scheme`: the diagram then follows the
 * operating system while the page around it follows the reader.
 */
const D2_THEME_ID: Record<ColorScheme, number> = { light: 0, dark: 200 };

/**
 * One instance for the whole app. Each one starts its own worker and compiles
 * its own copy of d2's 8 MB of WebAssembly, and nothing ever stops it, so an
 * instance per diagram cost a page of diagrams that much apiece.
 */
let d2Instance: Promise<D2> | undefined;
const loadD2 = (): Promise<D2> => {
  d2Instance ??= import("@terrastruct/d2").then(({ D2 }) => new D2());
  return d2Instance;
};

const takeD2Turn = createRenderTurns();

const drawD2: DrawDiagram = async (chart, colorScheme, isCancelled) => {
  const d2 = await loadD2();
  return takeD2Turn(async () => {
    if (isCancelled()) return undefined;

    const { diagram, renderOptions } = await d2.compile(chart);
    // After the spread, not before it: `compile` returns a `themeID` of its own,
    // so naming it first only to have it overwritten is how the theme came to be
    // whatever d2 felt like. Both ids get the same palette, so no branch inside
    // d2 can reach for the other one.
    return d2.render(diagram, {
      ...renderOptions,
      themeID: D2_THEME_ID[colorScheme],
      darkThemeID: D2_THEME_ID[colorScheme],
    });
  });
};

type D2ChartProps = { chart: string };

export const D2Chart = ({ chart }: D2ChartProps) => (
  <DiagramViewer {...useDiagram("d2", chart, drawD2)} label="D2 Diagram" />
);
