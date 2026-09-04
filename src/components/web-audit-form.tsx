"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { readAiSettings } from "@/lib/ai/config";
import { loadAuditForm, writeAuditForm } from "@/lib/audit-draft";
import { useToast } from "@/components/shell/toast";
import { backend } from "@/lib/backend";

const SCRIPT_HINT = `goto /login
fill Email you@company.com
fill Password hunter2
click Sign in
pause
go to Enrollees`;

export function WebAuditForm() {
  return (
    <Suspense fallback={<div className="probe-chrome shrink-0 border-b border-[var(--rule)] px-3 py-1.5 text-[13px] text-muted-foreground">Loading…</div>}>
      <FormWithUrlError />
    </Suspense>
  );
}

function FormWithUrlError() {
  // The web API still answers plain form posts with a redirect carrying
  // `?error=`, so the page works without client JS.
  const params = useSearchParams();
  return <Form initialError={params.get("error") ?? undefined} />;
}

function Form({ initialError }: { initialError?: string }) {
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [goal, setGoal] = useState("");
  const [script, setScript] = useState("");
  const [headed, setHeaded] = useState(true);
  const [error, setError] = useState<string | undefined>(initialError);
  const [busy, setBusy] = useState<"url" | "demo" | "draft" | "save" | null>(null);
  const [sourceId, setSourceId] = useState<string | undefined>();
  const [baseline, setBaseline] = useState(() =>
    formKey("", "", "", "", true),
  );

  useEffect(() => {
    const draft = loadAuditForm();
    if (!draft) return;
    const nextName = draft.name ?? "";
    const nextGoal = draft.goal ?? "";
    setUrl(draft.url);
    setName(nextName);
    setGoal(nextGoal);
    setScript(draft.script);
    setHeaded(draft.headed);
    setSourceId(draft.id);
    setBaseline(formKey(nextName, draft.url, nextGoal, draft.script, draft.headed));
  }, []);

  const dirty =
    formKey(name, url, goal, script, headed) !== baseline;

  function snapshot() {
    return {
      id: sourceId,
      url,
      name: name.trim() || undefined,
      goal,
      script,
      headed,
    };
  }

  async function save() {
    setBusy("save");
    setError(undefined);
    try {
      const draft = snapshot();
      writeAuditForm(draft);
      if (sourceId && draft.name) {
        await backend().renameAudit(sourceId, draft.name);
        window.dispatchEvent(new Event("probe-records"));
      }
      setBaseline(formKey(name, url, goal, script, headed));
      toast(draft.name ? `Saved “${draft.name}”.` : "Saved.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(null);
    }
  }

  async function draft() {
    setBusy("draft");
    setError(undefined);
    try {
      const ai = readAiSettings();
      const next = await backend().draftSteps({
        url,
        goal,
        apiKey: ai.apiKey,
        baseUrl: ai.baseUrl,
        model: ai.model,
      });
      setScript(next);
      if (/\bpause\b/i.test(next)) setHeaded(true);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(null);
    }
  }

  async function start(source: "url" | "demo", event: FormEvent) {
    event.preventDefault();
    setBusy(source);
    setError(undefined);
    try {
      const audit = await backend().startAudit({
        source,
        url: source === "url" ? url : undefined,
        label: name.trim() || undefined,
        maxPages: 4,
        interact: true,
        script: source === "url" ? script : undefined,
        headed: source === "url" ? headed || Boolean(script.trim()) : false,
      });
      router.push(`/audits?id=${audit.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
      setBusy(null);
    }
  }

  return (
    <div className="probe-chrome shrink-0 border-b border-[var(--rule)] bg-[var(--paper)] px-3 py-1.5">
      <div className="flex items-center gap-2">
        <form
          id="inspect-form"
          action="/api/audits"
          method="post"
          onSubmit={(event) => start("url", event)}
          className="flex min-w-0 flex-1 items-center gap-2"
        >
          <input type="hidden" name="source" value="url" />
          <input type="hidden" name="maxPages" value="4" />
          <input type="hidden" name="interact" value="1" />
          <label htmlFor="audit-name" className="shrink-0 text-[12px] text-muted-foreground">
            Name
          </label>
          <input
            id="audit-name"
            name="label"
            placeholder="DCMU Churn"
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="probe-input w-40"
          />
          <label htmlFor="target-url" className="shrink-0 text-[12px] text-muted-foreground">
            URL
          </label>
          <input
            id="target-url"
            name="url"
            type="url"
            inputMode="url"
            placeholder="http://localhost:4000"
            required
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            className="probe-input flex-1"
          />
          <button type="submit" className="probe-btn-primary" disabled={busy !== null}>
            {busy === "url" ? "Starting…" : "Inspect"}
          </button>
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
        </form>
        <form
          action="/api/audits"
          method="post"
          onSubmit={(event) => start("demo", event)}
        >
          <input type="hidden" name="source" value="demo" />
          <input type="hidden" name="maxPages" value="4" />
          <input type="hidden" name="interact" value="1" />
          <button type="submit" className="probe-btn" disabled={busy !== null}>
            {busy === "demo" ? "Starting…" : "Demo"}
          </button>
        </form>
      </div>
      <label className="mt-1.5 flex items-center gap-2 text-[12px] text-muted-foreground">
        <input
          type="checkbox"
          name="headed"
          value="1"
          form="inspect-form"
          checked={headed}
          onChange={(event) => setHeaded(event.target.checked)}
          className="size-3.5 accent-[var(--seal)]"
        />
        Show the browser while Probe runs
      </label>
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <label htmlFor="audit-goal" className="text-[12px] text-muted-foreground">
          What should Probe do?
        </label>
        <Link
          href="/settings"
          className="text-[12px] text-muted-foreground underline-offset-2 hover:underline"
        >
          API key
        </Link>
      </div>
      <div className="mt-1 flex gap-2">
        <textarea
          id="audit-goal"
          rows={2}
          value={goal}
          onChange={(event) => setGoal(event.target.value)}
          placeholder="Sign in as you@company.com, wait for the OTP, then open Enrollees."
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
      <label htmlFor="audit-script" className="mt-1.5 block text-[12px] text-muted-foreground">
        Steps — one per line: goto, go to, click, fill, wait, pause. Probe
        inspects only the page you finish on.
      </label>
      <textarea
        id="audit-script"
        name="script"
        form="inspect-form"
        rows={6}
        value={script}
        onChange={(event) => setScript(event.target.value)}
        placeholder={SCRIPT_HINT}
        className="mt-1 min-h-28 w-full rounded-[3px] border border-input bg-[var(--field)] px-2 py-1.5 font-mono text-[12px] text-foreground outline-none focus-visible:border-[var(--seal)] focus-visible:ring-1 focus-visible:ring-[var(--seal)]/25"
      />
      {error ? (
        <p className="mt-1.5 text-[12px] text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function formKey(
  name: string,
  url: string,
  goal: string,
  script: string,
  headed: boolean,
) {
  return JSON.stringify({
    name: name.trim(),
    url,
    goal,
    script,
    headed,
  });
}
