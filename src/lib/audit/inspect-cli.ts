import { readFile, writeFile } from "node:fs/promises";
import { renderAuditJson } from "@/lib/export/json";
import type { ExportFormat } from "@/lib/export/formats";
import { runAudit } from "./engine";
import { gateFailed, INSPECT_EXIT, parseFailOn } from "./gate";
import { renderAuditExport } from "./report";
import { createAudit, getAudit, isLiveStatus, requestStop } from "./store";
import type { Audit } from "./types";
import { parseInspectTarget } from "@/lib/urls";

export type InspectCliArgs = {
  url?: string;
  app?: string;
  label?: string;
  description?: string;
  maxPages?: number;
  interact?: boolean;
  script?: string;
  headed?: boolean;
  ci?: boolean;
  failOn?: string;
  timeoutMs?: number;
  output?: string;
  format?: string;
  jsonStdout?: boolean;
};

export class InspectTimeout extends Error {
  constructor() {
    super("Inspection timed out");
    this.name = "InspectTimeout";
  }
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function emit(payload: unknown) {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

function parseFormat(value: string | undefined): ExportFormat | "json" {
  if (value === "json" || value === "html" || value === "markdown") return value;
  return "json";
}

async function readScriptArg(value: string | undefined): Promise<string | undefined> {
  if (!value?.trim()) return undefined;
  if (value.startsWith("@")) {
    return readFile(value.slice(1), "utf8");
  }
  return value;
}

function ciMode(args: InspectCliArgs): boolean {
  return Boolean(
    args.ci || args.failOn || args.output || args.jsonStdout || args.timeoutMs,
  );
}

async function superviseRun(id: string, timeoutMs: number): Promise<void> {
  const started = Date.now();
  for (;;) {
    if (Date.now() - started >= timeoutMs) {
      throw new InspectTimeout();
    }
    const audit = await getAudit(id);
    if (!audit) throw new Error("Inspection disappeared from disk.");
    if (audit.status === "waiting") {
      throw new Error(
        "Inspection paused for sign-in (pause step). CI cannot press Continue — remove pause or sign in before the run.",
      );
    }
    if (!isLiveStatus(audit.status)) return;
    await sleep(500);
  }
}

async function writeOutput(
  audit: Audit,
  output: string,
  format: ExportFormat | "json",
  failOn: ReturnType<typeof parseFailOn>,
) {
  const body =
    format === "json"
      ? renderAuditJson(audit, failOn ?? undefined)
      : renderAuditExport(audit, format, {}, "full");
  await writeFile(output, body, "utf8");
}

function exitCode(audit: Audit, failOn: ReturnType<typeof parseFailOn>): number {
  if (audit.status === "failed" || audit.status === "waiting") {
    return INSPECT_EXIT.error;
  }
  if (
    audit.status !== "completed" &&
    !(audit.status === "stopped" && audit.pages.length > 0)
  ) {
    return INSPECT_EXIT.error;
  }
  if (failOn && gateFailed(audit.releaseCall, failOn)) {
    return INSPECT_EXIT.gate;
  }
  return INSPECT_EXIT.ok;
}

/** Headless inspection entry used by the crawler bundle and `npm run inspect`. */
export async function runInspectCli(args: InspectCliArgs): Promise<number> {
  const rawTarget = args.app?.trim() || args.url?.trim();
  if (!rawTarget) {
    emit({ error: "Pass --url or --app." });
    return INSPECT_EXIT.error;
  }

  let targetUrl: string;
  try {
    targetUrl = parseInspectTarget(rawTarget);
  } catch (error) {
    emit({ error: error instanceof Error ? error.message : "Invalid URL" });
    return INSPECT_EXIT.error;
  }

  const failOn = parseFailOn(args.failOn);
  if (args.failOn && !failOn) {
    emit({ error: "--fail-on must be ship, caution, or block." });
    return INSPECT_EXIT.error;
  }

  const script = await readScriptArg(args.script);
  let audit: Audit;
  try {
    audit = await createAudit({
      targetUrl,
      label: args.label,
      description: args.description,
      maxPages: Number.isFinite(args.maxPages) ? args.maxPages : undefined,
      interact: args.interact,
      script,
      headed: args.headed ?? false,
    });
  } catch (error) {
    emit({ error: error instanceof Error ? error.message : "Invalid steps" });
    return INSPECT_EXIT.error;
  }

  const ci = ciMode(args);
  if (!ci) {
    emit(audit);
  }

  const timeoutMs = args.timeoutMs ?? 10 * 60_000;
  const runPromise = runAudit(audit.id);

  try {
    if (ci) {
      await Promise.all([runPromise, superviseRun(audit.id, timeoutMs)]);
    } else {
      await runPromise;
      return INSPECT_EXIT.ok;
    }
  } catch (error) {
    if (error instanceof InspectTimeout) {
      await requestStop(audit.id).catch(() => undefined);
      emit({ error: error.message, id: audit.id });
      return INSPECT_EXIT.timeout;
    }
    emit({
      error: error instanceof Error ? error.message : String(error),
      id: audit.id,
    });
    return INSPECT_EXIT.error;
  }

  const final = (await getAudit(audit.id)) ?? audit;
  const format = parseFormat(args.format);

  if (args.output) {
    await writeOutput(final, args.output, format, failOn);
  }
  if (args.jsonStdout || (ci && !args.output)) {
    process.stdout.write(renderAuditJson(final, failOn ?? undefined));
  }

  return exitCode(final, failOn);
}
