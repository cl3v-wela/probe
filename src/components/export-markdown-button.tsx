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
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <button type="button" onClick={handleClick} className="probe-btn">
        {children}
      </button>
      {error ? (
        <span className="text-[12px] text-destructive" role="alert">
          {error}
        </span>
      ) : null}
    </span>
  );
}
