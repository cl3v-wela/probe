export const THEME_IDS = [
  "ledger",
  "graphite",
  "split-iron",
  "harbor",
  "night-watch",
  "blueprint",
] as const;

export type ThemeId = (typeof THEME_IDS)[number];

export const DEFAULT_THEME: ThemeId = "split-iron";
export const THEME_STORAGE_KEY = "probe-theme";

export const THEMES: {
  id: ThemeId;
  name: string;
  kind: string;
  blurb: string;
  swatch: [string, string, string];
}[] = [
  {
    id: "ledger",
    name: "Ledger",
    kind: "Light",
    blurb: "Warm paper and seal red — the original Probe desk.",
    swatch: ["#f4f0e7", "#ebe4d6", "#7a2e24"],
  },
  {
    id: "graphite",
    name: "Graphite",
    kind: "Light",
    blurb: "Cool system gray with a steel-blue control.",
    swatch: ["#f3f3f3", "#e8e8e8", "#0f6cbd"],
  },
  {
    id: "split-iron",
    name: "Split Iron",
    kind: "Split",
    blurb: "Dark chrome around a light workspace.",
    swatch: ["#25262b", "#f6f6f4", "#c4502a"],
  },
  {
    id: "harbor",
    name: "Harbor",
    kind: "Split",
    blurb: "Deep teal chrome against a cool work surface.",
    swatch: ["#16332e", "#eef3f1", "#1a5c4e"],
  },
  {
    id: "night-watch",
    name: "Night Watch",
    kind: "Dark",
    blurb: "Charcoal workspace with an amber control.",
    swatch: ["#141413", "#1c1c1a", "#d4a056"],
  },
  {
    id: "blueprint",
    name: "Blueprint",
    kind: "Light",
    blurb: "Steel-blue inspector — precise, no paper texture.",
    swatch: ["#e4e9f0", "#d5deea", "#2a4d8f"],
  },
];

export function isThemeId(value: string | null | undefined): value is ThemeId {
  return THEME_IDS.includes(value as ThemeId);
}

export function readStoredTheme(): ThemeId {
  if (typeof window === "undefined") return DEFAULT_THEME;
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeId(stored) ? stored : DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}

export function writeStoredTheme(id: ThemeId) {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, id);
  } catch {
    // Private mode or a locked webview — the choice still applies this session.
  }
}
