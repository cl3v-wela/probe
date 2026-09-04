import path from "node:path";

/**
 * Where Probe keeps audits and plans on disk. The web server defaults to
 * `.data/` in the working directory; the Tauri shell points the crawler at the
 * per-user app data directory so both sides read the same files.
 */
export function dataRoot() {
  return process.env.PROBE_DATA_DIR || path.join(process.cwd(), ".data");
}
