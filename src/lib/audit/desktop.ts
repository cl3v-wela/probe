// Launches a desktop app and returns a Playwright page for its UI.
// Electron apps are opened with Playwright's Electron runner. Chromium /
// WebView2 / Tauri windows are launched with a debug port and attached over
// CDP. Native Win32 / WPF / Qt without a webview is not supported.

import { spawn, execFile, type ChildProcess } from "node:child_process";
import { createConnection } from "node:net";
import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import {
  _electron as electron,
  chromium,
  type Browser,
  type ElectronApplication,
  type Page,
} from "playwright";
import type { AppTarget } from "./app-target";

export type DesktopSession = {
  page: Page;
  close: () => Promise<void>;
};

const WINDOW_MS = 30_000;
const PORT_MS = 20_000;

export async function launchDesktopApp(target: AppTarget): Promise<DesktopSession> {
  const executable = resolveExecutable(target.executable);
  if (!existsSync(executable)) {
    throw new Error(`The app was not found: ${executable}`);
  }

  try {
    return await launchElectron(executable, target.args);
  } catch (electronError) {
    try {
      return await launchViaCdp(executable, target.args);
    } catch (cdpError) {
      throw new Error(
        [
          `Could not drive ${path.basename(executable)}.`,
          "Probe can automate Electron apps, and Chromium / Edge WebView2 / Tauri windows when a debug port is available.",
          "Native Win32, WPF, WinUI, or Qt without a webview is not supported yet.",
          electronError instanceof Error ? electronError.message : String(electronError),
          cdpError instanceof Error ? cdpError.message : String(cdpError),
        ].join(" "),
      );
    }
  }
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

async function launchElectron(
  executable: string,
  args: string[],
): Promise<DesktopSession> {
  const app: ElectronApplication = await electron.launch({
    executablePath: executable,
    args,
    timeout: 12_000,
  });
  try {
    const page = await app.firstWindow({ timeout: WINDOW_MS });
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
  const child = spawn(executable, [...args, `--remote-debugging-port=${port}`], {
    detached: process.platform !== "win32",
    stdio: "ignore",
    env: {
      ...process.env,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
    },
    windowsHide: false,
  });
  if (!child.pid) {
    throw new Error("The process did not start.");
  }
  child.unref();

  try {
    await waitForPort(port, PORT_MS);
    const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, {
      timeout: 10_000,
    });
    const page = await firstCdpPage(browser);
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

async function firstCdpPage(browser: Browser): Promise<Page> {
  const deadline = Date.now() + WINDOW_MS;
  while (Date.now() < deadline) {
    for (const context of browser.contexts()) {
      const page = context.pages().find((item) => !item.url().startsWith("devtools://"));
      if (page) return page;
    }
    await delay(250);
  }
  const context = browser.contexts()[0];
  if (context) {
    try {
      return await context.waitForEvent("page", { timeout: 5_000 });
    } catch {
      // Fall through.
    }
  }
  throw new Error("The app started but no window was reachable over Chrome DevTools.");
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
