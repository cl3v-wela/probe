"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { DesktopKind, DesktopPlatform } from "@/lib/plans/types";

const PLATFORMS: { value: DesktopPlatform; label: string }[] = [
  { value: "macos", label: "macOS" },
  { value: "windows", label: "Windows" },
  { value: "linux", label: "Linux" },
  { value: "electron", label: "Electron" },
  { value: "tauri", label: "Tauri" },
];

const KINDS: { value: DesktopKind; label: string }[] = [
  { value: "productivity", label: "Productivity / documents" },
  { value: "developer", label: "Developer tool" },
  { value: "media", label: "Media" },
  { value: "utility", label: "Utility / tray app" },
  { value: "other", label: "Other" },
];

export function DesktopPlanForm() {
  const router = useRouter();
  const [appName, setAppName] = useState("");
  const [platform, setPlatform] = useState<DesktopPlatform>("electron");
  const [kind, setKind] = useState<DesktopKind>("productivity");
  const [features, setFeatures] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (event) => {
        event.preventDefault();
        setPending(true);
        setError(null);
        try {
          const response = await fetch("/api/plans", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ appName, platform, kind, features }),
          });
          const data = (await response.json()) as { id?: string; error?: string };
          if (!response.ok || !data.id) {
            throw new Error(data.error || "Could not draft the plan.");
          }
          router.push(`/plans/${data.id}`);
        } catch (err) {
          setError(err instanceof Error ? err.message : "Could not draft the plan.");
          setPending(false);
        }
      }}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor="app-name">App name</Label>
        <Input
          id="app-name"
          value={appName}
          onChange={(event) => setAppName(event.target.value)}
          placeholder="Northwind, Ledger, your installer name"
          required
          className="h-10 bg-white"
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor="platform">Platform</Label>
          <select
            id="platform"
            value={platform}
            onChange={(event) =>
              setPlatform(event.target.value as DesktopPlatform)
            }
            className="h-10 rounded-lg border border-input bg-white px-2.5 text-sm"
          >
            {PLATFORMS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="kind">What it is</Label>
          <select
            id="kind"
            value={kind}
            onChange={(event) => setKind(event.target.value as DesktopKind)}
            className="h-10 rounded-lg border border-input bg-white px-2.5 text-sm"
          >
            {KINDS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="features">Features that must not break</Label>
        <Textarea
          id="features"
          value={features}
          onChange={(event) => setFeatures(event.target.value)}
          placeholder="Offline editing, CSV export, global shortcut, auto-update, tray quit"
          rows={4}
          className="bg-white"
        />
      </div>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      <Button type="submit" size="lg" disabled={pending} className="h-10 w-fit px-4">
        {pending ? "Drafting playbook…" : "Draft a desktop QA playbook"}
      </Button>
    </form>
  );
}
