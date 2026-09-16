import { randomBytes } from "node:crypto";
import { mkdtemp, writeFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import type { CDPSession, FileChooser, Frame, Page } from "playwright";

/**
 * Streams the inspection browser's viewport into Probe, and takes input back.
 *
 * Chromium's DevTools screencast hands us a JPEG whenever the page repaints.
 * Those frames are served as an MJPEG stream (multipart/x-mixed-replace) on a
 * loopback port, which an ordinary <img> renders as live video with no client
 * code. The same server accepts pointer and key events from the panel and
 * replays them through Playwright, so the user can finish a sign-in without a
 * separate browser window. The URLs carry a random token so other local
 * processes cannot guess them, and the server dies with the run.
 */
export type LiveView = {
  url: string;
  stop: () => Promise<void>;
};

/** One user gesture from the panel. x and y are fractions of the frame. */
export type LiveInput =
  | { t: "move"; x: number; y: number }
  | { t: "down" | "up"; x: number; y: number; button?: LiveButton; clicks?: number }
  | { t: "wheel"; x: number; y: number; dx: number; dy: number }
  | { t: "keydown" | "keyup"; key: string }
  | { t: "text"; text: string };

type LiveButton = "left" | "middle" | "right";

const BOUNDARY = "probe-frame";
const IDLE_PING_MS = 4000;
const MAX_INPUT_BODY = 64 * 1024;
const MAX_CHOOSER_BODY = 32 * 1024 * 1024;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export async function startLiveView(page: Page): Promise<LiveView | null> {
  let cdp: CDPSession;
  try {
    cdp = await page.context().newCDPSession(page);
  } catch {
    return null; // Not Chromium, or the page went away already.
  }

  const token = randomBytes(12).toString("hex");
  const clients = new Set<ServerResponse>();
  let latest: Buffer | null = null;
  // Viewport size in CSS pixels, from the last frame; needed to turn the
  // panel's fractional coordinates into page coordinates when the browser is
  // headed and Playwright reports no fixed viewport.
  let frameSize: { width: number; height: number } | null = null;
  const input = inputPump(page, () => page.viewportSize() ?? frameSize);
  // A click on <input type=file> in the live panel cannot show Chromium's
  // OS dialog. Playwright raises filechooser instead; we hold it until the
  // panel posts a path (desktop) or the file bytes (web).
  let pendingChooser: FileChooser | null = null;
  const onChooser = (chooser: FileChooser) => {
    if (pendingChooser) {
      void pendingChooser.setFiles([]).catch(() => undefined);
    }
    pendingChooser = chooser;
  };
  page.on("filechooser", onChooser);

  const send = (res: ServerResponse, frame: Buffer) => {
    res.write(
      `--${BOUNDARY}\r\nContent-Type: image/jpeg\r\nContent-Length: ${frame.length}\r\n\r\n`,
    );
    res.write(frame);
    res.write("\r\n");
  };

  cdp.on("Page.screencastFrame", (event) => {
    latest = Buffer.from(event.data, "base64");
    const { deviceWidth, deviceHeight } = event.metadata;
    if (deviceWidth > 0 && deviceHeight > 0) {
      frameSize = { width: deviceWidth, height: deviceHeight };
    }
    for (const res of clients) send(res, latest);
    cdp
      .send("Page.screencastFrameAck", { sessionId: event.sessionId })
      .catch(() => undefined);
  });

  const start = () =>
    cdp
      .send("Page.startScreencast", {
        format: "jpeg",
        quality: 55,
        maxWidth: 1280,
        maxHeight: 800,
        everyNthFrame: 1,
      })
      .catch(() => undefined);
  await start();
  // Chromium drops the screencast on some navigations; ask again each time
  // the main frame lands somewhere new.
  const onNavigated = (frame: Frame) => {
    if (frame === page.mainFrame()) void start();
  };
  page.on("framenavigated", onNavigated);

  // Static pages produce no frames; resend the last one now and then so a
  // client that connects late, or a proxy with an idle timeout, still sees it.
  const ping = setInterval(() => {
    if (!latest) return;
    for (const res of clients) send(res, latest);
  }, IDLE_PING_MS);

  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const headers = { "Cache-Control": "no-store", ...CORS };
    if (req.method === "OPTIONS") {
      res.writeHead(204, headers);
      res.end();
      return;
    }
    if (url.pathname === `/chooser/${token}` && req.method === "GET") {
      res.writeHead(200, { ...headers, "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          waiting: Boolean(pendingChooser),
          multiple: Boolean(pendingChooser?.isMultiple()),
        }),
      );
      return;
    }
    if (url.pathname === `/chooser/${token}` && req.method === "POST") {
      void readBody(req, MAX_CHOOSER_BODY)
        .then(async (body) => {
          const chooser = pendingChooser;
          pendingChooser = null;
          if (!chooser) {
            res.writeHead(409, { ...headers, "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "No file picker is open." }));
            return;
          }
          const files = await filesFromChooserBody(body);
          if (files.length === 0) {
            await chooser.setFiles([]).catch(() => undefined);
          } else {
            await chooser.setFiles(files);
          }
          res.writeHead(200, { ...headers, "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true }));
        })
        .catch(() => {
          res.writeHead(400, headers);
          res.end();
        });
      return;
    }
    if (url.pathname === `/input/${token}` && req.method === "POST") {
      void readBody(req, MAX_INPUT_BODY)
        .then((body) => {
          const events = parseInputs(body);
          input.push(events);
          res.writeHead(events.length ? 202 : 400, headers);
          res.end();
        })
        .catch(() => {
          res.writeHead(413, headers);
          res.end();
        });
      return;
    }
    if (url.pathname === `/stream/${token}`) {
      res.writeHead(200, {
        ...headers,
        "Content-Type": `multipart/x-mixed-replace; boundary=${BOUNDARY}`,
        Connection: "keep-alive",
      });
      clients.add(res);
      if (latest) send(res, latest);
      req.on("close", () => clients.delete(res));
      return;
    }
    if (url.pathname === `/frame/${token}`) {
      if (!latest) {
        res.writeHead(204, headers);
        res.end();
        return;
      }
      res.writeHead(200, { ...headers, "Content-Type": "image/jpeg" });
      res.end(latest);
      return;
    }
    res.writeHead(404, headers);
    res.end();
  });

  try {
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => resolve());
    });
  } catch {
    clearInterval(ping);
    page.off("framenavigated", onNavigated);
    page.off("filechooser", onChooser);
    await cdp.detach().catch(() => undefined);
    return null;
  }
  const { port } = server.address() as AddressInfo;

  return {
    url: `http://127.0.0.1:${port}/stream/${token}`,
    async stop() {
      clearInterval(ping);
      page.off("framenavigated", onNavigated);
      page.off("filechooser", onChooser);
      pendingChooser = null;
      input.close();
      await cdp.send("Page.stopScreencast").catch(() => undefined);
      await cdp.detach().catch(() => undefined);
      for (const res of clients) res.end();
      clients.clear();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

async function filesFromChooserBody(body: string): Promise<string[]> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return [];
  }
  if (!parsed || typeof parsed !== "object") return [];
  const payload = parsed as {
    cancel?: boolean;
    paths?: unknown;
    files?: unknown;
  };
  if (payload.cancel) return [];
  if (Array.isArray(payload.paths)) {
    return payload.paths.filter(
      (item): item is string => typeof item === "string" && item.trim().length > 0,
    );
  }
  if (!Array.isArray(payload.files)) return [];
  const dir = await mkdtemp(path.join(tmpdir(), "probe-upload-"));
  const out: string[] = [];
  for (const item of payload.files) {
    if (!item || typeof item !== "object") continue;
    const file = item as { name?: unknown; data?: unknown };
    if (typeof file.data !== "string" || !file.data) continue;
    const name =
      typeof file.name === "string"
        ? path.basename(file.name).replace(/[^\w.\-]+/g, "_")
        : "upload.bin";
    const dest = path.join(dir, name || "upload.bin");
    await writeFile(dest, Buffer.from(file.data, "base64"));
    out.push(dest);
  }
  return out;
}

function readBody(req: IncomingMessage, limit: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function parseInputs(body: string): LiveInput[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return [];
  }
  const list = Array.isArray(parsed) ? parsed : [parsed];
  return list.filter(isLiveInput);
}

function isLiveInput(value: unknown): value is LiveInput {
  if (!value || typeof value !== "object") return false;
  const e = value as Record<string, unknown>;
  const fraction = (n: unknown) => typeof n === "number" && Number.isFinite(n);
  switch (e.t) {
    case "move":
      return fraction(e.x) && fraction(e.y);
    case "down":
    case "up":
      return (
        fraction(e.x) &&
        fraction(e.y) &&
        (e.button === undefined || e.button === "left" || e.button === "middle" || e.button === "right") &&
        (e.clicks === undefined || fraction(e.clicks))
      );
    case "wheel":
      return fraction(e.x) && fraction(e.y) && fraction(e.dx) && fraction(e.dy);
    case "keydown":
    case "keyup":
      return typeof e.key === "string" && e.key.length > 0 && e.key.length < 32;
    case "text":
      return typeof e.text === "string" && e.text.length > 0 && e.text.length <= 4096;
    default:
      return false;
  }
}

/** DOM KeyboardEvent.key names that Playwright spells differently or cannot send. */
const KEY_NAMES: Record<string, string | null> = {
  " ": "Space",
  Unidentified: null,
  Dead: null,
  Process: null,
  AltGraph: "AltGraph",
};

/**
 * Replays panel input through Playwright in arrival order. Pointer moves
 * that pile up while an earlier event is still being sent collapse into the
 * latest one, so a fast hand does not leave the page lagging behind.
 */
function inputPump(
  page: Page,
  viewport: () => { width: number; height: number } | null,
) {
  const queue: LiveInput[] = [];
  let pumping = false;
  let closed = false;

  const at = (e: { x: number; y: number }) => {
    const size = viewport() ?? { width: 1280, height: 800 };
    return {
      x: Math.min(Math.max(e.x, 0), 1) * size.width,
      y: Math.min(Math.max(e.y, 0), 1) * size.height,
    };
  };

  const apply = async (e: LiveInput) => {
    switch (e.t) {
      case "move": {
        const p = at(e);
        await page.mouse.move(p.x, p.y);
        return;
      }
      case "down": {
        const p = at(e);
        await page.mouse.move(p.x, p.y);
        await page.mouse.down({ button: e.button ?? "left", clickCount: e.clicks ?? 1 });
        return;
      }
      case "up": {
        const p = at(e);
        await page.mouse.move(p.x, p.y);
        await page.mouse.up({ button: e.button ?? "left", clickCount: e.clicks ?? 1 });
        return;
      }
      case "wheel": {
        const p = at(e);
        await page.mouse.move(p.x, p.y);
        await page.mouse.wheel(e.dx, e.dy);
        return;
      }
      case "keydown":
      case "keyup": {
        const key = e.key in KEY_NAMES ? KEY_NAMES[e.key] : e.key;
        if (!key) return;
        try {
          if (e.t === "keydown") await page.keyboard.down(key);
          else await page.keyboard.up(key);
        } catch {
          // A character Playwright has no key code for (another layout,
          // an emoji): insert it as text instead so typing still lands.
          if (e.t === "keydown" && [...e.key].length === 1) {
            await page.keyboard.insertText(e.key);
          }
        }
        return;
      }
      case "text":
        await page.keyboard.insertText(e.text);
        return;
    }
  };

  const pump = async () => {
    if (pumping) return;
    pumping = true;
    while (queue.length && !closed) {
      const next = queue.shift()!;
      await apply(next).catch(() => undefined);
    }
    pumping = false;
  };

  return {
    push(events: LiveInput[]) {
      if (closed) return;
      for (const e of events) {
        const last = queue[queue.length - 1];
        if (e.t === "move" && last?.t === "move") queue[queue.length - 1] = e;
        else queue.push(e);
      }
      void pump();
    },
    close() {
      closed = true;
      queue.length = 0;
    },
  };
}
