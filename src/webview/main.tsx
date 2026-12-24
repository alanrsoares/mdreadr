import "@astryxdesign/core/reset.css";
import "@astryxdesign/core/astryx.css";
import "./app/theme/mdreadr.css";
import "katex/dist/katex.min.css";
// Bundled, not fetched: a stylesheet from a font host blocks the first paint on
// the network, and leaves the reader in fallback type when there is none.
import "@fontsource-variable/source-serif-4/opsz.css";
import "@fontsource-variable/source-serif-4/opsz-italic.css";
import "./app/tw.css";
import "./app/index.css";

import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { installAppCommandBridge } from "./app/appCommands.ts";
import { installEditBridge } from "./app/editorCommands.ts";
import { installReaderPerformanceObserver } from "./app/performance.ts";
import { isApplePlatform } from "./app/platform.ts";
import { AppProviders } from "./app/providers.tsx";
import { router } from "./app/router.tsx";
import { ColorSchemeProvider } from "./app/theme/ColorSchemeContext.tsx";
import { FontSettingsProvider } from "./app/theme/FontSettingsContext.tsx";

const root = document.getElementById("root");
if (!root) {
  throw new Error("Root element not found");
}

// Lets the stylesheet leave room for the traffic lights, and behave like the
// desktop it is on.
document.documentElement.dataset.platform = isApplePlatform() ? "mac" : "other";

// Must exist before the native Edit menu can call into it, so install it here
// rather than from a component effect.
installEditBridge();
installAppCommandBridge();
installReaderPerformanceObserver();

createRoot(root).render(
  <StrictMode>
    <ColorSchemeProvider>
      <FontSettingsProvider>
        <AppProviders>
          <RouterProvider router={router} />
        </AppProviders>
      </FontSettingsProvider>
    </ColorSchemeProvider>
  </StrictMode>,
);
