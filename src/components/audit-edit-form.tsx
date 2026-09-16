"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { readAiSettings } from "@/lib/ai/config";
import { displayTarget, isAppTarget } from "@/lib/audit/app-target";
import type { Audit } from "@/lib/audit/types";
import { backend } from "@/lib/backend";
import { parseInspectTarget } from "@/lib/urls";
import { useToast } from "@/components/shell/toast";
import { AutosizeTextarea } from "./autosize-textarea";
import { DraftProgress, ScriptSkeleton, useDraftPhases } from "./draft-progress";
import { StepLegend } from "./step-legend";

const SCRIPT_HINT = `goto /login
fill Email you@company.com
fill Password hunter2
click Sign in
pause
upload Attachment C:\\docs\\invoice.pdf
go to Enrollees`;

export function AuditEditForm({
  audit,
  onSaved,
}: {
  audit: Audit;
  onSaved: (next: Audit) => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState(audit.label);
  const [description, setDescription] = useState(audit.description ?? "");
  const [url, setUrl] = useState(displayTarget(audit.targetUrl));
  const desktop = isAppTarget(audit.targetUrl);
  const [goal, setGoal] = useState("");
  const [script, setScript] = useState(audit.script ?? "");
  // A separate window is a per-run choice, not carried over: runs recorded
  // before the live panel existed all have headed=true forced on them.
  const [headed, setHeaded] = useState(false);
  const [busy, setBusy] = useState<"save" | "run" | "draft" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const drafting = useDraftPhases();
  const [baseline, setBaseline] = useState(() =>
    formKey(audit.label, audit.description ?? "", displayTarget(audit.targetUrl), "", audit.script ?? "", false),
  );

  useEffect(() => {
    let cancelled = false;
    backend()
      .auditScript(audit.id)
      .then((raw) => {
        if (cancelled) return;
        setScript(raw);
        setBaseline(formKey(audit.label, audit.description ?? "", displayTarget(audit.targetUrl), "", raw, false));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [audit.id, audit.label, audit.description, audit.targetUrl]);

  const dirty = formKey(name, description, url, goal, script, headed) !== baseline;

  async function persist() {
    const next = await backend().updateAudit(audit.id, {
      label: name,
      description,
      targetUrl: parseInspectTarget(url),
      script,
      headed,
    });
    window.dispatchEvent(new Event("probe-records"));
    setBaseline(formKey(name, description, url, goal, script, headed));
    onSaved(next);
    return next;
  }

  async function save() {
    setBusy("save");
    setError(null);
    try {
      const next = await persist();
      toast(`Saved “${next.label}”.`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(null);
    }
  }

  async function inspect() {
    setBusy("run");
    setError(null);
    try {
      await persist();
      const next = await backend().startAudit({
        source: desktop || isAppTarget(url) ? "app" : "url",
        url: parseInspectTarget(url),
        label: name.trim() || undefined,
        description: description.trim() || undefined,
        maxPages: audit.maxPages,
        interact: audit.interact,
        script,
        headed,
      });
      router.push(`/audits?id=${next.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
      setBusy(null);
    }
  }

  async function draft() {
    setBusy("draft");
    setError(null);
    drafting.start();
    try {
      const ai = readAiSettings();
      const next = await backend().draftSteps(
        {
          url,
          goal,
          apiKey: ai.apiKey,
          baseUrl: ai.baseUrl,
          model: ai.model,
        },
        drafting.push,
      );
      setScript(next);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(null);
      drafting.clear();
    }
  }

  return (
    <div className="px-3 py-2">
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-40 flex-1">
          <span className="mb-1 block text-[12px] text-muted-foreground">Name</span>
          <AutosizeTextarea
            minRows={1}
            maxRows={6}
            value={name}
            onChange={(event) => setName(event.target.value)}
            disabled={busy !== null}
            className="probe-input h-auto min-h-7 py-1 leading-4"
          />
        </label>
        <label className="min-w-56 flex-[2]">
          <span className="mb-1 block text-[12px] text-muted-foreground">
            {desktop ? "App" : "URL"}
          </span>
          <input
            type={desktop ? "text" : "url"}
            inputMode={desktop ? "text" : "url"}
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            className="probe-input"
            disabled={busy !== null}
          />
        </label>
      </div>
      <label className="mt-2 block">
        <span className="mb-1 block text-[12px] text-muted-foreground">Note</span>
        <input
          maxLength={200}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="What this test covers — shown in the sidebar"
          disabled={busy !== null}
          className="probe-input"
        />
      </label>
      {desktop ? null : (
      <label className="mt-2 flex items-center gap-2 text-[12px] text-muted-foreground">
        <input
          type="checkbox"
          checked={headed}
          onChange={(event) => setHeaded(event.target.checked)}
          disabled={busy !== null}
          className="size-3.5 accent-[var(--seal)]"
        />
        Also open a separate Chromium window (the run shows live in Probe either way)
      </label>
      )}
      <div className="mt-2 flex gap-2">
        <textarea
          rows={2}
          value={goal}
          onChange={(event) => setGoal(event.target.value)}
          placeholder="Sign in, wait for OTP, then open the page under test."
          disabled={busy !== null}
          className="min-h-12 w-full rounded-[3px] border border-input bg-[var(--field)] px-2 py-1.5 text-[12px] text-foreground outline-none focus-visible:border-[var(--seal)] focus-visible:ring-1 focus-visible:ring-[var(--seal)]/25"
        />
        <button
          type="button"
          className="probe-btn self-start"
          disabled={busy !== null}
          onClick={() => void draft()}
        >
          {busy === "draft" ? "Drafting…" : "Draft steps"}
        </button>
      </div>
      {busy === "draft" ? (
        <DraftProgress phases={drafting.phases} className="mt-2" />
      ) : null}
      <label className="mt-2 block text-[12px] text-muted-foreground">
        Steps — one per line.
      </label>
      {busy === "draft" ? (
        <ScriptSkeleton className="mt-1 min-h-36" />
      ) : (
        <AutosizeTextarea
          minRows={6}
          value={script}
          onChange={(event) => setScript(event.target.value)}
          placeholder={SCRIPT_HINT}
          disabled={busy !== null}
          className="mt-1 w-full rounded-[3px] border border-input bg-[var(--field)] px-2 py-1.5 font-mono text-[12px] leading-5 text-foreground outline-none focus-visible:border-[var(--seal)] focus-visible:ring-1 focus-visible:ring-[var(--seal)]/25"
        />
      )}
      <StepLegend className="mt-2" />
      {error ? (
        <p className="mt-2 text-[12px] text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <div className="mt-2 flex justify-end gap-1.5">
        {dirty || busy === "save" ? (
          <button
            type="button"
            className="probe-btn"
            disabled={busy !== null}
            onClick={() => void save()}
          >
            {busy === "save" ? "Saving…" : "Save"}
          </button>
        ) : null}
        <button
          type="button"
          className="probe-btn-primary"
          disabled={busy !== null}
          onClick={() => void inspect()}
        >
          {busy === "run" ? "Starting…" : "Inspect"}
        </button>
      </div>
    </div>
  );
}

function formKey(
  name: string,
  description: string,
  url: string,
  goal: string,
  script: string,
  headed: boolean,
) {
  return JSON.stringify({
    name: name.trim(),
    description: description.trim(),
    url,
    goal,
    script,
    headed,
  });
}
