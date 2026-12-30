import { useEffect, useState } from "react";

type HostTheme = "light" | "dark";

const DARK_QUERY = "(prefers-color-scheme: dark)";

/** A `light` or `dark` class on the root wins, as in AppKit's tokens; otherwise the system. */
function readHostTheme(): HostTheme {
  const { classList } = document.documentElement;
  if (classList.contains("dark")) return "dark";
  if (classList.contains("light")) return "light";
  return window.matchMedia(DARK_QUERY).matches ? "dark" : "light";
}

/**
 * The page's current light or dark, followed as the person or the system changes it.
 * Undefined until the page has mounted.
 */
export function useHostTheme(): HostTheme | undefined {
  const [theme, setTheme] = useState<HostTheme>();
  useEffect(() => {
    const update = (): void => setTheme(readHostTheme());
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    const media = window.matchMedia(DARK_QUERY);
    media.addEventListener("change", update);
    update();
    return () => {
      observer.disconnect();
      media.removeEventListener("change", update);
    };
  }, []);
  return theme;
}
