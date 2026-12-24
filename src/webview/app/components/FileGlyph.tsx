import { Icon } from "@astryxdesign/core/Icon";
import { documentKindForPath } from "@mdreadr/domain";
import { DocumentIcon } from "../icons.tsx";
import { type FileIconComponent, fileIcon } from "./file-icons.ts";

/**
 * What a file is drawn as in a list. In a markdown reader nearly every row is
 * markdown, so those wear the app's own quiet page and a coloured badge is left
 * to mean "this one is something else".
 */
export const fileGlyph = (path: string): FileIconComponent =>
  documentKindForPath(path) === "markdown" ? (DocumentIcon as FileIconComponent) : fileIcon(path);

type FileGlyphProps = { path: string };

export const FileGlyph = ({ path }: FileGlyphProps) => (
  <Icon icon={fileGlyph(path)} size="sm" className="shrink-0" />
);
