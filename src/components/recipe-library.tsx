"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { ProbeField } from "@/components/probe-form";
import { formatDate } from "@/lib/format";
import { hasOperatorName, readOperatorName } from "@/lib/operator";
import {
  listRecipes,
  publishRecipe,
  recipesAvailable,
  unpublishRecipe,
} from "@/lib/recipes/client";
import { recipeHost, sanitizeRecipeScript } from "@/lib/recipes/sanitize";
import type { Recipe } from "@/lib/recipes/types";

export function SaveRecipeDialog({
  open,
  title: initialTitle,
  note: initialNote,
  targetUrl,
  script,
  onOpenChange,
  onPublished,
}: {
  open: boolean;
  title: string;
  note?: string;
  targetUrl: string;
  script: string;
  onOpenChange: (open: boolean) => void;
  onPublished?: () => void;
}) {
  const router = useRouter();
  const host = recipeHost(targetUrl);
  const cleaned = sanitizeRecipeScript(script);
  const named = hasOperatorName();
  const [title, setTitle] = useState(initialTitle);
  const [note, setNote] = useState(initialNote ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle(initialTitle);
    setNote(initialNote ?? "");
    setError(null);
  }, [open, initialTitle, initialNote]);

  async function save() {
    if (!named) {
      router.push("/settings");
      return;
    }
    setBusy(true);
    setError(null);
    const result = await publishRecipe({
      title,
      note,
      host,
      script: cleaned,
      author: readOperatorName(),
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    onPublished?.();
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="flex w-[min(28rem,calc(100vw-2rem))] max-w-[min(28rem,calc(100vw-2rem))] min-w-0 flex-col overflow-hidden rounded-[3px] bg-[var(--paper)] p-0 text-foreground shadow-[0_8px_24px_rgba(0,0,0,0.28)] ring-1 ring-[var(--rule)]"
      >
        <div className="min-w-0 border-b border-[var(--rule)] px-3 py-2">
          <DialogTitle className="text-[13px] font-semibold leading-5">
            Save steps to library
          </DialogTitle>
        </div>
        <DialogDescription className="sr-only">
          Publish a redacted copy of these steps for other licensed users.
        </DialogDescription>
        <div className="space-y-3 px-3 py-3">
          <p className="text-[13px] leading-5 text-muted-foreground">
            Others with a Probe license can copy this script. Passwords and file
            paths are stripped first.
          </p>
          {!named ? (
            <p className="text-[13px] text-destructive">
              Add your name in Settings — it is stored as the author.
            </p>
          ) : null}
          <ProbeField label="Title" htmlFor="recipe-title">
            <input
              id="recipe-title"
              className="probe-input"
              maxLength={80}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </ProbeField>
          <ProbeField label="Note" htmlFor="recipe-note">
            <input
              id="recipe-note"
              className="probe-input"
              maxLength={200}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="What this path covers"
            />
          </ProbeField>
          <p className="text-[12px] text-muted-foreground">
            Host {host || "—"} · {readOperatorName() || "no author"}
          </p>
          <pre className="max-h-40 overflow-auto bg-muted px-2 py-1.5 font-mono text-[12px] leading-4">
            {cleaned || "(no steps)"}
          </pre>
          {error ? (
            <p className="text-[12px] text-destructive" role="alert">
              {error}
            </p>
          ) : null}
        </div>
        <div className="flex justify-end gap-1.5 border-t border-[var(--rule)] px-3 py-2">
          <button
            type="button"
            className="probe-btn"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </button>
          <button
            type="button"
            className="probe-btn-primary"
            disabled={busy || !cleaned || !host || !title.trim()}
            onClick={() => void save()}
          >
            {busy ? "Saving…" : named ? "Publish" : "Add your name"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function BrowseRecipesDialog({
  open,
  onOpenChange,
  onUse,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUse: (script: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [lookup, setLookup] = useState("");
  const [items, setItems] = useState<Recipe[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setLookup(query.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setBusy(true);
    setError(null);
    void listRecipes(lookup)
      .then((result) => {
        if (cancelled) return;
        if (!result.ok) {
          setError(result.message);
          setItems([]);
          return;
        }
        setItems(result.value);
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, lookup]);

  async function remove(id: string) {
    const result = await unpublishRecipe(id);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setItems((current) => current.filter((item) => item.id !== id));
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="flex w-[min(32rem,calc(100vw-2rem))] max-w-[min(32rem,calc(100vw-2rem))] min-w-0 flex-col overflow-hidden rounded-[3px] bg-[var(--paper)] p-0 text-foreground shadow-[0_8px_24px_rgba(0,0,0,0.28)] ring-1 ring-[var(--rule)]"
      >
        <div className="min-w-0 border-b border-[var(--rule)] px-3 py-2">
          <DialogTitle className="text-[13px] font-semibold leading-5">
            Step library
          </DialogTitle>
        </div>
        <DialogDescription className="sr-only">
          Browse shared inspection scripts published by other licensed users.
        </DialogDescription>
        <div className="border-b border-[var(--rule)] px-3 py-2">
          <input
            className="probe-input"
            placeholder="Search title or host"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <div className="max-h-[22rem] overflow-auto">
          {error ? (
            <p className="px-3 py-2 text-[13px] text-destructive" role="alert">
              {error}
            </p>
          ) : null}
          {busy && items.length === 0 ? (
            <p className="px-3 py-2 text-[13px] text-muted-foreground">Loading…</p>
          ) : null}
          {!busy && items.length === 0 && !error ? (
            <p className="px-3 py-2 text-[13px] text-muted-foreground">
              No recipes yet. Save steps from a finished inspection.
            </p>
          ) : null}
          <ul className="divide-y divide-[var(--rule)]">
            {items.map((item) => (
              <li key={item.id} className="px-3 py-2">
                <p className="text-[13px] font-medium">{item.title}</p>
                <p className="text-[12px] text-muted-foreground">
                  {item.host}
                  {item.note ? ` · ${item.note}` : ""} · {item.author} ·{" "}
                  {formatDate(item.updatedAt)}
                </p>
                <div className="mt-1.5 flex gap-2">
                  <button
                    type="button"
                    className="probe-btn-primary"
                    onClick={() => {
                      onUse(item.script);
                      onOpenChange(false);
                    }}
                  >
                    Use steps
                  </button>
                  {item.mine ? (
                    <button
                      type="button"
                      className="text-[12px] text-muted-foreground underline-offset-2 hover:underline"
                      onClick={() => void remove(item.id)}
                    >
                      Unpublish
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex justify-end border-t border-[var(--rule)] px-3 py-2">
          <button type="button" className="probe-btn" onClick={() => onOpenChange(false)}>
            Close
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function useRecipeLibrary() {
  const [ready, setReady] = useState(false);
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    setAvailable(recipesAvailable());
    setReady(true);
  }, []);

  return { ready, available };
}
