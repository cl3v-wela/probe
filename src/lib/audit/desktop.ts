// Launches a desktop app and returns a Playwright page for its UI.
// Electron apps are opened with Playwright's Electron runner. Chromium /
// WebView2 / Tauri windows are launched with a debug port and attached over
// CDP. Native Win32 / WPF / Qt without a webview is not supported.

import { spawn, execFile, type ChildProcess } from "node:child_process";
import { createConnection } from "node:net";
import { existsSync, readdirSync, statSync } from "node:fs";
import { promisify } from "node:util";
import path from "node:path";
import {
  _electron as electron,
  chromium,
  type Browser,
  type ElectronApplication,
  type Page,
} from "playwright";
import type { AppTarget } from "./app-target";

const execFileAsync = promisify(execFile);

export type DesktopSession = {
  page: Page;
  close: () => Promise<void>;
};

const WINDOW_MS = 45_000;
const PORT_MS = 20_000;
const ELECTRON_LAUNCH_MS = 30_000;

export async function launchDesktopApp(target: AppTarget): Promise<DesktopSession> {
  const executable = resolveExecutable(target.executable);
  if (!existsSync(executable)) {
    throw new Error(`The app was not found: ${executable}`);
  }

  await closeRunning(executable);

  const errors: string[] = [];
  const electronApp = looksLikeElectron(executable);

  if (electronApp) {
    try {
      return await launchElectron(executable, target.args);
    } catch (electronError) {
      errors.push(
        electronError instanceof Error ? electronError.message : String(electronError),
      );
    }
  }

  try {
    return await launchViaCdp(executable, target.args);
  } catch (cdpError) {
    errors.push(cdpError instanceof Error ? cdpError.message : String(cdpError));
  }

  if (!electronApp) {
    try {
      return await launchElectron(executable, target.args);
    } catch (electronError) {
      errors.push(
        electronError instanceof Error ? electronError.message : String(electronError),
      );
    }
  }

  throw new Error(
    [
      `Could not drive ${path.basename(executable)}.`,
      "Probe can automate Electron apps, and Chromium / Edge WebView2 / Tauri windows when a debug port is available.",
      "Native Win32, WPF, WinUI, or Qt without a webview is not supported yet.",
      errors.filter(Boolean).join(" "),
    ]
      .filter(Boolean)
      .join(" "),
  );
}

function resolveExecutable(raw: string) {
  const resolved = path.resolve(raw);
  if (process.platform === "darwin" && resolved.endsWith(".app")) {
    const macos = path.join(resolved, "Contents", "MacOS");
    try {
      const bin = readdirSync(macos).find((name) => !name.startsWith("."));
      if (bin) return path.join(macos, bin);
    } catch {
      // Fall through and let launch fail with a clearer path error.
    }
  }
  if (existsSync(resolved) && statSync(resolved).isDirectory()) {
    throw new Error(`Pick the app executable, not the folder (${resolved}).`);
  }
  return resolved;
}

function looksLikeElectron(executable: string) {
  const dir = path.dirname(executable);
  return (
    existsSync(path.join(dir, "resources", "app.asar")) ||
    existsSync(path.join(dir, "resources", "electron.asar")) ||
    existsSync(path.join(dir, "resources", "app.asar.unpacked"))
  );
}

async function launchElectron(
  executable: string,
  args: string[],
): Promise<DesktopSession> {
  const app: ElectronApplication = await electron.launch({
    executablePath: executable,
    args,
    cwd: path.dirname(executable),
    timeout: ELECTRON_LAUNCH_MS,
  });
  try {
    const existing = app.windows().find((page) => !page.url().startsWith("devtools://"));
    const page = existing ?? (await app.firstWindow({ timeout: WINDOW_MS }));
    return {
      page,
      close: async () => {
        await app.close().catch(() => undefined);
      },
    };
  } catch (error) {
    await app.close().catch(() => undefined);
    throw error;
  }
}

async function launchViaCdp(
  executable: string,
  args: string[],
): Promise<DesktopSession> {
  const port = 9222 + Math.floor(Math.random() * 1000);
  const debug = `--remote-debugging-port=${port} --remote-allow-origins=*`;
  const attempts = [
    { flags: args, env: webviewEnv(debug) },
    {
      flags: [`--remote-debugging-port=${port}`, "--remote-allow-origins=*", ...args],
      env: webviewEnv(debug),
    },
    {
      flags: [...args, "--", `--remote-debugging-port=${port}`, "--remote-allow-origins=*"],
      env: webviewEnv(debug),
    },
  ];
  let lastError: Error | undefined;
  for (const attempt of attempts) {
    try {
      return await connectSpawned(executable, attempt.flags, port, attempt.env);
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
    }
  }
  throw lastError ?? new Error("Could not open a debug port on the app.");
}

function webviewEnv(debug: string) {
  return {
    ...process.env,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: debug,
  };
}

async function connectSpawned(
  executable: string,
  flags: string[],
  port: number,
  env: NodeJS.ProcessEnv,
): Promise<DesktopSession> {
  const child = spawn(executable, flags, {
    cwd: path.dirname(executable),
    detached: process.platform !== "win32",
    stdio: "ignore",
    env,
    windowsHide: false,
  });
  if (!child.pid) {
    throw new Error("The process did not start.");
  }
  child.unref();

  try {
    await waitForPortOrExit(child, port, PORT_MS);
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, {
      timeout: 10_000,
    });
    const page = await readyCdpPage(browser);
    return {
      page,
      close: async () => {
        await browser.close().catch(() => undefined);
        killTree(child);
      },
    };
  } catch (error) {
    killTree(child);
    throw error;
  }
}

async function readyCdpPage(browser: Browser): Promise<Page> {
  const started = Date.now();
  let lastError: Error | undefined;
  while (Date.now() - started < WINDOW_MS) {
    try {
      const page = await firstCdpPage(browser);
      await waitForAppDocument(page);
      if (!page.isClosed()) return page;
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
    }
    await delay(250);
  }
  throw (
    lastError ??
    new Error("The app started but no window was reachable over Chrome DevTools.")
  );
}

async function firstCdpPage(browser: Browser): Promise<Page> {
  const started = Date.now();
  while (Date.now() - started < WINDOW_MS) {
    for (const context of browser.contexts()) {
      const page = context.pages().find((item) => isAppPage(item));
      if (page) return page;
    }
    await delay(250);
  }
  const context = browser.contexts()[0];
  if (context) {
    try {
      const page = await context.waitForEvent("page", { timeout: 5_000 });
      if (isAppPage(page)) return page;
    } catch {
      // Fall through.
    }
  }
  throw new Error("The app started but no window was reachable over Chrome DevTools.");
}

function isAppPage(page: Page) {
  const url = page.url();
  if (!url || url === "about:blank" || url === "about:srcdoc") return false;
  if (url.startsWith("devtools://") || url.startsWith("chrome://") || url.startsWith("edge://")) {
    return false;
  }
  return true;
}

async function waitForAppDocument(page: Page) {
  await page.waitForLoadState("domcontentloaded", { timeout: WINDOW_MS }).catch(() => undefined);
  const started = Date.now();
  while (Date.now() - started < WINDOW_MS) {
    const title = await page.title().catch(() => "");
    const text = await page
      .locator("body")
      .innerText()
      .catch(() => "");
    const painted = text.replace(/\s+/g, " ").trim().length > 20;
    if (painted && !/^loading\b/i.test(title.trim())) return;
    await delay(250);
  }
}

function waitForPortOrExit(child: ChildProcess, port: number, timeoutMs: number) {
  return new Promise<void>((resolve, reject) => {
    const onExit = (code: number | null) => {
      cleanup();
      reject(
        new Error(
          `The app exited before a window opened${code == null ? "" : ` (code ${code})`}. Close every copy of it, then Inspect again.`,
        ),
      );
    };
    const onReady = () => {
      cleanup();
      resolve();
    };
    const onFail = (error: Error) => {
      cleanup();
      reject(error);
    };
    const cleanup = () => {
      child.off("exit", onExit);
    };
    child.once("exit", onExit);
    waitForPort(port, timeoutMs).then(onReady, onFail);
  });
}

function waitForPort(port: number, timeoutMs: number) {
  const started = Date.now();
  return new Promise<void>((resolve, reject) => {
    const attempt = () => {
      const socket = createConnection({ host: "127.0.0.1", port }, () => {
        socket.end();
        resolve();
      });
      socket.on("error", () => {
        socket.destroy();
        if (Date.now() - started > timeoutMs) {
          reject(
            new Error(
              `No debug port opened on ${port}. The app may not be Electron, Chromium, or a WebView2/Tauri shell.`,
            ),
          );
          return;
        }
        setTimeout(attempt, 200);
      });
    };
    attempt();
  });
}

async function closeRunning(executable: string) {
  if (process.platform !== "win32") return;
  if (!(await isExeRunning(executable))) return;
  const image = path.basename(executable);
  try {
    await execFileAsync("taskkill", ["/IM", image, "/T", "/F"]);
  } catch {
    // taskkill exits non-zero when the process is already gone.
  }
  const deadline = Date.now() + 8_000;
  while (Date.now() < deadline) {
    if (!(await isExeRunning(executable))) {
      await delay(500);
      return;
    }
    await delay(200);
  }
}

async function isExeRunning(executable: string) {
  const image = path.basename(executable);
  if (process.platform !== "win32") return false;
  try {
    const { stdout } = await execFileAsync("tasklist", [
      "/FI",
      `IMAGENAME eq ${image}`,
      "/NH",
    ]);
    return stdout.toLowerCase().includes(image.toLowerCase());
  } catch {
    return false;
  }
}

function killTree(child: ChildProcess) {
  const pid = child.pid;
  if (!pid) return;
  if (process.platform === "win32") {
    execFile("taskkill", ["/PID", String(pid), "/T", "/F"], () => undefined);
    return;
  }
  try {
    process.kill(-pid, "SIGTERM");
  } catch {
    child.kill("SIGTERM");
  }
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
