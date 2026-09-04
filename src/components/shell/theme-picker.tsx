"use client";

import { THEMES, type ThemeId } from "@/lib/theme";
import { useTheme } from "./theme-provider";

export function ThemePicker() {
  const { theme, setTheme } = useTheme();

  return (
    <div className="px-3 py-3">
      <h2 className="text-[11px] font-medium tracking-[0.06em] text-muted-foreground uppercase">
        Appearance
      </h2>
      <p className="mt-1 text-[12px] text-muted-foreground">
        Applies to this window. Harbor keeps its own look.
      </p>
      <div className="mt-3 overflow-hidden rounded-[3px] border border-[var(--rule)]">
        {THEMES.map((item) => (
          <ThemeRow
            key={item.id}
            id={item.id}
            name={item.name}
            kind={item.kind}
            blurb={item.blurb}
            swatch={item.swatch}
            selected={theme === item.id}
            onSelect={setTheme}
          />
        ))}
      </div>
    </div>
  );
}

function ThemeRow({
  id,
  name,
  kind,
  blurb,
  swatch,
  selected,
  onSelect,
}: {
  id: ThemeId;
  name: string;
  kind: string;
  blurb: string;
  swatch: [string, string, string];
  selected: boolean;
  onSelect: (id: ThemeId) => void;
}) {
  return (
    <label className="flex cursor-default items-center gap-3 border-b border-[var(--rule)] px-3 py-2 last:border-b-0 hover:bg-foreground/[0.03]">
      <input
        type="radio"
        name="probe-theme"
        value={id}
        checked={selected}
        onChange={() => onSelect(id)}
        className="size-3.5 accent-[var(--seal)]"
      />
      <span className="flex size-8 shrink-0 overflow-hidden rounded-[3px] border border-[var(--rule)]">
        <span className="w-2.5" style={{ background: swatch[0] }} />
        <span className="flex-1" style={{ background: swatch[1] }} />
        <span className="w-2" style={{ background: swatch[2] }} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="text-[13px] font-medium">{name}</span>
          <span className="text-[11px] text-muted-foreground">{kind}</span>
        </span>
        <span className="block text-[12px] text-muted-foreground">{blurb}</span>
      </span>
    </label>
  );
}
