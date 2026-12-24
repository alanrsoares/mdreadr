/**
 * Copies the icons `file-icons.ts` names out of the full vscode-icons set, so
 * the app bundles those and not all of them. Run it after naming a new icon;
 * the type checker rejects a name that has not been copied yet.
 *
 * Usage: bun run scripts/build-file-icons.ts
 */
import iconSet from "@iconify-json/vscode-icons/icons.json";

const COMPONENTS_DIR = "src/webview/app/components";

type Icon = { body: string; width?: number; height?: number };

/** The icons `source` names, with their sizes filled in from the set's default. */
export function namedIcons(source: string): Record<string, Required<Icon>> {
  const all: Record<string, Icon> = iconSet.icons;
  const names = [...source.matchAll(/createSvgIcon\("([^"]+)"\)/g)].map((match) => match[1] ?? "");

  return Object.fromEntries(
    [...new Set(names)].sort().map((name) => {
      const icon = all[name];
      if (!icon) throw new Error(`vscode-icons has no icon named "${name}"`);
      const { body, width = iconSet.width, height = iconSet.height } = icon;
      return [name, { body, width, height }];
    }),
  );
}

if (import.meta.main) {
  const source = await Bun.file(`${COMPONENTS_DIR}/file-icons.ts`).text();
  const icons = `${JSON.stringify(namedIcons(source), null, 2)}\n`;
  await Bun.write(`${COMPONENTS_DIR}/file-icons.generated.json`, icons);
}
