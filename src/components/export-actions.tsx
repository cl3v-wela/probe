"use client";

import { useState } from "react";
import { backend } from "@/lib/backend";
import {
  EXPORT_FORMATS,
  EXPORT_META,
  type ExportFormat,
  type ExportScope,
} from "@/lib/export/formats";
import { currentPreparedBy } from "@/lib/operator";
import { ActionMenuItem, ActionMenuLabel, ActionMenuSeparator } from "./action-menu";

export function useExportReport(kind: "audit" | "plan", id: string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  }

  return {
    busy,
    error,
    exportAs: (format: ExportFormat, scope: ExportScope = "full") =>
      run(() => backend().exportReport(kind, id, format, scope)),
    printPdf: (scope: ExportScope = "full") =>
      run(async () => {
        const { html, name } =
          kind === "audit" ? await auditHtml(id, scope) : await planHtml(id);
        await printHtml(html, name);
      }),
  };
}

export function ExportMenuItems({
  kind = "plan",
  disabled,
  onExport,
  onPdf,
}: {
  kind?: "audit" | "plan";
  disabled?: boolean;
  onExport: (format: ExportFormat, scope?: ExportScope) => void;
  onPdf: (scope?: ExportScope) => void;
}) {
  if (kind !== "audit") {
    return (
      <>
        {EXPORT_FORMATS.map((format) => (
          <ActionMenuItem
            key={format}
            disabled={disabled}
            onSelect={() => onExport(format)}
          >
            Export {EXPORT_META[format].label}
          </ActionMenuItem>
        ))}
        <ActionMenuItem disabled={disabled} onSelect={() => onPdf()}>
          Export PDF
        </ActionMenuItem>
      </>
    );
  }

  return (
    <>
      <ActionMenuLabel>Acceptance</ActionMenuLabel>
      {EXPORT_FORMATS.map((format) => (
        <ActionMenuItem
          key={`acceptance-${format}`}
          disabled={disabled}
          onSelect={() => onExport(format, "acceptance")}
        >
          {EXPORT_META[format].label}
        </ActionMenuItem>
      ))}
      <ActionMenuItem disabled={disabled} onSelect={() => onPdf("acceptance")}>
        PDF
      </ActionMenuItem>
      <ActionMenuSeparator />
      <ActionMenuLabel>Full report</ActionMenuLabel>
      {EXPORT_FORMATS.map((format) => (
        <ActionMenuItem
          key={`full-${format}`}
          disabled={disabled}
          onSelect={() => onExport(format, "full")}
        >
          {EXPORT_META[format].label}
        </ActionMenuItem>
      ))}
      <ActionMenuItem disabled={disabled} onSelect={() => onPdf("full")}>
        PDF
      </ActionMenuItem>
    </>
  );
}

/**
 * Prints `html` from a hidden iframe. Chromium names the saved PDF after the
 * top-level document title, not the frame's, so the app title is swapped for
 * `name` while the dialog is open and restored afterwards.
 */
function printHtml(html: string, name: string) {
  return new Promise<void>((resolve, reject) => {
    const previousTitle = document.title;
    document.title = name;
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
      document.title = previousTitle;
      reject(new Error("Could not open the print preview."));
      return;
    }
    const cleanup = () => {
      win.removeEventListener("afterprint", cleanup);
      frame.remove();
      if (document.title === name) document.title = previousTitle;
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

async function auditHtml(id: string, scope: ExportScope) {
  const audit = await backend().getAudit(id);
  if (!audit) throw new Error("Inspection not found");
  const { auditFileStem, auditToHtml, collectAuditImages } = await import(
    "@/lib/audit/report"
  );
  const images = await collectAuditImages(audit, (filename) =>
    backend().readScreenshot(audit.id, filename),
  );
  return {
    html: auditToHtml(audit, images, scope, currentPreparedBy()),
    name: auditFileStem(audit, scope),
  };
}

async function planHtml(id: string) {
  const plan = await backend().getPlan(id);
  if (!plan) throw new Error("Playbook not found");
  const { planFileStem, planToHtml } = await import("@/lib/plans/report");
  return {
    html: planToHtml(plan, currentPreparedBy()),
    name: planFileStem(plan),
  };
}
