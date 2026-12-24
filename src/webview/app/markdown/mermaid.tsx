import { mermaidThemeVariables, readDiagramPalette } from "./diagram-palette.ts";
import { DiagramViewer } from "./diagram-viewer.tsx";
import { createRenderTurns } from "./render-turns.ts";
import { type DrawDiagram, useDiagram } from "./useDiagram.ts";

const takeMermaidTurn = createRenderTurns();

const drawMermaid: DrawDiagram = async (chart, colorScheme, isCancelled) => {
  const id = `mermaid-${crypto.randomUUID()}`;
  // Mermaid mounts a scratch element for measurement; give it an offscreen host we own
  // so a throwing render cannot leave orphans parented to <body>.
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText =
    "position:absolute;left:-9999px;top:0;width:0;height:0;overflow:hidden;pointer-events:none";
  document.body.appendChild(host);

  try {
    const mermaid = await import("mermaid");
    // Configuring and rendering are one turn: the configuration is global, so
    // anything that gets between them renders this diagram in someone else's
    // palette.
    return await takeMermaidTurn(async () => {
      // A superseded drawing must not write the configuration on its way out:
      // the import it was waiting on can resolve after the scheme has already
      // moved on.
      if (isCancelled()) return undefined;

      mermaid.default.initialize({
        startOnLoad: false,
        // `base` derives its colours from what it is given; every other theme
        // brings its own, which is the pair of palettes this used to have.
        theme: "base",
        themeVariables: mermaidThemeVariables(readDiagramPalette(host, colorScheme)),
        // The diagram's own frontmatter is applied after this, and would
        // otherwise be free to name a theme of its own — a document could hand
        // itself colours the reader's page never agreed to.
        secure: ["theme", "themeVariables"],
      });
      // parse() turns syntax errors into a clean rejection before any DOM is
      // created
      await mermaid.default.parse(chart);
      return (await mermaid.default.render(id, chart, host)).svg;
    });
  } finally {
    host.remove();
    document.getElementById(id)?.remove();
    document.getElementById(`d${id}`)?.remove();
  }
};

type MermaidChartProps = { chart: string };

/** A scheme change redraws: mermaid bakes the colours into the SVG, so there is
 *  nothing to restyle afterwards. */
export const MermaidChart = ({ chart }: MermaidChartProps) => (
  <DiagramViewer {...useDiagram("mermaid", chart, drawMermaid)} label="Mermaid Diagram" />
);
