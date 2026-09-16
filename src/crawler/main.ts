/**
 * Entry point for the desktop app's inspection sidecar.
 *
 * The Tauri shell spawns `node crawler.cjs --url <target> ...`, reads one line
 * of JSON from stdout (the freshly created audit, or `{ "error": ... }`), and
 * then leaves this process alone. Progress is written to the audit file on
 * disk, which the UI polls, so nothing else has to cross the process boundary.
 */
import { draftInspectionSteps } from "@/lib/ai/draft";
import { runAudit } from "@/lib/audit/engine";
import { createAudit } from "@/lib/audit/store";
import { parseInspectTarget } from "@/lib/urls";

type Args = {
  url?: string;
  app?: string;
  label?: string;
  description?: string;
  maxPages?: number;
  interact?: boolean;
  script?: string;
  headed?: boolean;
  draft?: boolean;
  goal?: string;
  aiBase?: string;
  aiModel?: string;
};

function parseArgs(argv: string[]): Args {
  const args: Args = {};
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    const value = argv[index + 1];
    switch (flag) {
      case "--url":
        args.url = value;
        index += 1;
        break;
      case "--app":
        args.app = value;
        index += 1;
        break;
      case "--label":
        args.label = value;
        index += 1;
        break;
      case "--description":
        args.description = value;
        index += 1;
        break;
      case "--max-pages":
        args.maxPages = Number(value);
        index += 1;
        break;
      case "--interact":
        args.interact = value !== "0" && value !== "false";
        index += 1;
        break;
      case "--script":
        args.script = value;
        index += 1;
        break;
      case "--headed":
        args.headed = value !== "0" && value !== "false";
        index += 1;
        break;
      case "--draft-steps":
        args.draft = true;
        break;
      case "--goal":
        args.goal = value;
        index += 1;
        break;
      case "--ai-base":
        args.aiBase = value;
        index += 1;
        break;
      case "--ai-model":
        args.aiModel = value;
        index += 1;
        break;
      default:
        break;
    }
  }
  return args;
}

function emit(payload: unknown) {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.draft) {
    try {
      // Phase lines go out first; the shell forwards each as a UI event and
      // treats the final { script } / { error } line as the result.
      const script = await draftInspectionSteps(
        {
          url: args.url || "",
          goal: args.goal || process.env.PROBE_AI_GOAL || "",
          apiKey: process.env.PROBE_AI_KEY,
          baseUrl: args.aiBase || process.env.PROBE_AI_BASE,
          model: args.aiModel || process.env.PROBE_AI_MODEL,
        },
        (phase) => emit({ phase }),
      );
      emit({ script });
    } catch (error) {
      emit({ error: error instanceof Error ? error.message : "Could not draft steps" });
      process.exit(1);
    }
    return;
  }

  const rawTarget = args.app?.trim() || args.url?.trim();
  if (!rawTarget) {
    emit({ error: "Paste a URL or choose an app to inspect." });
    process.exit(1);
  }

  let targetUrl: string;
  try {
    targetUrl = parseInspectTarget(rawTarget);
  } catch (error) {
    emit({ error: error instanceof Error ? error.message : "Invalid URL" });
    process.exit(1);
  }

  let audit;
  try {
    audit = await createAudit({
      targetUrl,
      label: args.label,
      description: args.description,
      maxPages: Number.isFinite(args.maxPages) ? args.maxPages : undefined,
      interact: args.interact,
      script: args.script,
      headed: args.headed,
    });
  } catch (error) {
    emit({ error: error instanceof Error ? error.message : "Invalid steps" });
    process.exit(1);
  }
  emit(audit);

  await runAudit(audit.id);
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack : error}\n`);
  process.exit(1);
});
