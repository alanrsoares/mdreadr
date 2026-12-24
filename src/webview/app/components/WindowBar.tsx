import { useAppShellMobile } from "@astryxdesign/core/AppShell";
import { Icon } from "@astryxdesign/core/Icon";
import { IconButton } from "@astryxdesign/core/IconButton";
import { useCallback, useEffect } from "react";
import { registerAppCommand } from "../appCommands.ts";
import { PlusIcon, ReviewSidebarIcon, SidebarIcon } from "../icons.tsx";
import { shortcutLabel } from "../platform.ts";
import { WindowBarFrame, WindowBarGroup, WindowBarTabs } from "../ui/layout.tsx";
import { AppUpdateIndicator } from "./AppUpdateIndicator.tsx";
import { ColorSchemeToggle } from "./ColorSchemeToggle.tsx";
import { LinuxAppMenu } from "./LinuxAppMenu.tsx";
import { McpSettingsButton } from "./McpSettingsButton.tsx";
import { useRecentsSidebar } from "./RecentsSidebarContext.tsx";
import { TabStrip, type TabStripProps } from "./TabStrip.tsx";

function SidebarToggle() {
  const { isCollapsed, setCollapsed, toggleCollapsed } = useRecentsSidebar();
  const { isMobile, isMobileNavOpen, toggleMobileNav } = useAppShellMobile();

  // In a narrow window the sidebar is a drawer over the Document instead of a
  // column beside it. A sidebar that was hidden has nothing to put in one.
  const toggle = useCallback(() => {
    if (!isMobile) return toggleCollapsed();
    setCollapsed(false);
    toggleMobileNav();
  }, [isMobile, setCollapsed, toggleCollapsed, toggleMobileNav]);

  useEffect(() => registerAppCommand("toggle-navigation-sidebar", toggle), [toggle]);

  const isShown = isMobile ? isMobileNavOpen : !isCollapsed;
  const label = isShown ? "Hide sidebar" : "Show sidebar";
  return (
    <IconButton
      label={label}
      tooltip={`${label} (${shortcutLabel("1")})`}
      variant="ghost"
      size="sm"
      icon={<Icon icon={SidebarIcon} size="sm" />}
      onClick={toggle}
    />
  );
}

type WindowBarProps = {
  tabs: TabStripProps;
  isOpening: boolean;
  onOpen: () => void;
  isNotesHidden: boolean;
  onToggleNotes: () => void;
  onOpenMcpSettings: () => void;
};

/**
 * The one row of window chrome: the title bar, the open Documents, and the
 * controls that belong to the window rather than to a Document.
 *
 * On a Mac it *is* the title bar (`titleBarStyle` in `src/bun/index.ts`), with
 * the traffic lights in its first inches, so whatever holds no control moves
 * the window. The names of the drag classes are Electrobun's.
 */
export function WindowBar({
  tabs,
  isOpening,
  onOpen,
  isNotesHidden,
  onToggleNotes,
  onOpenMcpSettings,
}: WindowBarProps) {
  const isEmpty = tabs.tabs.length === 0;
  const notesLabel = isNotesHidden ? "Show notes" : "Hide notes";

  return (
    <WindowBarFrame>
      <WindowBarGroup>
        <SidebarToggle />
        <LinuxAppMenu />
      </WindowBarGroup>

      {/* With nothing open the page itself asks for a Document, once. */}
      {isEmpty ? null : (
        <WindowBarTabs>
          <TabStrip {...tabs} />
          <IconButton
            label="Open…"
            tooltip={`Open… (${shortcutLabel("O")})`}
            variant="ghost"
            size="sm"
            icon={<Icon icon={PlusIcon} size="sm" />}
            isLoading={isOpening}
            onClick={onOpen}
          />
        </WindowBarTabs>
      )}

      <WindowBarGroup className="ms-auto">
        <AppUpdateIndicator />
        <ColorSchemeToggle />
        <McpSettingsButton onClick={onOpenMcpSettings} />
        {isEmpty ? null : (
          <IconButton
            label={notesLabel}
            tooltip={`${notesLabel} (${shortcutLabel("2")})`}
            variant="ghost"
            size="sm"
            icon={<Icon icon={ReviewSidebarIcon} size="sm" />}
            onClick={onToggleNotes}
          />
        )}
      </WindowBarGroup>
    </WindowBarFrame>
  );
}
