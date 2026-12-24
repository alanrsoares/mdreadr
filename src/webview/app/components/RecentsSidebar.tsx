import { MoreMenu } from "@astryxdesign/core/MoreMenu";
import { SideNav, SideNavItem, SideNavSection } from "@astryxdesign/core/SideNav";
import { Text } from "@astryxdesign/core/Text";
import { Tooltip } from "@astryxdesign/core/Tooltip";
import { useMemo, useRef } from "react";
import packageJson from "../../../../package.json";
import { useCopy } from "../hooks/useCopy.ts";
import { DocumentIcon } from "../icons.tsx";
import { isApplePlatform } from "../platform.ts";
import { RecentItemActions, RecentItemRow } from "../ui/layout.tsx";
import { fileGlyph } from "./FileGlyph.tsx";
import { formatDisplayPath, formatRecentMenuLabels, pathFileName } from "./path-display.ts";

type RecentSideNavItemProps = {
  path: string;
  menuLabel: string;
  displayPath: string;
  isSelected: boolean;
  isOpening: boolean;
  onOpen: () => void;
  onReveal: () => void;
  onForget: () => void;
};

function RecentSideNavItem({
  path,
  menuLabel,
  displayPath,
  isSelected,
  isOpening,
  onOpen,
  onReveal,
  onForget,
}: RecentSideNavItemProps) {
  const copy = useCopy();
  const anchorRef = useRef<HTMLDivElement>(null);
  const icon = fileGlyph(path);

  return (
    <RecentItemRow ref={anchorRef}>
      <SideNavItem
        label={menuLabel}
        icon={icon}
        selectedIcon={icon}
        // Reading a file off disk is the one part of opening we can't make
        // instant, so the clicked row claims selection immediately rather than
        // leaving the click looking dropped until the document lands.
        isSelected={isSelected || isOpening}
        onClick={onOpen}
        actions={
          <RecentItemActions>
            <MoreMenu
              label={`Actions for ${menuLabel}`}
              size="sm"
              alignment="end"
              items={[
                { label: "Copy path", onClick: () => void copy(path, "Path") },
                {
                  label: isApplePlatform() ? "Reveal in Finder" : "Show in file manager",
                  onClick: onReveal,
                },
                { type: "divider" },
                {
                  label: "Remove from recents",
                  variant: "destructive",
                  onClick: onForget,
                },
              ]}
            />
          </RecentItemActions>
        }
      />
      {displayPath !== menuLabel ? (
        <Tooltip content={displayPath} placement="end" alignment="start" anchorRef={anchorRef} />
      ) : null}
    </RecentItemRow>
  );
}

/** One identity, so the memos below hold while the list loads. */
const NO_PATHS: string[] = [];

type RecentsSidebarProps = {
  /** `undefined` while they load: an empty list would be a false claim. */
  paths: string[] | undefined;
  selectedPath?: string;
  /** Recent currently being opened, if any — gets the pending affordance. */
  openingPath?: string | null;
  homeDirectory?: string;
  onOpen: (path: string) => void;
  onReveal: (path: string) => void;
  onForget: (path: string) => void;
};

export function RecentsSidebar({
  paths: knownPaths,
  selectedPath,
  openingPath = null,
  homeDirectory,
  onOpen,
  onReveal,
  onForget,
}: RecentsSidebarProps) {
  const paths = knownPaths ?? NO_PATHS;
  const menuLabels = useMemo(() => formatRecentMenuLabels(paths), [paths]);
  const displayPaths = useMemo(
    () => new Map(paths.map((path) => [path, formatDisplayPath(path, homeDirectory)])),
    [paths, homeDirectory],
  );

  return (
    <SideNav
      resizable={{
        autoSaveId: "mdreadr-recents-sidebar",
        defaultWidth: 240,
        minWidth: 200,
        maxWidth: 360,
      }}
      footerIcons={
        <Text type="supporting" size="xsm">
          mdreadr {packageJson.version}
        </Text>
      }
    >
      <SideNavSection title="Recents">
        {knownPaths?.length === 0 ? (
          <SideNavItem label="No recent files" icon={DocumentIcon} isDisabled />
        ) : (
          paths.map((path) => {
            const { menuLabel } = menuLabels.get(path) ?? {
              menuLabel: pathFileName(path),
              ariaLabel: path,
            };

            return (
              <RecentSideNavItem
                key={path}
                path={path}
                menuLabel={menuLabel}
                displayPath={displayPaths.get(path) ?? menuLabel}
                isSelected={path === selectedPath}
                isOpening={path === openingPath}
                onOpen={() => onOpen(path)}
                onReveal={() => onReveal(path)}
                onForget={() => onForget(path)}
              />
            );
          })
        )}
      </SideNavSection>
    </SideNav>
  );
}
