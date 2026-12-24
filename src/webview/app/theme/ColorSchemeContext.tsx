import { Theme } from "@astryxdesign/core/theme";
import { createContainerContext } from "@re-reduced/react";
import { useCallback, useSyncExternalStore } from "react";
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  CopyIcon,
  MoreIcon,
  SearchIcon,
} from "../icons.tsx";
import { decodeStored, storageInterpreters, useStorageSync } from "../state/storage.ts";
import type { WithChildren } from "../types.ts";
import {
  type ColorScheme,
  colorSchemeContainer,
  parseStoredColorScheme,
  preferenceFor,
  STORAGE_KEY,
} from "./color-scheme-container.ts";
import { mdreadrTheme } from "./mdreadr.js";

export type { ColorScheme } from "./color-scheme-container.ts";

/** The glyphs Astryx draws inside its own controls, so that a clear button or a
 *  menu chevron comes from the same hand as the rest of the window. */
const theme = {
  ...mdreadrTheme,
  icons: {
    ...mdreadrTheme.icons,
    check: <CheckIcon />,
    chevronDown: <ChevronDownIcon />,
    chevronLeft: <ChevronLeftIcon />,
    chevronRight: <ChevronRightIcon />,
    close: <CloseIcon />,
    copy: <CopyIcon />,
    moreHorizontal: <MoreIcon />,
    search: <SearchIcon />,
  },
};

const darkQuery = () => window.matchMedia("(prefers-color-scheme: dark)");
const systemScheme = (): ColorScheme => (darkQuery().matches ? "dark" : "light");
const onSystemSchemeChange = (notify: () => void) => {
  const query = darkQuery();
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
};

const ColorSchemeStore = createContainerContext(colorSchemeContainer, {
  interpreters: storageInterpreters,
});

export const ColorSchemeProvider = ({ children }: WithChildren) => (
  <ColorSchemeStore.Provider>
    <ColorSchemeThemed>{children}</ColorSchemeThemed>
  </ColorSchemeStore.Provider>
);

function ColorSchemeThemed({ children }: WithChildren) {
  const { colorSchemeChanged } = ColorSchemeStore.useContainer();
  const { colorScheme } = useColorScheme();
  useStorageSync(
    STORAGE_KEY,
    useCallback(
      (raw) => colorSchemeChanged(decodeStored(raw, parseStoredColorScheme)),
      [colorSchemeChanged],
    ),
  );

  return (
    <Theme theme={theme} mode={colorScheme}>
      {children}
    </Theme>
  );
}

export function useColorScheme() {
  const { colorScheme: preference, colorSchemeChanged } = ColorSchemeStore.useContainer();
  const system = useSyncExternalStore(onSystemSchemeChange, systemScheme);
  return {
    colorScheme: preference === "system" ? system : preference,
    setColorScheme: (wanted: ColorScheme) => colorSchemeChanged(preferenceFor(wanted, system)),
  };
}
