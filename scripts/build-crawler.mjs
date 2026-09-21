// Bundles the Node crawler sidecar into src-tauri/crawler/ so the desktop app
// can ship it as a resource. Playwright stays external (it loads browser
// drivers from its own package tree), so its packages are copied alongside.
//
// Do not wipe the output folder: on Windows a previous sidecar or Explorer
// handle keeps it locked (EBUSY on rmdir). Overwrite crawler.cjs in place
// and only copy Playwright when it is missing.
import { existsSync } from "node:fs";
import { build } from "esbuild";
import { cp, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "src-tauri", "crawler");

await mkdir(outDir, { recursive: true });

await build({
  entryPoints: [path.join(root, "src/crawler/main.ts")],
  outfile: path.join(outDir, "crawler.cjs"),
  bundle: true,
  platform: "node",
  target: "node18",
  format: "cjs",
  sourcemap: false,
  logLevel: "info",
  tsconfig: path.join(root, "tsconfig.json"),
  allowOverwrite: true,
  external: ["playwright", "playwright-core", "sharp"],
});

for (const pkg of ["playwright", "playwright-core"]) {
  const dest = path.join(outDir, "node_modules", pkg);
  if (existsSync(dest)) continue;
  await mkdir(path.dirname(dest), { recursive: true });
  await cp(path.join(root, "node_modules", pkg), dest, {
    recursive: true,
    dereference: true,
  });
}

await writeFile(
  path.join(outDir, "package.json"),
  JSON.stringify({ name: "probe-crawler", private: true, type: "commonjs" }, null, 2),
);

console.log(`crawler bundled to ${path.relative(root, outDir)}`);
