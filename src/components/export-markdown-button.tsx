"use client";

import { useState, type ReactNode } from "react";
import { backend } from "@/lib/backend";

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
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setError(null);
    try {
      await backend().exportMarkdown(kind, id);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught));
    }
  }

  return (
    <span className={`inline-flex flex-col gap-1 ${className}`}>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex h-8 items-center rounded-lg border border-border px-3 text-sm hover:bg-muted"
      >
        {children}
      </button>
      {error ? (
        <span className="text-xs text-destructive" role="alert">
          {error}
        </span>
      ) : null}
    </span>
  );
}
