"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { readAiSettings } from "@/lib/ai/config";
import { displayTarget, isAppTarget } from "@/lib/audit/app-target";
import type { Audit } from "@/lib/audit/types";
import { backend } from "@/lib/backend";
import { parseInspectTarget } from "@/lib/urls";
import { useToast } from "@/components/shell/toast";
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
  ProbeFormActions,
  ProbeFormPanel,
  ProbeFormSection,
} from "./probe-form";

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
  const [headed, setHeaded] = useState(false);
  const [busy, setBusy] = useState<"save" | "run" | "draft" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const library = useRecipeLibrary();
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
  const disabled = busy !== null;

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
    <ProbeFormPanel className="border-b-0">
      <ProbeFormSection
        title="Target"
        hint="Where Probe should go. The name and note appear in the sidebar."
      >
        <ProbeFieldGrid>
          <ProbeField label="Name" htmlFor="edit-audit-name">
            <input
              id="edit-audit-name"
              value={name}
              disabled={disabled}
              onChange={(event) => setName(event.target.value)}
              className="probe-input"
            />
          </ProbeField>
          <ProbeField label={desktop ? "App" : "URL"} htmlFor="edit-audit-url">
            <input
              id="edit-audit-url"
              type={desktop ? "text" : "url"}
              inputMode={desktop ? "text" : "url"}
              value={url}
              disabled={disabled}
              onChange={(event) => setUrl(event.target.value)}
              className={desktop ? "probe-input probe-input-mono" : "probe-input"}
            />
          </ProbeField>
        </ProbeFieldGrid>
        <ProbeField label="Note" htmlFor="edit-audit-description">
          <input
            id="edit-audit-description"
            maxLength={200}
            value={description}
            disabled={disabled}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="What this test covers — shown in the sidebar"
            className="probe-input"
          />
        </ProbeField>
        {desktop ? null : (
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
              checked={headed}
              disabled={disabled}
              onChange={(event) => setHeaded(event.target.checked)}
              className="mt-0.5 size-3.5 shrink-0 accent-[var(--seal)]"
            />
          </ProbeCheckboxOption>
        )}
      </ProbeFormSection>

      <InspectionScriptSection
        goal={goal}
        onGoalChange={setGoal}
        script={script}
        onScriptChange={setScript}
        scriptHint={SCRIPT_HINT}
        scriptId="edit-audit-script"
        drafting={drafting.phases}
        draftingBusy={busy === "draft"}
        onDraft={() => void draft()}
        onBrowseLibrary={library.available ? () => setLibraryOpen(true) : undefined}
        disabled={disabled}
      />

      {error ? <InspectionFormError>{error}</InspectionFormError> : null}
      <BrowseRecipesDialog
        open={libraryOpen}
        onOpenChange={setLibraryOpen}
        onUse={setScript}
      />

      <ProbeFormActions>
        {dirty || busy === "save" ? (
          <button
            type="button"
            className="probe-btn"
            disabled={disabled}
            onClick={() => void save()}
          >
            {busy === "save" ? "Saving…" : "Save"}
          </button>
        ) : null}
        <button
          type="button"
          className="probe-btn-primary px-4"
          disabled={disabled}
          onClick={() => void inspect()}
        >
          {busy === "run" ? "Starting…" : "Inspect"}
        </button>
      </ProbeFormActions>
    </ProbeFormPanel>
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
