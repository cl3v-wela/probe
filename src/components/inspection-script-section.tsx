"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { AutosizeTextarea } from "./autosize-textarea";
import type { DraftPhase } from "@/lib/backend";
import { DraftProgress, ScriptSkeleton } from "./draft-progress";
import { ProbeField, ProbeFormSection } from "./probe-form";
import { StepLegend } from "./step-legend";

export function InspectionScriptSection({
  goal,
  onGoalChange,
  script,
  onScriptChange,
  scriptHint,
  scriptId = "audit-script",
  scriptName,
  formId,
  drafting,
  draftingBusy,
  onDraft,
  onBrowseLibrary,
  disabled,
}: {
  goal: string;
  onGoalChange: (value: string) => void;
  script: string;
  onScriptChange: (value: string) => void;
  scriptHint: string;
  scriptId?: string;
  scriptName?: string;
  formId?: string;
  drafting: DraftPhase[];
  draftingBusy: boolean;
  onDraft: () => void;
  onBrowseLibrary?: () => void;
  disabled?: boolean;
}) {
  return (
    <ProbeFormSection
      title="Script"
      hint="Optional. One command per line. Probe inspects only the page you finish on."
    >
      <ProbeField
        label="Describe the flow"
        htmlFor="audit-goal"
        hint="Plain English works — or draft steps with an API key from Settings."
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
          <textarea
            id="audit-goal"
            rows={3}
            value={goal}
            disabled={disabled}
            onChange={(event) => onGoalChange(event.target.value)}
            placeholder="Sign in as you@company.com, wait for the OTP, then open Enrollees."
            className="probe-textarea min-h-[4.5rem] flex-1"
          />
          <div className="flex shrink-0 flex-col gap-2 sm:w-36">
            <button
              type="button"
              className="probe-btn"
              disabled={disabled || draftingBusy}
              onClick={onDraft}
            >
              {draftingBusy ? "Drafting…" : "Draft steps"}
            </button>
            {onBrowseLibrary ? (
              <button
                type="button"
                className="probe-btn"
                disabled={disabled || draftingBusy}
                onClick={onBrowseLibrary}
              >
                Browse library
              </button>
            ) : null}
            <Link
              href="/settings"
              className="text-center text-[12px] text-muted-foreground underline-offset-2 hover:underline"
            >
              API key
            </Link>
          </div>
        </div>
      </ProbeField>
      {draftingBusy ? <DraftProgress phases={drafting} /> : null}
      <ProbeField label="Steps" htmlFor={scriptId}>
        {draftingBusy ? (
          <ScriptSkeleton className="min-h-32 rounded-[3px]" />
        ) : (
          <AutosizeTextarea
            id={scriptId}
            name={scriptName}
            form={formId}
            minRows={8}
            value={script}
            disabled={disabled}
            onChange={(event) => onScriptChange(event.target.value)}
            placeholder={scriptHint}
            className="probe-script-input w-full"
          />
        )}
      </ProbeField>
      <StepLegend />
    </ProbeFormSection>
  );
}

export function InspectionFormError({ children }: { children: ReactNode }) {
  return (
    <p className="text-[13px] text-destructive" role="alert">
      {children}
    </p>
  );
}
