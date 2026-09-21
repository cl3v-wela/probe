"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { readAiSettings } from "@/lib/ai/config";
import { clearAuditForm, loadAuditForm, writeAuditForm } from "@/lib/audit-draft";
import { backend } from "@/lib/backend";
import { useDraftPhases } from "./draft-progress";
import {
  InspectionFormError,
  InspectionScriptSection,
} from "./inspection-script-section";
import { BrowseRecipesDialog, useRecipeLibrary } from "./recipe-library";
import {
  ProbeCheckboxOption,
  ProbeField,
  ProbeFieldGrid,
  ProbeFormPanel,
  ProbeFormSection,
} from "./probe-form";
import { Skeleton } from "./ui/skeleton";

const SCRIPT_HINT = `goto /login
fill Email you@company.com
fill Password hunter2
click Sign in
pause
upload Attachment C:\\docs\\invoice.pdf
go to Enrollees`;

export function WebAuditForm() {
  return (
    <Suspense
      fallback={
        <div aria-busy="true" className="probe-form-panel flex flex-col gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Skeleton className="h-[4.5rem] w-full" />
            <Skeleton className="h-[4.5rem] w-full" />
          </div>
          <Skeleton className="h-[4.5rem] w-full" />
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      }
    >
      <FormWithUrlError />
    </Suspense>
  );
}

function FormWithUrlError() {
  const params = useSearchParams();
  return <Form initialError={params.get("error") ?? undefined} />;
}

function Form({ initialError }: { initialError?: string }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [url, setUrl] = useState("");
  const [goal, setGoal] = useState("");
  const [script, setScript] = useState("");
  const [headed, setHeaded] = useState(false);
  const [error, setError] = useState<string | undefined>(initialError);
  const [busy, setBusy] = useState<"url" | "draft" | null>(null);
  const [ready, setReady] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const drafting = useDraftPhases();
  const library = useRecipeLibrary();

  useEffect(() => {
    const draft = loadAuditForm();
    if (draft) {
      setUrl(draft.url);
      setName(draft.name ?? "");
      setDescription(draft.description ?? "");
      setGoal(draft.goal ?? "");
      setScript(draft.script);
      setHeaded(draft.headed);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready || busy === "url") return;
    writeAuditForm({
      url,
      name: name.trim() || undefined,
      description: description.trim() || undefined,
      goal,
      script,
      headed,
    });
  }, [ready, busy, name, description, url, goal, script, headed]);

  async function draft() {
    setBusy("draft");
    setError(undefined);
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

  async function start(event: FormEvent) {
    event.preventDefault();
    setBusy("url");
    setError(undefined);
    try {
      const audit = await backend().startAudit({
        source: "url",
        url,
        label: name.trim() || undefined,
        description: description.trim() || undefined,
        maxPages: 4,
        interact: true,
        script,
        headed,
      });
      clearAuditForm();
      setName("");
      setDescription("");
      setUrl("");
      setGoal("");
      setScript("");
      setHeaded(true);
      router.push(`/audits?id=${audit.id}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
      setBusy(null);
    }
  }

  const disabled = busy !== null;

  return (
    <ProbeFormPanel>
      <form id="inspect-form" action="/api/audits" method="post" onSubmit={start}>
        <input type="hidden" name="source" value="url" />
        <input type="hidden" name="maxPages" value="4" />
        <input type="hidden" name="interact" value="1" />

        <ProbeFormSection
          title="Target"
          hint="Where Probe should go. The name and note appear in the sidebar."
          actions={
            <button type="submit" className="probe-btn-primary px-4" disabled={disabled}>
              {busy === "url" ? "Starting…" : "Inspect"}
            </button>
          }
        >
          <ProbeFieldGrid>
            <ProbeField label="Name" htmlFor="audit-name">
              <input
                id="audit-name"
                name="label"
                placeholder="DCMU Churn"
                value={name}
                onChange={(event) => setName(event.target.value)}
                className="probe-input"
              />
            </ProbeField>
            <ProbeField label="URL" htmlFor="target-url">
              <input
                id="target-url"
                name="url"
                type="url"
                inputMode="url"
                placeholder="http://localhost:4000"
                required
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                className="probe-input"
              />
            </ProbeField>
          </ProbeFieldGrid>
          <ProbeField
            label="Note"
            htmlFor="audit-description"
            hint="Optional — a short description of what this test covers."
          >
            <input
              id="audit-description"
              name="description"
              maxLength={200}
              placeholder="Sign-in flow and enrollee table"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className="probe-input"
            />
          </ProbeField>
          <ProbeCheckboxOption
            label={
              <>
                Also open a separate Chromium window. The run still streams live
                inside Probe either way.
              </>
            }
          >
            <input
              type="checkbox"
              name="headed"
              value="1"
              checked={headed}
              onChange={(event) => setHeaded(event.target.checked)}
              className="mt-0.5 size-3.5 shrink-0 accent-[var(--seal)]"
            />
          </ProbeCheckboxOption>
        </ProbeFormSection>

        <InspectionScriptSection
          goal={goal}
          onGoalChange={setGoal}
          script={script}
          onScriptChange={setScript}
          scriptHint={SCRIPT_HINT}
          formId="inspect-form"
          scriptName="script"
          drafting={drafting.phases}
          draftingBusy={busy === "draft"}
          onDraft={() => void draft()}
          onBrowseLibrary={library.available ? () => setLibraryOpen(true) : undefined}
          disabled={disabled}
        />

        {error ? <InspectionFormError>{error}</InspectionFormError> : null}
      </form>
      <BrowseRecipesDialog
        open={libraryOpen}
        onOpenChange={setLibraryOpen}
        onUse={setScript}
      />
    </ProbeFormPanel>
  );
}
