#!/usr/bin/env node
// Issue Probe license keys, or list the ones already issued.
//
//   node scripts/issue-license.mjs --note "Juan dela Cruz"
//   node scripts/issue-license.mjs --note "Team" --devices 3 --expires 2027-01-31
//   node scripts/issue-license.mjs --count 5
//   node scripts/issue-license.mjs --list
//
// Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, from the environment or
// from .env.local / .env in the project root. The service role key is the
// admin secret: keep it out of the app and out of git.
//
// Keys are stored in clear (plus a hash the app looks up by), so you can also
// copy them from Table Editor → license_overview in the Supabase dashboard.
// To revoke one, set status = 'revoked' on its row in `licenses`.

import { createHash, randomInt } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O or 1/I

const USAGE = `Usage: node scripts/issue-license.mjs [options]

  --note <text>       who the key is for (shown in --list)
  --devices <n>       how many devices may activate it (default 1)
  --expires <date>    expiry date, like 2027-01-31 (default: never)
  --count <n>         issue several keys at once (max 100)
  --list              show issued keys, seats used, and last seen

Reads SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from the environment,
.env.local, or .env.`;

function loadEnvFiles() {
  for (const name of [".env.local", ".env"]) {
    let text;
    try {
      text = readFileSync(path.join(process.cwd(), name), "utf8");
    } catch {
      continue;
    }
    for (const line of text.split(/\r?\n/)) {
      const match = line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!match || match[1] in process.env) continue;
      process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, "$2");
    }
  }
}

function parseArgs(argv) {
  const args = { count: 1, devices: 1, note: null, expires: null, list: false };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const value = argv[i + 1];
    switch (flag) {
      case "--list":
        args.list = true;
        break;
      case "--note":
        args.note = value;
        i += 1;
        break;
      case "--expires":
        args.expires = value;
        i += 1;
        break;
      case "--devices":
        args.devices = Number(value);
        i += 1;
        break;
      case "--count":
        args.count = Number(value);
        i += 1;
        break;
      case "--help":
      case "-h":
        console.log(USAGE);
        process.exit(0);
        break;
      default:
        fail(`Unknown option ${flag}. Try --help.`);
    }
  }
  if (!Number.isInteger(args.devices) || args.devices < 1) fail("--devices must be a whole number of 1 or more.");
  if (!Number.isInteger(args.count) || args.count < 1 || args.count > 100) fail("--count must be between 1 and 100.");
  if (args.expires && Number.isNaN(Date.parse(args.expires))) fail("--expires must be a date, like 2027-01-31.");
  return args;
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

function newKey() {
  const groups = [];
  for (let g = 0; g < 4; g += 1) {
    let group = "";
    for (let c = 0; c < 4; c += 1) group += ALPHABET[randomInt(ALPHABET.length)];
    groups.push(group);
  }
  return `PROBE-${groups.join("-")}`;
}

// Must match public.license_hash in supabase/licenses.sql:
// sha256 of the upper-cased key with whitespace removed.
function hashKey(key) {
  return createHash("sha256").update(key.toUpperCase().replace(/\s/g, "")).digest("hex");
}

async function rest(url, serviceKey, route, init) {
  const response = await fetch(`${url}/rest/v1/${route}`, {
    ...init,
    headers: {
      apikey: serviceKey,
      // Legacy service_role keys are JWTs and also go in Authorization; the
      // newer sb_secret_… keys are apikey-only.
      ...(serviceKey.startsWith("eyJ") ? { Authorization: `Bearer ${serviceKey}` } : {}),
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(
      `Supabase said ${response.status}: ${text || response.statusText}\nDid you run supabase/licenses.sql?`,
    );
  }
  return text ? JSON.parse(text) : null;
}

async function main() {
  loadEnvFiles();
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/+$/, "");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!url || !serviceKey) {
    fail(
      "Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (environment or .env.local).\n" +
        "Both are under Project Settings → API in the Supabase dashboard.",
    );
  }
  const args = parseArgs(process.argv.slice(2));

  if (args.list) {
    const rows = await rest(url, serviceKey, "license_overview", { method: "GET" });
    if (!rows.length) {
      console.log("No keys issued yet. Issue some with --count 10.");
      return;
    }
    console.table(
      rows.map((row) => ({
        key: row.key,
        availability: row.availability,
        note: row.note ?? "",
        devices: row.devices,
        on: row.device_names ?? "",
        expires: row.expires_at ? row.expires_at.slice(0, 10) : "never",
        last_seen: row.last_seen_at ? row.last_seen_at.slice(0, 16).replace("T", " ") : "",
      })),
    );
    const free = rows.filter((row) => row.availability === "available").length;
    console.log(`${free} of ${rows.length} available to hand out.`);
    return;
  }

  const keys = Array.from({ length: args.count }, newKey);
  await rest(url, serviceKey, "licenses", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify(
      keys.map((key) => ({
        key,
        key_hash: hashKey(key),
        key_hint: key.slice(-4),
        max_devices: args.devices,
        expires_at: args.expires ? new Date(args.expires).toISOString() : null,
        note: args.note,
      })),
    ),
  });

  console.log(
    `${keys.length === 1 ? "Key" : `${keys.length} keys`} issued` +
      (args.note ? ` for ${args.note}` : "") +
      ` · ${args.devices} device${args.devices === 1 ? "" : "s"}` +
      (args.expires ? ` · expires ${args.expires}` : " · never expires") +
      "\n",
  );
  for (const key of keys) console.log(`  ${key}`);
  console.log("\nAlso in Supabase: Table Editor → license_overview, or --list here.");
}

main().catch((error) => {
  // Let the event loop drain instead of process.exit(): exiting while a
  // fetch socket is still closing trips a libuv assertion on Windows.
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
