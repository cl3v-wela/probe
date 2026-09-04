/**
 * Entry point for the desktop app's inspection sidecar.
 *
 * The Tauri shell spawns `node crawler.cjs --url <target> ...`, reads one line
 * of JSON from stdout (the freshly created audit, or `{ "error": ... }`), and
 * then leaves this process alone. Progress is written to the audit file on
 * disk, which the UI polls, so nothing else has to cross the process boundary.
 */
import { runAudit } from "@/lib/audit/engine";
import { createAudit } from "@/lib/audit/store";
import { parseHttpUrl } from "@/lib/urls";

type Args = {
  url?: string;
  label?: string;
  maxPages?: number;
  interact?: boolean;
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
      case "--label":
        args.label = value;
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
  if (!args.url?.trim()) {
    emit({ error: "Paste a URL to inspect." });
    process.exit(1);
  }

  let targetUrl: string;
  try {
    targetUrl = parseHttpUrl(args.url.trim()).href;
  } catch (error) {
    emit({ error: error instanceof Error ? error.message : "Invalid URL" });
    process.exit(1);
  }

  const audit = await createAudit({
    targetUrl,
    label: args.label,
    maxPages: Number.isFinite(args.maxPages) ? args.maxPages : undefined,
    interact: args.interact,
  });
  emit(audit);

  await runAudit(audit.id);
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack : error}\n`);
  process.exit(1);
});
