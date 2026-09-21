import { quoteIfNeeded, redactScript, takeFieldAndValue } from "@/lib/audit/script-lang";

/** Host only — never a path, query, or token. */
export function recipeHost(targetUrl: string): string {
  try {
    return new URL(targetUrl).host.slice(0, 200);
  } catch {
    return "";
  }
}

/** Redact secrets and local file paths before a script is published. */
export function sanitizeRecipeScript(source: string): string {
  return redactScript(source)
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      const indent = line.match(/^\s*/)?.[0] ?? "";
      const upload = trimmed.match(/^(upload|attach)\s+([\s\S]+)$/i);
      if (!upload) return line;
      const field = takeFieldAndValue(upload[2]);
      if (!field) return line;
      return `${indent}${upload[1].toLowerCase()} ${quoteIfNeeded(field.target)} [file]`;
    })
    .join("\n")
    .trim();
}
