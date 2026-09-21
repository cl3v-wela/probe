#!/usr/bin/env node
/**
 * Headless Probe inspection for local scripts and CI.
 *
 *   npm run inspect -- --url https://staging.example.com --fail-on caution
 *
 * Builds the crawler sidecar when missing, sets PROBE_DATA_DIR to ./.data by
 * default, and forwards exit codes (0 pass, 1 error, 2 gate, 3 timeout).
 */
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const crawlerDir = path.join(root, "src-tauri", "crawler");
const crawler = path.join(crawlerDir, "crawler.cjs");

if (!existsSync(crawler)) {
  console.error("Crawler bundle missing. Running npm run crawler:build …");
  const build = spawn("npm run crawler:build", {
    cwd: root,
    shell: true,
    stdio: "inherit",
  });
  build.on("exit", (code) => {
    if (code !== 0) process.exit(code ?? 1);
    run();
  });
} else {
  run();
}

function run() {
  const dataDir =
    process.env.PROBE_DATA_DIR ?? path.join(root, ".data");
  const child = spawn(process.execPath, [crawler, ...process.argv.slice(2)], {
    cwd: crawlerDir,
    stdio: "inherit",
    env: {
      ...process.env,
      PROBE_DATA_DIR: dataDir,
    },
  });
  child.on("exit", (code) => process.exit(code ?? 1));
}
