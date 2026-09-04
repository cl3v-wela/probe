import type { DesktopKind, DesktopPlatform } from "./types";

export const PLATFORMS: DesktopPlatform[] = [
  "windows",
  "macos",
  "linux",
  "electron",
  "tauri",
];

export const KINDS: DesktopKind[] = [
  "productivity",
  "media",
  "developer",
  "utility",
  "other",
];

export function isPlatform(value: unknown): value is DesktopPlatform {
  return PLATFORMS.includes(value as DesktopPlatform);
}

export function isKind(value: unknown): value is DesktopKind {
  return KINDS.includes(value as DesktopKind);
}
