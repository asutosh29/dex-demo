import { createContext, useContext, useEffect, useState } from "react";

type Theme = "dark" | "light" | "darkmatter" | "system";

type ThemeProviderProps = {
  children: React.ReactNode;
  defaultTheme?: Theme;
  storageKey?: string;
};

type ThemeProviderState = {
  theme: Theme;
  isDark: boolean;
  setTheme: (theme: Theme) => void;
};

/** Returns true when the effective theme renders a dark surface (dark, darkmatter, or system-dark). */
// eslint-disable-next-line react-refresh/only-export-components
export function resolveIsDarkTheme(
  theme: Theme,
  systemPrefersDark: boolean,
): boolean {
  if (theme === "dark" || theme === "darkmatter") return true;
  if (theme === "light") return false;
  return systemPrefersDark;
}

const initialState: ThemeProviderState = {
  theme: "system",
  isDark: false,
  setTheme: () => null,
};

const ThemeProviderContext = createContext<ThemeProviderState>(initialState);

// All available themes that can be applied as CSS classes
const availableThemes = ["light", "dark", "darkmatter", "system"] as const;

export function ThemeProvider({
  children,
  defaultTheme = "system",
  storageKey = "vite-ui-theme",
  ...props
}: ThemeProviderProps) {
  const [theme, setTheme] = useState<Theme>(
    () => (localStorage.getItem(storageKey) as Theme) || defaultTheme,
  );
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : false,
  );

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) =>
      setSystemPrefersDark(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    const root = window.document.documentElement;

    // Remove all theme classes
    root.classList.remove(...availableThemes);

    if (theme === "system") {
      root.classList.add(systemPrefersDark ? "dark" : "light");
      return;
    }

    root.classList.add(theme);
  }, [theme, systemPrefersDark]);

  const isDark = resolveIsDarkTheme(theme, systemPrefersDark);

  const value = {
    theme,
    isDark,
    setTheme: (nextTheme: Theme) => {
      localStorage.setItem(storageKey, nextTheme);
      setTheme(nextTheme);
    },
  };

  return (
    <ThemeProviderContext.Provider {...props} value={value}>
      {children}
    </ThemeProviderContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const useTheme = () => {
  const context = useContext(ThemeProviderContext);

  if (context === undefined)
    throw new Error("useTheme must be used within a ThemeProvider");

  return context;
};
