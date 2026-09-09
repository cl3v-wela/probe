"use client";

import { Check, Loader2 } from "lucide-react";
import { useState } from "react";
import type { DraftPhase } from "@/lib/backend";
import { cn } from "@/lib/utils";
import { Skeleton } from "./ui/skeleton";

/**
 * Collects the phases the drafter reports and exposes them for display.
 * `start` clears the log; `push` appends the next phase.
 */
export function useDraftPhases() {
  const [phases, setPhases] = useState<DraftPhase[]>([]);
  return {
    phases,
    start: () => setPhases([]),
    push: (phase: DraftPhase) => setPhases((current) => [...current, phase]),
    clear: () => setPhases([]),
  };
}

/**
 * What the AI is doing right now, step by step. Every phase but the last is
 * shown as done; the last one carries a spinner until the next arrives or the
 * draft finishes.
 */
export function DraftProgress({
  phases,
  className,
}: {
  phases: DraftPhase[];
  className?: string;
}) {
  const shown = phases.length
    ? phases
    : [{ step: "prepare", text: "Starting the drafter" } as DraftPhase];
  return (
    <ol
      className={cn(
        "rounded-[3px] border border-[var(--rule)] bg-[var(--field)] px-2.5 py-2 text-[12px]",
        className,
      )}
      aria-live="polite"
      aria-label="Drafting steps"
    >
      {shown.map((phase, index) => {
        const current = index === shown.length - 1;
        return (
          <li
            key={`${phase.step}-${index}`}
            className={cn(
              "flex items-start gap-2 py-0.5",
              current ? "text-foreground" : "text-muted-foreground",
            )}
          >
            {current ? (
              <Loader2
                className="mt-0.5 size-3.5 shrink-0 animate-spin text-[var(--seal)]"
                strokeWidth={2}
              />
            ) : (
              <Check className="mt-0.5 size-3.5 shrink-0" strokeWidth={2} />
            )}
            <span>{phase.text}</span>
          </li>
        );
      })}
    </ol>
  );
}

/** Stand-in for the steps box while the script is being written. */
export function ScriptSkeleton({ className }: { className?: string }) {
  const widths = ["w-1/3", "w-2/3", "w-1/2", "w-1/4", "w-3/5", "w-2/5"];
  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex flex-col gap-2.5 rounded-[3px] border border-input bg-[var(--field)] px-2 py-2.5",
        className,
      )}
    >
      {widths.map((width, index) => (
        <Skeleton key={index} className={cn("h-3", width)} />
      ))}
    </div>
  );
}
