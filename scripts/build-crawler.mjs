// Bundles the Node crawler sidecar into src-tauri/crawler/ so the desktop app
// can ship it as a resource. Playwright stays external (it loads browser
// drivers from its own package tree), so its packages are copied alongside.
import { build } from "esbuild";
import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "src-tauri", "crawler");

await rm(outDir, { recursive: true, force: true });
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
  external: ["playwright", "playwright-core"],
});

for (const pkg of ["playwright", "playwright-core"]) {
  await cp(
    path.join(root, "node_modules", pkg),
    path.join(outDir, "node_modules", pkg),
    { recursive: true, dereference: true },
  );
}

await writeFile(
  path.join(outDir, "package.json"),
  JSON.stringify({ name: "probe-crawler", private: true, type: "commonjs" }, null, 2),
);

console.log(`crawler bundled to ${path.relative(root, outDir)}`);
