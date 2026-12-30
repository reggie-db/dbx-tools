import {
  SlidesThemeTokensSchema,
  type SlidesThemeMessage,
  type SlidesThemeTokens,
} from "@dbx-tools/slides/embed";
import { useBrand } from "@dbx-tools/ui/branding/react";
import { useEffect, useState } from "react";

type HostTheme = SlidesThemeMessage["theme"];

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

/** Follow the host's resolved appearance without sending document-local CSS variables. */
export function useHostAppearance(overrides?: SlidesThemeTokens): SlidesThemeMessage | undefined {
  const { context } = useBrand();
  const theme = useHostTheme();
  const [appearance, setAppearance] = useState<SlidesThemeMessage>();
  useEffect(() => {
    if (!theme) return;
    const update = () => {
      const style = getComputedStyle(document.documentElement);
      const css = (name: string) => style.getPropertyValue(name).trim();
      const candidates: SlidesThemeTokens = {
        fontFamily: context.typography.sans,
        headingFontFamily: context.typography.display ?? context.typography.sans,
        monoFontFamily: context.typography.mono,
        radius: css("--radius"),
        background: css("--background"),
        foreground: css("--foreground"),
        muted: css("--muted"),
        mutedForeground: css("--muted-foreground"),
        border: css("--border"),
        primary: css("--primary"),
        primaryForeground: css("--primary-foreground"),
        notificationBackground: css("--popover"),
        notificationForeground: css("--popover-foreground"),
        notificationBorder: css("--border"),
        errorBackground: css("--destructive"),
        errorForeground: css("--destructive-foreground"),
      };
      const tokens = Object.fromEntries(
        Object.entries(candidates).filter(([name, value]) => {
          const field = SlidesThemeTokensSchema.shape[name as keyof SlidesThemeTokens];
          return (
            typeof value === "string" &&
            value &&
            !/\b(?:var|env|attr)\(/i.test(value) &&
            field.safeParse(value).success
          );
        }),
      );
      setAppearance({
        type: "dbx-slides:theme",
        theme,
        tokens: SlidesThemeTokensSchema.parse({ ...tokens, ...overrides }),
      });
    };
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style", "data-brand"],
    });
    update();
    return () => observer.disconnect();
  }, [context, overrides, theme]);
  return appearance;
}
