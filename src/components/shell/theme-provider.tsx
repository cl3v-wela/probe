"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import {
  DEFAULT_THEME,
  readStoredTheme,
  writeStoredTheme,
  type ThemeId,
} from "@/lib/theme";

const ThemeContext = createContext<{
  theme: ThemeId;
  setTheme: (id: ThemeId) => void;
}>({
  theme: DEFAULT_THEME,
  setTheme: () => {},
});

export function useTheme() {
  return useContext(ThemeContext);
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeId>(DEFAULT_THEME);

  useEffect(() => {
    setThemeState(readStoredTheme());
  }, []);

  function setTheme(id: ThemeId) {
    setThemeState(id);
    writeStoredTheme(id);
  }

  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      <div
        className="probe-shell flex h-dvh flex-col overflow-hidden bg-background text-foreground"
        data-theme={theme}
      >
        {children}
      </div>
    </ThemeContext.Provider>
  );
}
