/**
 * Renders the app icon into the icon.iconset folder electrobun's macOS build
 * consumes (converted to .icns via iconutil at build time), plus a single
 * icon.png for the Linux desktop entry.
 *
 * The artwork is drawn on Apple's 1024 template, so the tile already has the
 * margin and the corner macOS expects and is rendered edge to edge.
 *
 * Usage: bun run scripts/build-icons.ts
 */
import { Resvg } from "@resvg/resvg-js";

const SVG_PATH = "src/webview/app/assets/reader-logo.svg";
const ICONSET_DIR = "icon.iconset";
const LINUX_ICON = "icon.png";

/** At and below this many pixels the text on the pages turns to dirt, so the
 *  icon is the open book alone. */
const PLAIN_UP_TO = 32;

const svg = await Bun.file(SVG_PATH).text();
const plainSvg = svg.replace(/<g id="detail"[\s\S]*<\/g>(?=\s*<\/svg>)/, "");
if (plainSvg === svg) throw new Error(`${SVG_PATH} has no "detail" group to leave out`);

const renderPng = (size: number, outPath: string) =>
  Bun.write(
    outPath,
    new Resvg(size <= PLAIN_UP_TO ? plainSvg : svg, { fitTo: { mode: "width", value: size } })
      .render()
      .asPng(),
  );

const sizes = [16, 32, 128, 256, 512];
for (const size of sizes) {
  await renderPng(size, `${ICONSET_DIR}/icon_${size}x${size}.png`);
  await renderPng(size * 2, `${ICONSET_DIR}/icon_${size}x${size}@2x.png`);
}
await renderPng(512, LINUX_ICON);

console.log(`wrote ${sizes.length * 2} iconset entries + ${LINUX_ICON}`);
