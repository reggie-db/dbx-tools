import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@databricks/appkit-ui/react";
import { BrandIcon, type BrandImageProps } from "@dbx-tools/ui/branding/react";
import { useStoredState } from "@dbx-tools/ui/react";
import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react";
import { createContext, type ReactNode, useContext, useLayoutEffect } from "react";

const THEMES = [
  { value: "light", label: "Light", icon: SunIcon },
  { value: "dark", label: "Dark", icon: MoonIcon },
  { value: "system", label: "System", icon: MonitorIcon },
] as const;

export type Theme = (typeof THEMES)[number]["value"];

/** Device-wide so the choice also covers the sign-in screen; `index.html` reads it before first paint. */
export const THEME_STORAGE_KEY = "demo-theme";

/** Read a stored theme, following the system for unknown values. */
export const parseTheme = (value: string): Theme =>
  THEMES.find((theme) => theme.value === value)?.value ?? "system";

/** Pin AppKit's `.light` / `.dark` root class, or remove both so its media query follows the system. */
export function applyTheme(theme: Theme, documentRef: Document = document): void {
  const { classList } = documentRef.documentElement;
  classList.toggle("light", theme === "light");
  classList.toggle("dark", theme === "dark");
  for (const meta of documentRef.querySelectorAll<HTMLMetaElement>(
    'meta[name="theme-color"][data-theme]',
  )) {
    const scheme = meta.dataset.theme;
    const pinned = scheme === theme ? "all" : "not all";
    meta.setAttribute("media", theme === "system" ? `(prefers-color-scheme: ${scheme})` : pinned);
  }
}

interface ThemeState {
  theme: Theme;
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeState | null>(null);

export const ThemeProvider = ({ children }: { children: ReactNode }) => {
  const [theme, setTheme] = useStoredState<Theme>(THEME_STORAGE_KEY, "system", {
    parse: parseTheme,
  });
  useLayoutEffect(() => applyTheme(theme), [theme]);
  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>;
};

const useTheme = (): ThemeState => {
  const state = useContext(ThemeContext);
  if (!state) throw new Error("useTheme must be used within ThemeProvider");
  return state;
};

/** Brand icon whose light or dark artwork matches the selected theme. */
export const ThemedBrandIcon = (props: Omit<BrandImageProps, "mode">) => {
  const { theme } = useTheme();
  return <BrandIcon mode={theme === "system" ? "auto" : theme} {...props} />;
};

export const ThemeMenu = () => {
  const { theme, setTheme } = useTheme();
  const { label, icon: Icon } = THEMES.find(({ value }) => value === theme)!;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-8"
          aria-label={`Theme: ${label}`}
          title={`Theme: ${label}`}
        >
          <Icon className="size-4" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup
          aria-label="Theme"
          value={theme}
          onValueChange={(value) => setTheme(parseTheme(value))}
        >
          {THEMES.map(({ value, label: itemLabel, icon: ItemIcon }) => (
            <DropdownMenuRadioItem key={value} value={value}>
              <ItemIcon className="size-4" aria-hidden />
              {itemLabel}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
