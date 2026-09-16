// App inspections are stored as app:// URLs so the rest of Probe (lists,
// rerun, backup) can keep treating targetUrl as a string.

export type AppTarget = {
  executable: string;
  args: string[];
};

export function isAppTarget(raw: string) {
  return raw.trimStart().startsWith("app:") || looksLikeFsPath(raw.trim());
}

export function looksLikeFsPath(raw: string) {
  return (
    /^[A-Za-z]:[\\/]/.test(raw) ||
    raw.startsWith("\\\\") ||
    (raw.startsWith("/") && !raw.startsWith("//"))
  );
}

export function encodeAppTarget(executable: string, args = "") {
  const path = executable.trim();
  if (!path) throw new Error("Choose an app to inspect.");
  const url = new URL("app://inspect/");
  url.searchParams.set("path", path);
  if (args.trim()) url.searchParams.set("args", args.trim());
  return url.href;
}

export function parseAppTarget(raw: string): AppTarget {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error("Choose an app to inspect.");
  if (looksLikeFsPath(trimmed)) {
    return { executable: trimmed, args: [] };
  }
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error("Choose an app to inspect.");
  }
  if (url.protocol !== "app:") {
    throw new Error("Choose an app to inspect.");
  }
  const executable = url.searchParams.get("path")?.trim();
  if (!executable) throw new Error("Choose an app to inspect.");
  return { executable, args: splitArgs(url.searchParams.get("args") ?? "") };
}

export function tryParseAppTarget(raw: string): AppTarget | null {
  try {
    return parseAppTarget(raw);
  } catch {
    return null;
  }
}

/** Path or app:// URL for the form; a hostname for web inspections. */
export function displayTarget(raw: string) {
  return tryParseAppTarget(raw)?.executable ?? raw;
}

export function appLabel(executable: string) {
  const parts = executable.replace(/\\/g, "/").split("/");
  const name = parts[parts.length - 1] || executable;
  return name.replace(/\.(exe|app)$/i, "") || name;
}

export function splitArgs(raw: string) {
  const out: string[] = [];
  const token = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let match: RegExpExecArray | null;
  while ((match = token.exec(raw))) {
    out.push(match[1] ?? match[2] ?? match[3] ?? "");
  }
  return out.filter(Boolean);
}
