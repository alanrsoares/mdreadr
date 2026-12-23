// `?inline` puts the artwork in the bundle as a data URL: Electrobun's
// `views://` cannot be relied on to serve Vite's hashed asset URLs.
import logo from "../assets/reader-logo.svg?inline";

type AppLogoProps = { size: number };

/** The app icon itself, so the window and the Dock show the same mark. */
export const AppLogo = ({ size }: AppLogoProps) => (
  <img src={logo} width={size} height={size} alt="" draggable={false} />
);
