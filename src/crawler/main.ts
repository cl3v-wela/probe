/**
 * Entry point for the desktop app's inspection sidecar.
 *
 * The Tauri shell spawns `node crawler.cjs --url <target> ...`, reads one line
 * of JSON from stdout (the freshly created audit, or `{ "error": ... }`), and
 * then leaves this process alone. Progress is written to the audit file on
 * disk, which the UI polls, so nothing else has to cross the process boundary.
 *
 * CI / local gate: pass `--fail-on`, `--output`, or `--ci` for headless mode
 * (see `npm run inspect`).
 */
import { draftInspectionSteps } from "@/lib/ai/draft";
import { runInspectCli, type InspectCliArgs } from "@/lib/audit/inspect-cli";

function parseArgs(argv: string[]): InspectCliArgs & { draft?: boolean; goal?: string; aiBase?: string; aiModel?: string } {
  const args: InspectCliArgs & {
    draft?: boolean;
    goal?: string;
    aiBase?: string;
    aiModel?: string;
  } = {};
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
      case "--ci":
        args.ci = true;
        break;
      case "--fail-on":
        args.failOn = value;
        index += 1;
        break;
      case "--timeout-ms":
        args.timeoutMs = Number(value);
        index += 1;
        break;
      case "--output":
        args.output = value;
        index += 1;
        break;
      case "--format":
        args.format = value;
        index += 1;
        break;
      case "--json-stdout":
        args.jsonStdout = true;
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

  const code = await runInspectCli(args);
  process.exit(code);
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack : error}\n`);
  process.exit(1);
});
