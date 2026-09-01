"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function WebAuditForm() {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<"url" | "demo" | null>(null);

  async function start(payload: Record<string, unknown>, kind: "url" | "demo") {
    setError(null);
    setPending(kind);
    try {
      const response = await fetch("/api/audits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as { id?: string; error?: string };
      if (!response.ok || !data.id) {
        throw new Error(data.error || "Probe could not start the audit.");
      }
      router.push(`/audits/${data.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Probe could not start.");
      setPending(null);
    }
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        void start({ source: "url", url, maxPages: 4, interact: true }, "url");
      }}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor="target-url">Product URL</Label>
        <Input
          id="target-url"
          type="url"
          inputMode="url"
          placeholder="http://localhost:4000 or https://your-app.com"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          required
          className="h-10 bg-white"
        />
        <p className="text-xs leading-5 text-muted-foreground">
          Probe opens a real Chromium, crawls a few same-origin pages, and
          writes a release report. It works on localhost.
        </p>
      </div>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" size="lg" disabled={pending !== null} className="h-10 px-4">
          {pending === "url" ? "Opening Chromium…" : "Inspect this URL"}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled={pending !== null}
          className="h-10 px-4"
          onClick={() =>
            void start(
              { source: "demo", maxPages: 4, interact: true },
              "demo",
            )
          }
        >
          {pending === "demo" ? "Inspecting Harbor…" : "Inspect the demo product"}
        </Button>
      </div>
    </form>
  );
}
