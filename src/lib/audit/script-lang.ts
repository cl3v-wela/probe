export type ScriptStep =
  | { kind: "goto"; target: string }
  | { kind: "click"; target: string }
  | { kind: "fill"; target: string; value: string }
  | { kind: "wait"; ms?: number; text?: string }
  | { kind: "pause" };

export const SECRET_FIELD = /password|passwd|secret|otp|token|pin|passcode/i;

export function parseScript(source: string): ScriptStep[] {
  const steps: ScriptStep[] = [];
  const lines = source.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const raw = lines[index].trim();
    if (!raw || raw.startsWith("#")) continue;
    const where = `line ${index + 1}`;
    const go = raw.match(/^(goto|go\s+to|open|visit)\s+(.+)$/i);
    if (go) {
      const target = go[2].trim();
      if (!target) throw new Error(`${where}: ${go[1]} needs a page or name.`);
      steps.push(
        isAddress(target)
          ? { kind: "goto", target }
          : { kind: "click", target: takeLabel(target) },
      );
      continue;
    }
    const match = raw.match(/^(\S+)(?:\s+([\s\S]+))?$/);
    if (!match) continue;
    const verb = match[1].toLowerCase();
    const rest = (match[2] ?? "").trim();
    if (verb === "pause") {
      steps.push({ kind: "pause" });
      continue;
    }
    if (verb !== "click" && verb !== "fill" && verb !== "wait") {
      throw new Error(
        `${where}: unknown step “${verb}”. Use goto, go to, click, fill, wait, or pause.`,
      );
    }
    if (!rest) {
      throw new Error(`${where}: ${verb} needs an argument.`);
    }
    if (verb === "click") {
      steps.push({ kind: "click", target: takeLabel(rest) });
      continue;
    }
    if (verb === "wait") {
      const ms = Number(rest);
      if (Number.isFinite(ms) && ms >= 0) {
        steps.push({ kind: "wait", ms: Math.min(ms, 30_000) });
      } else {
        steps.push({ kind: "wait", text: takeLabel(rest) });
      }
      continue;
    }
    const { token, rest: value } = takeToken(rest);
    if (!value) {
      throw new Error(`${where}: fill needs a field and a value.`);
    }
    steps.push({ kind: "fill", target: token, value });
  }
  return steps;
}

export function redactScript(source: string): string {
  return source
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      const match = trimmed.match(/^fill\s+([\s\S]+)$/i);
      if (!match) return line;
      const { token, rest } = takeToken(match[1]);
      if (!SECRET_FIELD.test(token) || !rest) return line;
      const indent = line.match(/^\s*/)?.[0] ?? "";
      return `${indent}fill ${quoteIfNeeded(token)} [redacted]`;
    })
    .join("\n");
}

export function scriptNeedsPause(steps: ScriptStep[]) {
  return steps.some((step) => step.kind === "pause");
}

/** Click/wait targets keep every word (`click Sign In`). */
export function takeLabel(input: string): string {
  const trimmed = input.trim();
  if (trimmed.startsWith('"')) return takeToken(trimmed).token;
  return trimmed;
}

export function takeToken(input: string): { token: string; rest: string } {
  const trimmed = input.trim();
  if (trimmed.startsWith('"')) {
    const end = trimmed.indexOf('"', 1);
    if (end === -1) return { token: trimmed.slice(1), rest: "" };
    return {
      token: trimmed.slice(1, end),
      rest: trimmed.slice(end + 1).trim(),
    };
  }
  const space = trimmed.search(/\s/);
  if (space === -1) return { token: trimmed, rest: "" };
  return { token: trimmed.slice(0, space), rest: trimmed.slice(space).trim() };
}

export function quoteIfNeeded(value: string) {
  return /\s/.test(value) ? `"${value}"` : value;
}

export function isAddress(target: string) {
  return /^(https?:\/\/|\/|\.\/)/i.test(target);
}
