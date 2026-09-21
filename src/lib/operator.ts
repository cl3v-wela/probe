import { APP_BYLINE } from "./app";

export const OPERATOR_STORAGE_KEY = "probe-operator";

export function readOperatorName(): string {
  if (typeof window === "undefined") return "";
  try {
    const raw = window.localStorage.getItem(OPERATOR_STORAGE_KEY);
    if (!raw) return "";
    const parsed = JSON.parse(raw) as { name?: string };
    return typeof parsed.name === "string" ? parsed.name.trim() : "";
  } catch {
    return "";
  }
}

export function writeOperatorName(name: string) {
  window.localStorage.setItem(
    OPERATOR_STORAGE_KEY,
    JSON.stringify({ name: name.trim() }),
  );
  window.dispatchEvent(new Event("probe-operator"));
}

export function hasOperatorName() {
  return Boolean(readOperatorName());
}

export function requireOperatorName() {
  if (!hasOperatorName()) {
    throw new Error("Add your name in Settings before exporting a report.");
  }
}

export function preparedBy(name?: string | null) {
  const next = (name ?? "")
    .replace(/[\r\n|]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return next || APP_BYLINE;
}

export function currentPreparedBy() {
  return preparedBy(readOperatorName());
}
