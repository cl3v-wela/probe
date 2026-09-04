export type ScriptStep =
  | { kind: "goto"; target: string }
  | { kind: "click"; target: string }
  | { kind: "fill"; target: string; value: string }
  | { kind: "wait"; ms?: number; text?: string }
  | { kind: "see"; target: string; value?: string }
  | { kind: "pause" };

export const SECRET_FIELD =
  /password|passwd|secret|otp|token|pin|passcode|api\s*key|apikey/i;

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
    if (verb !== "click" && verb !== "fill" && verb !== "wait" && verb !== "see") {
      throw new Error(
        `${where}: unknown step “${verb}”. Use goto, go to, click, fill, see, wait, or pause.`,
      );
    }
    if (!rest) {
      throw new Error(`${where}: ${verb} needs an argument.`);
    }
    if (verb === "click") {
      steps.push({ kind: "click", target: takeLabel(rest) });
      continue;
    }
    if (verb === "see") {
      steps.push(parseSee(rest, where));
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
    const field = takeFieldAndValue(rest);
    if (!field) {
      throw new Error(`${where}: fill needs a field and a value.`);
    }
    steps.push({ kind: "fill", target: field.target, value: field.value });
  }
  return steps;
}

export function redactScript(source: string): string {
  return source
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      const indent = line.match(/^\s*/)?.[0] ?? "";
      const fill = trimmed.match(/^fill\s+([\s\S]+)$/i);
      if (fill) {
        const field = takeFieldAndValue(fill[1]);
        if (!field || !SECRET_FIELD.test(field.target)) return line;
        return `${indent}fill ${quoteIfNeeded(field.target)} [redacted]`;
      }
      const see = trimmed.match(/^see\s+([\s\S]+)$/i);
      if (!see) return line;
      const step = parseSee(see[1], "redact");
      if (step.value === undefined || !SECRET_FIELD.test(step.target)) return line;
      return `${indent}see ${quoteIfNeeded(step.target)} is [redacted]`;
    })
    .join("\n");
}

export function scriptNeedsPause(steps: ScriptStep[]) {
  return steps.some((step) => step.kind === "pause");
}

export function describeStep(step: ScriptStep) {
  if (step.kind === "pause") return "pause — finish sign-in / OTP";
  if (step.kind === "goto") return `goto ${step.target}`;
  if (step.kind === "click") return `click ${step.target}`;
  if (step.kind === "fill") {
    return SECRET_FIELD.test(step.target)
      ? `fill ${step.target} [redacted]`
      : `fill ${step.target}`;
  }
  if (step.kind === "see") {
    if (step.value === undefined) return `see ${step.target}`;
    return SECRET_FIELD.test(step.target)
      ? `see ${step.target} is [redacted]`
      : `see ${step.target} is ${step.value}`;
  }
  if (step.ms !== undefined) return `wait ${step.ms}ms`;
  return `wait “${step.text}”`;
}

export function expectedFor(step: ScriptStep) {
  if (step.kind === "pause") {
    return "Sign-in or OTP can be finished in the open browser.";
  }
  if (step.kind === "goto") {
    return `The browser reaches ${step.target}.`;
  }
  if (step.kind === "click") {
    return `“${step.target}” is available and can be activated.`;
  }
  if (step.kind === "fill") {
    return `“${step.target}” accepts the value.`;
  }
  if (step.kind === "see") {
    if (step.value === undefined) {
      return `The form shows “${step.target}” as a field or a value.`;
    }
    return SECRET_FIELD.test(step.target)
      ? `“${step.target}” holds the expected value.`
      : `“${step.target}” is “${step.value}”.`;
  }
  if (step.ms !== undefined) {
    return `The page waits ${step.ms}ms without an error.`;
  }
  return `“${step.text}” is visible.`;
}

/** `see AI Model is deepseek-chat` or `see "AI Model" deepseek-chat`. */
function parseSee(rest: string, where: string): Extract<ScriptStep, { kind: "see" }> {
  const compared = rest.match(/^([\s\S]+?)\s+(?:=|is)\s+([\s\S]+)$/i);
  if (compared) {
    const target = takeLabel(compared[1]);
    const value = unquote(compared[2]);
    if (!target || !value) {
      throw new Error(`${where}: see needs a field, or a field and a value.`);
    }
    return { kind: "see", target, value };
  }
  if (rest.startsWith('"')) {
    const { token, rest: after } = takeToken(rest);
    if (!token) throw new Error(`${where}: see needs a field.`);
    return after
      ? { kind: "see", target: token, value: unquote(after) }
      : { kind: "see", target: token };
  }
  return { kind: "see", target: takeLabel(rest) };
}

/** `fill Churn Status healthy` → field “Churn Status”, value “healthy”. */
export function takeFieldAndValue(
  input: string,
): { target: string; value: string } | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('"')) {
    const { token, rest } = takeToken(trimmed);
    if (!rest) return null;
    return { target: token, value: unquote(rest) };
  }
  const quotedValue = trimmed.match(/^([\s\S]+)\s+("[^"]+")$/);
  if (quotedValue) {
    return { target: quotedValue[1].trim(), value: unquote(quotedValue[2]) };
  }
  const space = trimmed.search(/\s/);
  if (space === -1) return null;
  const last = trimmed.search(/\s\S+$/);
  if (last === -1) return null;
  return {
    target: trimmed.slice(0, last).trim(),
    value: trimmed.slice(last).trim(),
  };
}

function unquote(value: string) {
  const trimmed = value.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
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
