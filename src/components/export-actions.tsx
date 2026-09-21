"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { backend } from "@/lib/backend";
import {
  EXPORT_FORMATS,
  EXPORT_META,
  type ExportFormat,
  type ExportScope,
} from "@/lib/export/formats";
import {
  currentPreparedBy,
  hasOperatorName,
  requireOperatorName,
} from "@/lib/operator";
import { ActionMenuItem, ActionMenuLabel, ActionMenuSeparator } from "./action-menu";

export function useExportReport(kind: "audit" | "plan", id: string) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      requireOperatorName();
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
  const router = useRouter();
  const [named, setNamed] = useState(
    () => typeof window !== "undefined" && hasOperatorName(),
  );

  useEffect(() => {
    function sync() {
      setNamed(hasOperatorName());
    }
    sync();
    window.addEventListener("probe-operator", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("probe-operator", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  if (!named) {
    return (
      <>
        {kind === "audit" ? <ActionMenuSeparator /> : null}
        <ActionMenuLabel>Export report</ActionMenuLabel>
        <ActionMenuItem
          disabled={disabled}
          onSelect={() => router.push("/settings")}
        >
          Add your name in Settings
        </ActionMenuItem>
      </>
    );
  }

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
      <ActionMenuSeparator />
      <ActionMenuLabel>Export report</ActionMenuLabel>
      {EXPORT_FORMATS.map((format) => (
        <ActionMenuItem
          key={`full-${format}`}
          disabled={disabled}
          onSelect={() => onExport(format, "full")}
        >
          Export {EXPORT_META[format].label}
        </ActionMenuItem>
      ))}
      <ActionMenuItem disabled={disabled} onSelect={() => onPdf("full")}>
        Export PDF
      </ActionMenuItem>
      <ActionMenuSeparator />
      <ActionMenuLabel>Acceptance steps only</ActionMenuLabel>
      {EXPORT_FORMATS.map((format) => (
        <ActionMenuItem
          key={`acceptance-${format}`}
          disabled={disabled}
          onSelect={() => onExport(format, "acceptance")}
        >
          Steps as {EXPORT_META[format].label}
        </ActionMenuItem>
      ))}
      <ActionMenuItem disabled={disabled} onSelect={() => onPdf("acceptance")}>
        Steps as PDF
      </ActionMenuItem>
    </>
  );
}

/**
 * Prints `html` from a hidden iframe. The file name lives on the report
 * banner (right). The document title is cleared so Chromium's print header
 * does not repeat it in the center.
 */
function printHtml(html: string, _name: string) {
  return new Promise<void>((resolve, reject) => {
    const previousTitle = document.title;
    document.title = "\u200B";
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
      document.title = previousTitle;
    };
    win.addEventListener("afterprint", cleanup);
    doc.open();
    doc.write(html);
    doc.close();
    doc.title = "\u200B";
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
