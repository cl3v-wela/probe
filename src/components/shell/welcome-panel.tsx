"use client";

import { APP_NAME } from "@/lib/app";
import { ProbeMark } from "./probe-mark";

const STEPS = [
  {
    title: "Inspect a URL",
    body: "Paste a product address on Web audit. Probe crawls pages, follows your script, and reports what broke.",
  },
  {
    title: "Script the path that matters",
    body: "Sign-in, a table row, an upload. One command per line. Pause when you need to finish OTP yourself.",
  },
  {
    title: "Compare the next run",
    body: "On a good result, Set as baseline. Later runs show what was fixed, what is new, and whether the ship call changed.",
  },
  {
    title: "Keep it on this device",
    body: "Settings covers theme, AI drafting, backup, and this license. Your inspections stay local.",
  },
];

export function WelcomePanel({ onDone }: { onDone: () => void }) {
  return (
    <div className="flex flex-1 items-center justify-center bg-background p-6">
      <div className="w-full max-w-md border border-[var(--rule)] bg-card p-5">
        <div className="flex items-center gap-2">
          <ProbeMark className="size-5" />
          <h1 className="text-[15px] font-semibold">Welcome to {APP_NAME}</h1>
        </div>
        <p className="mt-3 text-[13px] leading-5 text-muted-foreground">
          A QA bot for web and desktop when there is no QA team. A few things
          to know before the first run.
        </p>
        <ol className="mt-4 divide-y divide-[var(--rule)] border-y border-[var(--rule)]">
          {STEPS.map((step, index) => (
            <li key={step.title} className="flex gap-3 py-2.5">
              <span className="w-4 shrink-0 text-right text-[12px] tabular-nums text-muted-foreground">
                {index + 1}
              </span>
              <div className="min-w-0">
                <p className="text-[13px] font-medium">{step.title}</p>
                <p className="mt-0.5 text-[12px] leading-5 text-muted-foreground">
                  {step.body}
                </p>
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-4 flex items-center gap-3">
          <button type="button" className="probe-btn-primary" onClick={onDone}>
            Start an inspection
          </button>
          <button
            type="button"
            className="text-[12px] text-muted-foreground underline-offset-2 hover:underline"
            onClick={onDone}
          >
            Skip
          </button>
        </div>
      </div>
    </div>
  );
}
