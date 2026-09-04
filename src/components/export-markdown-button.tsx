"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { backend } from "@/lib/backend";
import { EXPORT_FORMATS, EXPORT_META, type ExportFormat } from "@/lib/export/formats";

export function ExportMarkdownButton({
  kind,
  id,
  className = "",
  children,
}: {
  kind: "audit" | "plan";
  id: string;
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const root = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function exportAs(format: ExportFormat) {
    setBusy(true);
    setError(null);
    setOpen(false);
    try {
      await backend().exportReport(kind, id, format);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  }

  async function printPdf() {
    setBusy(true);
    setError(null);
    setOpen(false);
    try {
      const html = kind === "audit" ? await auditHtml(id) : await planHtml(id);
      await printHtml(html);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <span ref={root} className={`relative inline-flex items-center gap-2 ${className}`}>
      <button
        type="button"
        className="probe-btn"
        aria-expanded={open}
        aria-haspopup="menu"
        disabled={busy}
        onClick={() => setOpen((value) => !value)}
      >
        {busy ? "Exporting…" : children}
      </button>
      {open ? (
        <div
          role="menu"
          className="absolute top-full right-0 z-20 mt-1 min-w-48 border border-[var(--rule)] bg-[var(--paper)] py-1 shadow-sm"
        >
          {EXPORT_FORMATS.map((format) => (
            <button
              key={format}
              type="button"
              role="menuitem"
              className="flex w-full flex-col items-start px-2.5 py-1.5 text-left hover:bg-muted"
              onClick={() => void exportAs(format)}
            >
              <span className="text-[13px] font-medium">{EXPORT_META[format].label}</span>
              <span className="text-[12px] text-muted-foreground">
                {EXPORT_META[format].hint}
              </span>
            </button>
          ))}
          <button
            type="button"
            role="menuitem"
            className="flex w-full flex-col items-start px-2.5 py-1.5 text-left hover:bg-muted"
            onClick={() => void printPdf()}
          >
            <span className="text-[13px] font-medium">PDF</span>
            <span className="text-[12px] text-muted-foreground">
              Print, then save as PDF
            </span>
          </button>
        </div>
      ) : null}
      {error ? (
        <span className="text-[12px] text-destructive" role="alert">
          {error}
        </span>
      ) : null}
    </span>
  );
}

function printHtml(html: string) {
  return new Promise<void>((resolve, reject) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.style.position = "fixed";
    frame.style.right = "0";
    frame.style.bottom = "0";
    frame.style.width = "0";
    frame.style.height = "0";
    frame.style.border = "0";
    document.body.append(frame);
    const win = frame.contentWindow;
    const doc = frame.contentDocument;
    if (!win || !doc) {
      frame.remove();
      reject(new Error("Could not open the print preview."));
      return;
    }
    const cleanup = () => {
      win.removeEventListener("afterprint", cleanup);
      frame.remove();
    };
    win.addEventListener("afterprint", cleanup);
    doc.open();
    doc.write(html);
    doc.close();
    requestAnimationFrame(() => {
      try {
        win.focus();
        win.print();
        resolve();
        window.setTimeout(cleanup, 60_000);
      } catch (error) {
        cleanup();
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  });
}

async function auditHtml(id: string) {
  const audit = await backend().getAudit(id);
  if (!audit) throw new Error("Inspection not found");
  const { auditToHtml } = await import("@/lib/audit/report");
  return auditToHtml(audit);
}

async function planHtml(id: string) {
  const plan = await backend().getPlan(id);
  if (!plan) throw new Error("Playbook not found");
  const { planToHtml } = await import("@/lib/plans/report");
  return planToHtml(plan);
}
