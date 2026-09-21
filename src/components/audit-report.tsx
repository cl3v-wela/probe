"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AuditScreenshot, AuditScreenshotFrame } from "@/components/audit-screenshot";
import { CompareSummaryStrip, CompareView } from "@/components/audit-compare";
import type {
  AcceptanceCriterion,
  Audit,
  CriterionResult,
  Finding,
  ReleaseCall,
  Severity,
} from "@/lib/audit/types";
import type { AuditDiff } from "@/lib/audit/diff";
import { backend, IS_TAURI } from "@/lib/backend";
import { formatDate, formatShotTime, releaseCopy } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

const SEVERITY_INK: Record<Severity, string> = {
  critical: "text-red-600",
  high: "text-orange-600",
  medium: "text-amber-600",
  low: "text-muted-foreground",
  info: "text-sky-700",
};

const CALL_INK: Record<ReleaseCall, string> = {
  block: "text-red-600",
  caution: "text-amber-600",
  ship: "text-emerald-600",
};

type Tab = "criteria" | "findings" | "compare" | "pages" | "tests";

const RESULT_INK: Record<CriterionResult, string> = {
  pass: "text-emerald-600",
  fail: "text-red-600",
  skipped: "text-muted-foreground",
  pending: "text-muted-foreground/50",
  running: "text-[var(--seal)]",
};

export function AuditReport({
  audit,
  diff,
}: {
  audit: Audit;
  diff?: AuditDiff | null;
}) {
  const criteria = audit.criteria ?? [];
  const showPages = !criteria.some((item) => item.screenshot);
  const [tab, setTab] = useState<Tab>(criteria.length ? "criteria" : "findings");
  const [severity, setSeverity] = useState<Severity | null>(null);
  const previousStatus = useRef(audit.status);

  useEffect(() => {
    if (!showPages && tab === "pages") {
      setTab(criteria.length ? "criteria" : "findings");
    }
  }, [showPages, tab, criteria.length]);

  useEffect(() => {
    const wasLive =
      previousStatus.current === "queued" ||
      previousStatus.current === "running" ||
      previousStatus.current === "waiting";
    previousStatus.current = audit.status;
    if (
      wasLive &&
      (audit.status === "completed" || audit.status === "stopped") &&
      (audit.criteria?.length ?? 0) > 0
    ) {
      setTab("criteria");
    }
  }, [audit.status, audit.criteria?.length]);

  if (
    audit.status === "queued" ||
    audit.status === "running" ||
    audit.status === "waiting"
  ) {
    return <LiveRun audit={audit} />;
  }

  if (
    audit.status === "stopped" &&
    audit.pages.length === 0 &&
    audit.findings.length === 0
  ) {
    return (
      <div className="flex flex-col">
        <p className="border-b border-[var(--rule)] px-3 py-2 text-[13px] text-muted-foreground">
          Stopped {audit.targetUrl} before any pages were recorded.
        </p>
        {audit.script ? (
          <pre className="whitespace-pre-wrap px-3 py-2 font-mono text-[12px] leading-5 text-muted-foreground">
            {audit.script}
          </pre>
        ) : null}
      </div>
    );
  }

  if (audit.status === "failed") {
    return (
      <div className="flex flex-col">
        <p className="border-b border-[var(--rule)] px-3 py-2 text-[13px] text-muted-foreground">
          Could not finish {audit.targetUrl}.
        </p>
        <pre className="whitespace-pre-wrap border-b border-[var(--rule)] bg-destructive/10 px-3 py-2 font-mono text-[12px] leading-5 text-destructive">
          {audit.error || "Unknown error"}
        </pre>
        {audit.script ? (
          <pre className="whitespace-pre-wrap px-3 py-2 font-mono text-[12px] leading-5 text-muted-foreground">
            {audit.script}
          </pre>
        ) : null}
      </div>
    );
  }

  const counts = {
    critical: audit.findings.filter((f) => f.severity === "critical").length,
    high: audit.findings.filter((f) => f.severity === "high").length,
    medium: audit.findings.filter((f) => f.severity === "medium").length,
    low: audit.findings.filter((f) => f.severity === "low").length,
  };
  const visible = severity
    ? audit.findings.filter((finding) => finding.severity === severity)
    : audit.findings;
  const call = audit.releaseCall ?? "caution";
  const { urgent, next } = summaryBits(audit.summary);
  const passed = criteria.filter((item) => item.result === "pass").length;
  return (
    <div className="flex min-h-full flex-col">
      {diff ? <CompareSummaryStrip diff={diff} /> : null}
      {audit.status === "stopped" ? (
        <p className="border-b border-[var(--rule)] px-3 py-1.5 text-[12px] text-muted-foreground">
          Stopped early. This is what Probe had so far.
        </p>
      ) : null}

      <div className="border-b border-[var(--rule)] px-3 py-2">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span
            className={cn(
              "text-[20px] font-semibold tabular-nums leading-none",
              CALL_INK[call],
            )}
          >
            {criteria.length ? (
              <>
                {passed}
                <span className="text-[12px] font-medium text-muted-foreground">
                  /{criteria.length}
                </span>
              </>
            ) : (
              <>
                {audit.score}
                <span className="text-[12px] font-medium text-muted-foreground">/100</span>
              </>
            )}
          </span>
          <span className={cn("text-[13px] font-medium", CALL_INK[call])}>
            {criteria.length ? `${passed} steps passed` : null}
            {criteria.length ? " · " : null}
            {releaseCopy(audit.releaseCall)}
          </span>
          <span className="min-w-0 truncate text-[12px] text-muted-foreground">
            {audit.pages[0]?.url || audit.currentUrl || audit.targetUrl}
          </span>
          <span className="text-[12px] text-muted-foreground">
            {audit.pages.length} pages · {Math.round((audit.durationMs ?? 0) / 1000)}s ·{" "}
            {formatDate(audit.createdAt)}
          </span>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
          <Count
            n={counts.critical}
            label="critical"
            ink={SEVERITY_INK.critical}
            active={severity === "critical"}
            onClick={() => {
              setTab("findings");
              toggleSeverity("critical", severity, setSeverity);
            }}
          />
          <Count
            n={counts.high}
            label="high"
            ink={SEVERITY_INK.high}
            active={severity === "high"}
            onClick={() => {
              setTab("findings");
              toggleSeverity("high", severity, setSeverity);
            }}
          />
          <Count
            n={counts.medium}
            label="medium"
            ink={SEVERITY_INK.medium}
            active={severity === "medium"}
            onClick={() => {
              setTab("findings");
              toggleSeverity("medium", severity, setSeverity);
            }}
          />
          <Count
            n={counts.low}
            label="low"
            ink={SEVERITY_INK.low}
            active={severity === "low"}
            onClick={() => {
              setTab("findings");
              toggleSeverity("low", severity, setSeverity);
            }}
          />
        </div>
        {urgent ? (
          <p className="mt-1.5 text-[13px] leading-5 text-foreground/85">{urgent}</p>
        ) : null}
        {next ? (
          <p className="mt-1 text-[12px] leading-5 text-muted-foreground">{next}</p>
        ) : null}
      </div>

      <div className="probe-chrome flex items-center gap-2 border-b border-[var(--rule)] px-3 py-1.5">
        <div className="probe-seg" role="tablist">
          {criteria.length ? (
            <TabButton current={tab} id="criteria" onSelect={setTab}>
              Acceptance ({passed}/{criteria.length})
            </TabButton>
          ) : null}
          <TabButton current={tab} id="findings" onSelect={setTab}>
            Findings ({visible.length}
            {severity ? `/${audit.findings.length}` : ""})
          </TabButton>
          {diff ? (
            <TabButton current={tab} id="compare" onSelect={setTab}>
              Compare
            </TabButton>
          ) : null}
          {showPages ? (
            <TabButton current={tab} id="pages" onSelect={setTab}>
              Pages ({audit.pages.length})
            </TabButton>
          ) : null}
          <TabButton current={tab} id="tests" onSelect={setTab}>
            Tests ({audit.tests.length})
          </TabButton>
        </div>
      </div>

      {tab === "criteria" ? <CriteriaView audit={audit} /> : null}
      {tab === "findings" ? <FindingsTable findings={visible} /> : null}
      {tab === "compare" && diff ? <CompareView diff={diff} /> : null}
      {tab === "pages" ? <PagesTable audit={audit} /> : null}
      {tab === "tests" ? <TestsTable tests={audit.tests} /> : null}
    </div>
  );
}

function LiveRun({ audit }: { audit: Audit }) {
  const criteria = audit.criteria ?? [];
  const waiting = audit.status === "waiting";
  const current = criteria.find((item) => item.result === "running");
  const finished = criteria.filter(
    (item) =>
      item.result === "pass" ||
      item.result === "fail" ||
      item.result === "skipped",
  ).length;
  const href = audit.currentUrl || audit.targetUrl;
  const stuckOnLogin = stillOnLogin(href, current);

  return (
    <div className="flex flex-col">
      <div className="border-b border-[var(--rule)] px-3 py-2">
        <p className="truncate font-mono text-[12px] text-muted-foreground">{href}</p>
        <div className="mt-1.5 h-1 overflow-hidden bg-muted">
          <div
            className="h-full bg-[var(--seal)] transition-[width] duration-300"
            style={{ width: `${livePercent(audit, finished, Boolean(current))}%` }}
          />
        </div>
        <p className="mt-1.5 text-[13px]">{audit.progress}</p>
        {waiting ? (
          <p className="mt-1 text-[12px] text-muted-foreground">
            {audit.liveUrl
              ? "Finish password and OTP in the live browser below, then press Continue."
              : "A Chromium window is open. Finish password and OTP there, then press Continue."}{" "}
            Probe does not read your phone or authenticator.
          </p>
        ) : null}
        {stuckOnLogin ? (
          <p className="mt-1 text-[12px] text-amber-700">
            Still on the sign-in page. This step is not a login field — finish
            sign-in, or add a pause after Login.
          </p>
        ) : null}
      </div>
      {audit.liveUrl ? <LiveBrowser url={audit.liveUrl} waiting={waiting} /> : null}
      {criteria.length ? (
        <ol className="divide-y divide-[var(--rule)]">
          {criteria.map((item, index) => (
            <li
              key={item.id}
              className={cn(
                "flex items-start gap-3 px-3 py-1.5",
                item.result === "running" && "bg-muted/60",
              )}
            >
              <span className="w-5 shrink-0 text-right text-[12px] tabular-nums text-muted-foreground">
                {index + 1}
              </span>
              <span
                className={cn(
                  "w-12 shrink-0 text-[12px] font-medium capitalize",
                  RESULT_INK[item.result],
                )}
              >
                {liveResult(item.result, waiting)}
              </span>
              <span className="min-w-0 font-mono text-[12px] leading-5">
                {item.step}
                {item.detail && item.result === "fail" ? (
                  <span className="mt-0.5 block text-[12px] text-muted-foreground">
                    {item.detail}
                  </span>
                ) : null}
              </span>
            </li>
          ))}
        </ol>
      ) : audit.script ? (
        <pre className="whitespace-pre-wrap px-3 py-2 font-mono text-[12px] leading-5 text-muted-foreground">
          {audit.script}
        </pre>
      ) : null}
    </div>
  );
}

/**
 * The inspection browser, mirrored and driven. `url` is an MJPEG stream served
 * by the run itself, so a plain <img> plays it. Pointer and key events on the
 * panel are posted back to the same server, which replays them in the page.
 */
function LiveBrowser({ url, waiting }: { url: string; waiting: boolean }) {
  const [open, setOpen] = useState(true);
  const [failed, setFailed] = useState(false);
  const [focused, setFocused] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const send = useLiveInput(url.replace("/stream/", "/input/"));
  const chooser = useLiveFileChooser(url.replace("/stream/", "/chooser/"));

  // Where on the page a point over the image lands, as fractions. The image
  // is letterboxed inside its box, so bars around it are clamped to the edge.
  const place = (event: { clientX: number; clientY: number }) => {
    const img = image.current;
    if (!img || !img.naturalWidth || !img.naturalHeight) return null;
    const box = img.getBoundingClientRect();
    const scale = Math.min(box.width / img.naturalWidth, box.height / img.naturalHeight);
    const width = img.naturalWidth * scale;
    const height = img.naturalHeight * scale;
    const left = box.left + (box.width - width) / 2;
    const top = box.top + (box.height - height) / 2;
    return {
      x: Math.min(Math.max((event.clientX - left) / width, 0), 1),
      y: Math.min(Math.max((event.clientY - top) / height, 0), 1),
    };
  };

  const button = (n: number): "left" | "middle" | "right" =>
    n === 1 ? "middle" : n === 2 ? "right" : "left";

  // Wheel needs a non-passive listener to keep the app itself from scrolling.
  useEffect(() => {
    const el = frame.current;
    if (!el || !open || failed) return;
    const onWheel = (event: WheelEvent) => {
      const p = place(event);
      if (!p) return;
      event.preventDefault();
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
      send({ t: "wheel", ...p, dx: event.deltaX * unit, dy: event.deltaY * unit }, true);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
    // `place` and `send` are stable for the lifetime of the panel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, failed]);

  return (
    <div className="border-b border-[var(--rule)]">
      <div className="flex items-center justify-between px-3 py-1">
        <span className="flex items-center gap-1.5 text-[11px] font-medium tracking-[0.06em] text-muted-foreground uppercase">
          <span
            aria-hidden
            className={cn(
              "size-1.5 rounded-full",
              failed ? "bg-muted-foreground/40" : "bg-[var(--seal)]",
            )}
          />
          Live browser
          {!failed && open ? (
            <span className="font-normal normal-case tracking-normal">
              {chooser.waiting
                ? "— the page wants a file"
                : focused
                  ? "— keys go to the page"
                  : waiting
                    ? "— click the page to type into it"
                    : "— click to interact"}
            </span>
          ) : null}
        </span>
        <button
          type="button"
          className="text-[12px] text-muted-foreground underline-offset-2 hover:underline"
          onClick={() => setOpen((value) => !value)}
        >
          {open ? "Hide" : "Show"}
        </button>
      </div>
      {open ? (
        failed ? (
          <p className="px-3 pb-2 text-[12px] text-muted-foreground">
            The live view could not connect. It is only reachable on the machine
            running the inspection; the run itself is unaffected.
          </p>
        ) : (
          <>
          {chooser.waiting ? (
            <div className="flex items-center justify-between gap-2 border-t border-[var(--rule)] px-3 py-1.5">
              <p className="text-[12px] text-muted-foreground">
                Choose a file to attach. The live view cannot open the system picker.
              </p>
              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  className="text-[12px] text-muted-foreground underline-offset-2 hover:underline"
                  onClick={() => void chooser.cancel()}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="probe-btn-primary"
                  onClick={() => void chooser.pick()}
                >
                  Choose file…
                </button>
              </div>
            </div>
          ) : null}
          <div
            ref={frame}
            tabIndex={0}
            role="application"
            aria-label="Live inspection browser. Clicks and keys are sent to the page."
            className={cn(
              "select-none bg-neutral-900 outline-none",
              focused && "ring-2 ring-inset ring-[var(--seal)]",
            )}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onContextMenu={(event) => event.preventDefault()}
            onPointerMove={(event) => {
              const p = place(event);
              if (p) send({ t: "move", ...p });
            }}
            onPointerDown={(event) => {
              const p = place(event);
              if (!p) return;
              frame.current?.focus();
              frame.current?.setPointerCapture(event.pointerId);
              send({ t: "down", ...p, button: button(event.button), clicks: event.detail || 1 }, true);
            }}
            onPointerUp={(event) => {
              const p = place(event);
              if (!p) return;
              send({ t: "up", ...p, button: button(event.button), clicks: event.detail || 1 }, true);
            }}
            onKeyDown={(event) => {
              if (passThroughKey(event)) return;
              event.preventDefault();
              send({ t: "keydown", key: event.key }, true);
            }}
            onKeyUp={(event) => {
              if (passThroughKey(event)) return;
              event.preventDefault();
              send({ t: "keyup", key: event.key }, true);
            }}
            onPaste={(event) => {
              // The headless browser has no clipboard of its own, so paste is
              // carried over as text rather than as Ctrl+V.
              event.preventDefault();
              const text = event.clipboardData.getData("text/plain");
              if (text) send({ t: "text", text }, true);
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={image}
              src={url}
              alt="Live view of the inspection browser"
              draggable={false}
              className="mx-auto block max-h-[60vh] w-full cursor-default object-contain"
              onError={() => setFailed(true)}
            />
          </div>
          </>
        )
      ) : null}
    </div>
  );
}

/** Keys the app keeps: function keys, and paste, which arrives as text instead. */
function passThroughKey(event: { key: string; ctrlKey: boolean; metaKey: boolean }) {
  if (/^F\d{1,2}$/.test(event.key)) return true;
  return (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "v";
}

type LiveInput =
  | { t: "move"; x: number; y: number }
  | { t: "down" | "up"; x: number; y: number; button: "left" | "middle" | "right"; clicks: number }
  | { t: "wheel"; x: number; y: number; dx: number; dy: number }
  | { t: "keydown" | "keyup"; key: string }
  | { t: "text"; text: string };

/**
 * Posts panel input to the run. Moves are batched per animation frame so a
 * sweeping pointer does not become hundreds of requests; clicks and keys
 * flush at once so they do not wait behind a move.
 */
function useLiveFileChooser(chooserUrl: string) {
  const [waiting, setWaiting] = useState(false);
  const [multiple, setMultiple] = useState(false);
  const prompted = useRef(false);
  const fileInput = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function poll() {
      while (!cancelled) {
        try {
          const response = await fetch(chooserUrl, { cache: "no-store" });
          const body = (await response.json()) as {
            waiting?: boolean;
            multiple?: boolean;
          };
          if (!cancelled) {
            setWaiting(Boolean(body.waiting));
            setMultiple(Boolean(body.multiple));
          }
        } catch {
          if (!cancelled) setWaiting(false);
        }
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
    }
    void poll();
    return () => {
      cancelled = true;
    };
  }, [chooserUrl]);

  async function post(payload: unknown) {
    await fetch(chooserUrl, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: JSON.stringify(payload),
    });
  }

  async function pick() {
    if (IS_TAURI) {
      try {
        const { open } = await import("@tauri-apps/plugin-dialog");
        const picked = await open({
          multiple,
          directory: false,
        });
        const paths =
          picked == null ? [] : Array.isArray(picked) ? picked : [picked];
        await post(paths.length ? { paths } : { cancel: true });
      } catch {
        await post({ cancel: true });
      }
      return;
    }
    const input = fileInput.current ?? document.createElement("input");
    input.type = "file";
    input.multiple = multiple;
    input.style.display = "none";
    if (!fileInput.current) {
      document.body.append(input);
      fileInput.current = input;
    }
    input.onchange = async () => {
      const list = [...(input.files ?? [])];
      input.value = "";
      if (list.length === 0) {
        await post({ cancel: true });
        return;
      }
      const files = await Promise.all(
        list.map(async (file) => ({
          name: file.name,
          data: await readFileAsBase64(file),
        })),
      );
      await post({ files });
    };
    input.click();
  }

  useEffect(() => {
    if (waiting && IS_TAURI && !prompted.current) {
      prompted.current = true;
      void pick();
    }
    if (!waiting) prompted.current = false;
    // pick is recreated each render; only react to waiting.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiting, multiple]);

  useEffect(() => {
    return () => {
      fileInput.current?.remove();
      fileInput.current = null;
    };
  }, []);

  return { waiting, pick, cancel: () => post({ cancel: true }) };
}

function readFileAsBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error("Could not read file"));
    reader.readAsDataURL(file);
  });
}

function useLiveInput(inputUrl: string) {
  const pending = useRef<LiveInput[]>([]);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, []);

  const flush = () => {
    timer.current = null;
    const batch = pending.current;
    if (!batch.length) return;
    pending.current = [];
    fetch(inputUrl, {
      method: "POST",
      // text/plain keeps this a simple request: no CORS preflight per batch.
      headers: { "Content-Type": "text/plain" },
      body: JSON.stringify(batch),
      keepalive: true,
    }).catch(() => undefined);
  };

  return (event: LiveInput, now = false) => {
    const last = pending.current[pending.current.length - 1];
    if (event.t === "move" && last?.t === "move") pending.current[pending.current.length - 1] = event;
    else pending.current.push(event);
    if (now) {
      if (timer.current !== null) window.clearTimeout(timer.current);
      flush();
    } else if (timer.current === null) {
      timer.current = window.setTimeout(flush, 16);
    }
  };
}

function livePercent(audit: Audit, finished: number, current: boolean) {
  const total = audit.criteria?.length ?? 0;
  if (total > 0) {
    return Math.min(100, ((finished + (current ? 0.4 : 0)) / total) * 100);
  }
  if (audit.status === "queued") return 6;
  if (audit.pages.length && audit.maxPages) {
    return Math.min(92, (audit.pages.length / audit.maxPages) * 100);
  }
  return 22;
}

function liveResult(result: CriterionResult, waiting: boolean) {
  if (result === "running") return waiting ? "wait" : "now";
  if (result === "pending") return "";
  return result;
}

function stillOnLogin(url: string, current?: AcceptanceCriterion) {
  if (!current || !/\/login\b/i.test(url)) return false;
  const step = current.step.toLowerCase();
  if (/^fill (email|password|username|user|id number)\b/.test(step)) return false;
  if (/^click (sign in|signin|log in|login)\b/.test(step)) return false;
  if (/^(goto|wait|pause|see)\b/.test(step)) return false;
  return true;
}

function toggleSeverity(
  next: Severity,
  current: Severity | null,
  set: (value: Severity | null) => void,
) {
  set(current === next ? null : next);
}

function summaryBits(summary?: string) {
  const parts = (summary ?? "").split(/\n\n/).map((part) => part.trim()).filter(Boolean);
  return { urgent: parts[2] ?? null, next: parts[3] ?? null };
}

function Count({
  n,
  label,
  ink,
  active,
  onClick,
}: {
  n: number;
  label: string;
  ink: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "tabular-nums",
        n === 0 ? "text-muted-foreground/50" : ink,
        active && "underline underline-offset-2",
      )}
    >
      {n} {label}
    </button>
  );
}

function TabButton({
  current,
  id,
  onSelect,
  children,
}: {
  current: Tab;
  id: Tab;
  onSelect: (tab: Tab) => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={current === id}
      aria-pressed={current === id}
      onClick={() => onSelect(id)}
    >
      {children}
    </button>
  );
}

function CriteriaView({ audit }: { audit: Audit }) {
  const criteria = audit.criteria ?? [];
  const shots = criteria.flatMap((item, index) =>
    item.screenshot
      ? [
          {
            id: item.id,
            src: backend().screenshotSrc(audit.id, item.screenshot),
            label: `${index + 1}. ${item.step}`,
            at: item.screenshotAt,
          },
        ]
      : [],
  );
  const [focus, setFocus] = useState<string | null>(
    criteria.find((item) => item.result === "fail")?.id ?? criteria[0]?.id ?? null,
  );
  const [shot, setShot] = useState<number | null>(null);
  if (criteria.length === 0) {
    return (
      <p className="px-3 py-3 text-[13px] text-muted-foreground">
        No acceptance steps were recorded.
      </p>
    );
  }

  return (
    <div className="grid min-h-0 lg:grid-cols-[minmax(16rem,22rem)_1fr]">
      <StepTimeline
        audit={audit}
        focus={focus}
        onFocus={setFocus}
        onOpenShot={(id) => {
          const index = shots.findIndex((item) => item.id === id);
          if (index >= 0) setShot(index);
        }}
      />
      <CriteriaTable audit={audit} focus={focus} onFocus={setFocus} />
      {shot !== null ? (
        <ShotLightbox
          items={shots}
          index={shot}
          onIndex={setShot}
          onClose={() => setShot(null)}
        />
      ) : null}
    </div>
  );
}

function StepTimeline({
  audit,
  focus,
  onFocus,
  onOpenShot,
}: {
  audit: Audit;
  focus: string | null;
  onFocus: (id: string) => void;
  onOpenShot: (id: string) => void;
}) {
  const criteria = audit.criteria ?? [];
  return (
    <ol className="border-b border-[var(--rule)] px-3 py-2 lg:border-r lg:border-b-0">
      {criteria.map((item, index) => {
        const active = item.id === focus;
        return (
          <li key={item.id} className="flex gap-2">
            <div className="flex w-5 shrink-0 flex-col items-center">
              <span
                className={cn(
                  "mt-1.5 size-2 rounded-full",
                  item.result === "fail"
                    ? "bg-red-600"
                    : item.result === "pass"
                      ? "bg-emerald-600"
                      : "bg-muted-foreground/40",
                )}
              />
              {index < criteria.length - 1 ? (
                <span className="w-px flex-1 bg-[var(--rule)]" />
              ) : null}
            </div>
            <div
              className={cn(
                "mb-2 min-w-0 flex-1 rounded-[3px] border px-1.5 py-1.5",
                active
                  ? "border-[var(--seal)] bg-muted/60"
                  : "border-transparent hover:bg-muted/40",
              )}
            >
              <button
                type="button"
                onClick={() => onFocus(item.id)}
                className="w-full text-left"
              >
                <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <span className="tabular-nums">{index + 1}</span>
                  <span className={cn("font-medium capitalize", RESULT_INK[item.result])}>
                    {item.result}
                  </span>
                </p>
                <p className="truncate font-mono text-[12px]">{item.step}</p>
              </button>
              {item.screenshot ? (
                <button
                  type="button"
                  onClick={() => onOpenShot(item.id)}
                  className="mt-1.5 block w-full"
                >
                  <span className="relative block">
                    <AuditScreenshotFrame
                      auditId={audit.id}
                      filename={item.screenshot}
                    />
                    {item.screenshotAt ? (
                      <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 to-transparent px-1.5 pb-1 pt-3 text-center text-[11px] text-white">
                        {formatShotTime(item.screenshotAt)}
                      </span>
                    ) : null}
                  </span>
                </button>
              ) : (
                <p className="mt-1 text-[11px] text-muted-foreground">No shot</p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function CriteriaTable({
  audit,
  focus,
  onFocus,
}: {
  audit: Audit;
  focus: string | null;
  onFocus: (id: string) => void;
}) {
  const criteria = audit.criteria ?? [];
  return (
    <table className="probe-table">
      <thead>
        <tr>
          <th className="w-10">#</th>
          <th className="w-20">Result</th>
          <th>Step</th>
          <th>Expected</th>
          <th>Page</th>
        </tr>
      </thead>
      <tbody>
        {criteria.map((item, index) => (
          <tr
            key={item.id}
            onClick={() => onFocus(item.id)}
            className={cn(
              "cursor-default",
              item.id === focus && "bg-muted/60",
            )}
          >
            <td className="tabular-nums text-muted-foreground">{index + 1}</td>
            <td>
              <span className={cn("text-[12px] font-medium capitalize", RESULT_INK[item.result])}>
                {item.result}
              </span>
            </td>
            <td className="font-mono text-[12px]">{item.step}</td>
            <td>
              <span className="text-[13px]">{item.expected}</span>
              {item.detail ? (
                <span className="mt-0.5 block text-[12px] text-muted-foreground">
                  {item.detail}
                </span>
              ) : null}
            </td>
            <td className="max-w-xs truncate font-mono text-[12px] text-muted-foreground">
              {item.pageUrl || "—"}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function FindingsTable({ findings }: { findings: Finding[] }) {
  if (findings.length === 0) {
    return (
      <p className="px-3 py-3 text-[13px] text-muted-foreground">
        No defects recorded.
      </p>
    );
  }

  return (
    <table className="probe-table">
      <thead>
        <tr>
          <th className="w-24">Severity</th>
          <th>Title</th>
          <th className="w-32">Category</th>
          <th>Page</th>
        </tr>
      </thead>
      <tbody>
        {findings.map((finding) => (
          <FindingRow key={finding.id} finding={finding} />
        ))}
      </tbody>
    </table>
  );
}

function FindingRow({ finding }: { finding: Finding }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <tr
        className="cursor-default"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
      >
        <td>
          <span className={cn("text-[12px] font-medium", SEVERITY_INK[finding.severity])}>
            {finding.severity}
          </span>
        </td>
        <td className="font-medium">{finding.title}</td>
        <td className="text-muted-foreground">{finding.category}</td>
        <td className="max-w-xs truncate font-mono text-[12px] text-muted-foreground">
          {finding.pageUrl}
        </td>
      </tr>
      {open ? (
        <tr>
          <td colSpan={4} className="bg-foreground/[0.02]">
            <div className="grid gap-3 py-1 sm:grid-cols-2">
              <div>
                <p className="text-[13px] leading-5">{finding.description}</p>
                {finding.selector ? (
                  <p className="mt-1 font-mono text-[12px] text-muted-foreground">
                    {finding.selector}
                  </p>
                ) : null}
                {finding.evidence ? (
                  <pre className="mt-2 overflow-x-auto bg-muted px-2 py-1.5 font-mono text-[12px] leading-4">
                    {finding.evidence}
                  </pre>
                ) : null}
              </div>
              <div className="grid gap-2">
                <div>
                  <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                    Reproduce
                  </p>
                  <ol className="mt-1 list-decimal space-y-0.5 pl-4 text-[13px] leading-5">
                    {finding.reproduction.map((step) => (
                      <li key={step}>{step}</li>
                    ))}
                  </ol>
                </div>
                <div>
                  <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                    Fix
                  </p>
                  <p className="mt-1 text-[13px] leading-5">{finding.suggestedFix}</p>
                </div>
              </div>
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}

function PagesTable({ audit }: { audit: Audit }) {
  return (
    <table className="probe-table">
      <thead>
        <tr>
          <th className="w-28">Preview</th>
          <th>Page</th>
          <th className="w-20">HTTP</th>
          <th className="w-20">Load</th>
          <th className="w-24">Console</th>
        </tr>
      </thead>
      <tbody>
        {audit.pages.map((page) => (
          <tr key={page.url}>
            <td>
              {page.screenshotDesktop ? (
                <AuditScreenshot
                  auditId={audit.id}
                  filename={page.screenshotDesktop}
                  className="h-12 w-20 rounded-[2px] border border-[var(--rule)] object-cover object-top"
                />
              ) : (
                <span className="text-muted-foreground">—</span>
              )}
            </td>
            <td>
              <div className="font-medium">{page.title || "Untitled"}</div>
              <div className="max-w-md truncate font-mono text-[12px] text-muted-foreground">
                {page.url}
              </div>
            </td>
            <td>{page.status ?? "—"}</td>
            <td>{page.loadMs}ms</td>
            <td>{page.consoleErrors.length}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function TestsTable({ tests }: { tests: Audit["tests"] }) {
  if (tests.length === 0) {
    return (
      <p className="px-3 py-3 text-[13px] text-muted-foreground">No tests generated.</p>
    );
  }

  return (
    <table className="probe-table">
      <thead>
        <tr>
          <th className="w-32">Area</th>
          <th>Title</th>
          <th>Expected</th>
        </tr>
      </thead>
      <tbody>
        {tests.map((test) => (
          <TestRow key={test.id} test={test} />
        ))}
      </tbody>
    </table>
  );
}

function ShotLightbox({
  items,
  index,
  onIndex,
  onClose,
}: {
  items: { src: string; label: string; at?: string }[];
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
}) {
  const current = items[index];
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowLeft" && index > 0) onIndex(index - 1);
      if (event.key === "ArrowRight" && index < items.length - 1) onIndex(index + 1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, items.length, onClose, onIndex]);

  useEffect(() => {
    const active = strip.current?.querySelector("[data-active='true']");
    active?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [index]);

  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  if (!current) return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[200] bg-black/92"
      role="dialog"
      aria-modal="true"
      aria-label={current.label}
      onClick={onClose}
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 bg-gradient-to-b from-black/70 to-transparent px-4 pb-8 pt-4 text-center">
        {current.at ? (
          <p className="text-[15px] font-medium text-white">
            {formatShotTime(current.at)}
          </p>
        ) : null}
        <p className="mt-0.5 truncate text-[12px] text-white/70">{current.label}</p>
      </div>
      <button
        type="button"
        aria-label="Close"
        className="absolute top-3 right-3 z-20 flex size-8 items-center justify-center rounded-full p-0 text-white/85 hover:bg-white/10"
        onClick={(event) => {
          event.stopPropagation();
          onClose();
        }}
      >
        <X className="size-4" strokeWidth={2} />
      </button>
      {index > 0 ? (
        <button
          type="button"
          aria-label="Previous"
          className="absolute top-1/2 left-3 z-20 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 p-0 text-white hover:bg-white/20"
          onClick={(event) => {
            event.stopPropagation();
            onIndex(index - 1);
          }}
        >
          <ChevronLeft className="size-5" strokeWidth={2} />
        </button>
      ) : null}
      {index < items.length - 1 ? (
        <button
          type="button"
          aria-label="Next"
          className="absolute top-1/2 right-3 z-20 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 p-0 text-white hover:bg-white/20"
          onClick={(event) => {
            event.stopPropagation();
            onIndex(index + 1);
          }}
        >
          <ChevronRight className="size-5" strokeWidth={2} />
        </button>
      ) : null}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={current.src}
        alt=""
        className="absolute inset-0 m-auto max-h-[calc(100%-7.5rem)] max-w-[min(100%-5rem,1100px)] object-contain"
        onClick={(event) => event.stopPropagation()}
      />
      {items.length > 1 ? (
        <div
          ref={strip}
          className="absolute inset-x-0 bottom-0 z-10 flex justify-center gap-1.5 overflow-x-auto bg-gradient-to-t from-black/80 to-transparent px-4 pb-3 pt-8"
          onClick={(event) => event.stopPropagation()}
        >
          {items.map((item, itemIndex) => (
            <button
              key={item.src + itemIndex}
              type="button"
              data-active={itemIndex === index}
              aria-label={item.label}
              onClick={() => onIndex(itemIndex)}
              className={cn(
                "h-12 w-16 shrink-0 overflow-hidden rounded-[2px] border",
                itemIndex === index
                  ? "border-white"
                  : "border-transparent opacity-70 hover:opacity-100",
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={item.src}
                alt=""
                loading="lazy"
                decoding="async"
                className="size-full object-cover object-top"
              />
            </button>
          ))}
        </div>
      ) : null}
    </div>,
    document.body,
  );
}

function TestRow({ test }: { test: Audit["tests"][number] }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <tr className="cursor-default" onClick={() => setOpen((value) => !value)}>
        <td className="text-muted-foreground">{test.area}</td>
        <td className="font-medium">{test.title}</td>
        <td className="text-muted-foreground">{test.expected}</td>
      </tr>
      {open ? (
        <tr>
          <td colSpan={3} className="bg-foreground/[0.02]">
            <ol className="list-decimal space-y-0.5 py-1 pl-4 text-[13px] leading-5">
              {test.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </td>
        </tr>
      ) : null}
    </>
  );
}
