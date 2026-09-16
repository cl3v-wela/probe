export type ScriptStep =
  | { kind: "goto"; target: string }
  | { kind: "click"; target: string }
  | { kind: "fill"; target: string; value: string }
  /** Sets a local file on an upload field; never opens the OS file dialog. */
  | { kind: "upload"; target: string; path: string }
  | { kind: "wait"; ms?: number; text?: string }
  /** `exact` demands the whole value match; `is` alone accepts a contained match. */
  | { kind: "see"; target: string; value?: string; exact?: boolean }
  | { kind: "press"; key: string }
  /** Reads a field (or `url` / `title`) and keeps it as `{name}` for later steps. */
  | { kind: "remember"; target: string; name: string }
  | { kind: "pause" };

const NAME_PATTERN = /^[A-Za-z_][\w-]*$/;
const PLACEHOLDER = /\{([A-Za-z_][\w-]*)\}/g;

/** Names referenced as `{name}` in a string. */
export function placeholdersIn(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER)].map((match) => match[1]);
}

/** Every string argument of a step that may contain `{name}`. */
export function stepTexts(step: ScriptStep): string[] {
  switch (step.kind) {
    case "goto":
    case "click":
      return [step.target];
    case "fill":
      return [step.target, step.value];
    case "upload":
      return [step.target, step.path];
    case "see":
      return step.value === undefined ? [step.target] : [step.target, step.value];
    case "wait":
      return step.text === undefined ? [] : [step.text];
    case "press":
      return [step.key];
    case "remember":
      return [step.target];
    case "pause":
      return [];
  }
}

/** Replaces `{name}` with remembered values; unknown names throw. */
export function substitute(text: string, lookup: (name: string) => string | undefined) {
  return text.replace(PLACEHOLDER, (_, name: string) => {
    const value = lookup(name);
    if (value === undefined) {
      throw new Error(`{${name}} was never remembered. Add remember <field> as ${name} on an earlier line.`);
    }
    return value;
  });
}

/** True for the pseudo-fields `remember` reads from the page itself. */
export function isPageProperty(target: string): target is "url" | "title" {
  return target === "url" || target === "title";
}

const KEY_ALIASES: Record<string, string> = {
  esc: "Escape",
  escape: "Escape",
  enter: "Enter",
  return: "Enter",
  tab: "Tab",
  space: "Space",
  spacebar: "Space",
  backspace: "Backspace",
  del: "Delete",
  delete: "Delete",
  up: "ArrowUp",
  down: "ArrowDown",
  left: "ArrowLeft",
  right: "ArrowRight",
  arrowup: "ArrowUp",
  arrowdown: "ArrowDown",
  arrowleft: "ArrowLeft",
  arrowright: "ArrowRight",
  home: "Home",
  end: "End",
  pageup: "PageUp",
  pgup: "PageUp",
  pagedown: "PageDown",
  pgdn: "PageDown",
  ctrl: "Control",
  control: "Control",
  shift: "Shift",
  alt: "Alt",
  option: "Alt",
  cmd: "Meta",
  command: "Meta",
  meta: "Meta",
  win: "Meta",
};

/** `esc` → Escape, `ctrl+s` → Control+s, `F5` stays F5. */
export function normalizeKey(input: string) {
  return input
    .trim()
    .split("+")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const alias = KEY_ALIASES[part.toLowerCase()];
      if (alias) return alias;
      if (/^f\d{1,2}$/i.test(part)) return part.toUpperCase();
      if (part.length === 1) return part;
      return part[0].toUpperCase() + part.slice(1).toLowerCase();
    })
    .join("+");
}

/**
 * A field holds a secret when its name *is* the secret (Password, OTP, API
 * Key), not when it merely mentions one (OTP Issuer Name, Token Expiry).
 * Word boundaries keep “Shipping” and “Spinner” from tripping on “pin”.
 */
const SECRET_WORD =
  /\b(password|passwd|passcode|secret|otp|token|pin|api\s*key|apikey)\b(?!\s+(name|issuer|method|type|expiry|expires|expiration|length|enabled?|app|policy|hint|timeout|validity|provider|label|count|attempts|digits|required|url|sender|template|settings?)\b)/i;

export function isSecretField(target: string) {
  return SECRET_WORD.test(target.replace(/[_-]+/g, " "));
}

export function parseScript(source: string): ScriptStep[] {
  const steps: ScriptStep[] = [];
  // Names remembered so far, so a `{name}` used too early fails at parse
  // time with the line number rather than mid-run.
  const known = new Set<string>();
  const push = (step: ScriptStep, where: string) => {
    for (const text of stepTexts(step)) {
      for (const name of placeholdersIn(text)) {
        if (!known.has(name)) {
          throw new Error(
            `${where}: {${name}} is used before it is remembered. Add remember <field> as ${name} on an earlier line.`,
          );
        }
      }
    }
    if (step.kind === "remember") known.add(step.name);
    steps.push(step);
  };
  const lines = source.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const raw = lines[index].trim();
    if (!raw || raw.startsWith("#")) continue;
    const where = `line ${index + 1}`;
    const go = raw.match(/^(goto|go\s+to|open|visit)\s+(.+)$/i);
    if (go) {
      const target = go[2].trim();
      if (!target) throw new Error(`${where}: ${go[1]} needs a page or name.`);
      // `goto {doc}` is an address once the remembered URL is filled in.
      push(
        isAddress(target) || /^\{[A-Za-z_][\w-]*\}/.test(target)
          ? { kind: "goto", target }
          : { kind: "click", target: takeLabel(target) },
        where,
      );
      continue;
    }
    const match = raw.match(/^(\S+)(?:\s+([\s\S]+))?$/);
    if (!match) continue;
    const verb = match[1].toLowerCase();
    const rest = (match[2] ?? "").trim();
    if (verb === "pause") {
      push({ kind: "pause" }, where);
      continue;
    }
    if (
      verb !== "click" &&
      verb !== "fill" &&
      verb !== "upload" &&
      verb !== "attach" &&
      verb !== "wait" &&
      verb !== "see" &&
      verb !== "press" &&
      verb !== "remember"
    ) {
      throw new Error(
        `${where}: unknown step “${verb}”. Use goto, go to, click, fill, upload, see, remember, press, wait, or pause.`,
      );
    }
    if (!rest) {
      throw new Error(`${where}: ${verb} needs an argument.`);
    }
    if (verb === "remember") {
      push(parseRemember(rest, where), where);
      continue;
    }
    if (verb === "press") {
      const key = normalizeKey(takeLabel(rest));
      if (!key) throw new Error(`${where}: press needs a key, like press Escape.`);
      push({ kind: "press", key }, where);
      continue;
    }
    if (verb === "click") {
      push({ kind: "click", target: takeLabel(rest) }, where);
      continue;
    }
    if (verb === "see") {
      push(parseSee(rest, where), where);
      continue;
    }
    if (verb === "wait") {
      const ms = Number(rest);
      if (Number.isFinite(ms) && ms >= 0) {
        push({ kind: "wait", ms: Math.min(ms, 30_000) }, where);
      } else {
        push({ kind: "wait", text: takeLabel(rest) }, where);
      }
      continue;
    }
    if (verb === "upload" || verb === "attach") {
      const file = takeFieldAndValue(rest);
      if (!file) {
        throw new Error(
          `${where}: upload needs a field and a file path, like upload Attachment C:\\docs\\invoice.pdf.`,
        );
      }
      push({ kind: "upload", target: file.target, path: file.value }, where);
      continue;
    }
    const field = takeFieldAndValue(rest);
    if (!field) {
      throw new Error(`${where}: fill needs a field and a value.`);
    }
    push({ kind: "fill", target: field.target, value: field.value }, where);
  }
  return steps;
}

/** `remember Student Name as name`, `remember "Mobile No" as phone`, `remember url as doc`. */
function parseRemember(
  rest: string,
  where: string,
): Extract<ScriptStep, { kind: "remember" }> {
  const match = rest.match(/^([\s\S]+?)\s+as\s+(\S+)$/i);
  if (!match) {
    throw new Error(
      `${where}: remember needs a field and a name, like remember "Student Name" as name.`,
    );
  }
  const raw = takeLabel(match[1]);
  const name = match[2];
  if (!raw) throw new Error(`${where}: remember needs a field to read.`);
  if (!NAME_PATTERN.test(name)) {
    throw new Error(
      `${where}: “${name}” is not a valid name. Use letters, digits, _ or - (remember … as doc_name).`,
    );
  }
  const lowered = raw.toLowerCase();
  const target = isPageProperty(lowered) ? lowered : raw;
  return { kind: "remember", target, name };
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
        if (!field || !isSecretField(field.target)) return line;
        return `${indent}fill ${quoteIfNeeded(field.target)} [redacted]`;
      }
      const see = trimmed.match(/^see\s+([\s\S]+)$/i);
      if (!see) return line;
      const step = parseSee(see[1], "redact");
      if (step.value === undefined || !isSecretField(step.target)) return line;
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
  if (step.kind === "press") return `press ${step.key}`;
  if (step.kind === "remember") {
    return `remember ${quoteIfNeeded(step.target)} as ${step.name}`;
  }
  if (step.kind === "fill") {
    return isSecretField(step.target)
      ? `fill ${step.target} [redacted]`
      : `fill ${step.target}`;
  }
  if (step.kind === "upload") {
    return `upload ${step.target} ${fileNameOf(step.path)}`;
  }
  if (step.kind === "see") {
    if (step.value === undefined) return `see ${step.target}`;
    const word = step.exact ? "equals" : "is";
    return isSecretField(step.target)
      ? `see ${step.target} ${word} [redacted]`
      : `see ${step.target} ${word} ${step.value}`;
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
  if (step.kind === "press") {
    return `The page accepts the ${step.key} key.`;
  }
  if (step.kind === "remember") {
    if (step.target === "url") return `The current address is kept as {${step.name}}.`;
    if (step.target === "title") return `The page title is kept as {${step.name}}.`;
    return `“${step.target}” has a value, kept as {${step.name}}.`;
  }
  if (step.kind === "fill") {
    return `“${step.target}” accepts the value.`;
  }
  if (step.kind === "upload") {
    return `“${step.target}” accepts the file ${fileNameOf(step.path)}.`;
  }
  if (step.kind === "see") {
    if (step.value === undefined) {
      return `The page shows “${step.target}”.`;
    }
    if (isSecretField(step.target)) return `“${step.target}” holds the expected value.`;
    return step.exact
      ? `“${step.target}” is exactly “${step.value}”.`
      : `“${step.target}” is “${step.value}”.`;
  }
  if (step.ms !== undefined) {
    return `The page waits ${step.ms}ms without an error.`;
  }
  return `“${step.text}” is visible.`;
}

/**
 * `see AI Model is deepseek-chat`, `see "AI Model" deepseek-chat`, or
 * `see "OTP Issuer Name" equals {school}`. `is` passes when the shown value
 * contains the expected text; `equals` / `==` needs the whole value. A bare
 * `{name}` after `is` is also exact, since both sides are then real data.
 */
function parseSee(rest: string, where: string): Extract<ScriptStep, { kind: "see" }> {
  // A quoted sentence is page text, not `see <field> is <value>`.
  if (rest.startsWith('"')) {
    const { token, rest: after } = takeToken(rest);
    if (!token) throw new Error(`${where}: see needs a field.`);
    if (!after) return { kind: "see", target: token };
    const comparedQuoted = after.match(/^(==|=|is|equals)\s+([\s\S]+)$/i);
    if (comparedQuoted) {
      const value = unquote(comparedQuoted[2]);
      const word = comparedQuoted[1].toLowerCase();
      const exact = word === "==" || word === "equals" || /^\{[A-Za-z_][\w-]*\}$/.test(value);
      return exact
        ? { kind: "see", target: token, value, exact }
        : { kind: "see", target: token, value };
    }
    return { kind: "see", target: token, value: unquote(after) };
  }
  const compared = rest.match(/^([\s\S]+?)\s+(==|=|is|equals)\s+([\s\S]+)$/i);
  if (compared) {
    const target = takeLabel(compared[1]);
    const value = unquote(compared[3]);
    if (!target || !value) {
      throw new Error(`${where}: see needs a field, or a field and a value.`);
    }
    const word = compared[2].toLowerCase();
    const exact = word === "==" || word === "equals" || /^\{[A-Za-z_][\w-]*\}$/.test(value);
    return exact ? { kind: "see", target, value, exact } : { kind: "see", target, value };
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

function fileNameOf(filePath: string) {
  const parts = filePath.replace(/\\/g, "/").split("/");
  return parts[parts.length - 1] || filePath;
}

export function quoteIfNeeded(value: string) {
  return /\s/.test(value) ? `"${value}"` : value;
}

export function isAddress(target: string) {
  return /^(https?:\/\/|\/|\.\/)/i.test(target);
}
