import type { D2 } from "@d2lang/d2";
import type { ColorScheme } from "../theme/color-scheme-container.ts";
import { d2ThemeOverrides, readDiagramPalette } from "./diagram-palette.ts";
import { DiagramViewer } from "./diagram-viewer.tsx";
import { type DrawDiagram, useDiagram } from "./useDiagram.ts";

/**
 * The numbered palette d2 starts from. The reader's own colours are laid over
 * it, so what it still decides is how d2 shades what it derives.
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
  d2Instance ??= import("@d2lang/d2").then(({ D2 }) => new D2());
  return d2Instance;
};

const drawD2: DrawDiagram = async (chart, colorScheme, isCancelled) => {
  const d2 = await loadD2();
  if (isCancelled()) return undefined;

  const { diagram, renderOptions } = await d2.compile(chart);
  // After the spread, not before it: `compile` returns a `themeID` of its own,
  // so naming it first only to have it overwritten is how the theme came to be
  // whatever d2 felt like. Both ids get the same palette, so no branch inside
  // d2 can reach for the other one.
  const palette = d2ThemeOverrides(readDiagramPalette(document.body, colorScheme));
  return d2.render(diagram, {
    ...renderOptions,
    // The frame around the drawing has a margin of its own; d2's 100 px on top of
    // it shrank the diagram to fit the empty space.
    pad: 24,
    themeID: D2_THEME_ID[colorScheme],
    darkThemeID: D2_THEME_ID[colorScheme],
    themeOverrides: palette,
    darkThemeOverrides: palette,
  });
};

type D2ChartProps = { chart: string };

export const D2Chart = ({ chart }: D2ChartProps) => (
  <DiagramViewer {...useDiagram("d2", chart, drawD2)} label="D2 Diagram" />
);
