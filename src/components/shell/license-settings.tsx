"use client";

import { useState } from "react";
import { ConfirmDialog } from "@/components/confirm-delete";
import { IS_TAURI } from "@/lib/backend";
import { formatDate } from "@/lib/format";
import { LICENSE_CONFIGURED, maskKey } from "@/lib/license";
import { useLicense } from "@/lib/license/use-license";

export function LicenseSettings() {
  const { status, recheck, deactivate } = useLicense();
  const [busy, setBusy] = useState<"check" | "deactivate" | null>(null);
  const [askDeactivate, setAskDeactivate] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  return (
    <div className="border-t border-[var(--rule)] px-3 py-3">
      <h2 className="text-[11px] font-medium tracking-[0.06em] text-muted-foreground uppercase">
        License
      </h2>
      {!IS_TAURI ? (
        <p className="mt-1 text-[12px] text-muted-foreground">
          License keys apply to the desktop app. This build is not gated.
        </p>
      ) : !LICENSE_CONFIGURED ? (
        <p className="mt-1 text-[12px] text-muted-foreground">
          No license server is configured for this build, so it runs without a
          key. Release builds set NEXT_PUBLIC_SUPABASE_URL and
          NEXT_PUBLIC_SUPABASE_ANON_KEY.
        </p>
      ) : status.phase === "active" || status.phase === "locked" ? (
        <>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[12px]">
            <dt className="text-muted-foreground">Key</dt>
            <dd className="font-mono">{maskKey(status.license.keyHint)}</dd>
            <dt className="text-muted-foreground">Device</dt>
            <dd>{status.license.deviceName}</dd>
            <dt className="text-muted-foreground">Activated</dt>
            <dd>{formatDate(status.license.activatedAt)}</dd>
            <dt className="text-muted-foreground">Last verified</dt>
            <dd>
              {formatDate(status.license.checkedAt)}
              {status.phase === "active" && status.verifying ? " · checking…" : null}
              {status.phase === "locked" ? " · could not verify" : null}
            </dd>
            <dt className="text-muted-foreground">Expires</dt>
            <dd>{status.license.expiresAt ? formatDate(status.license.expiresAt) : "Never"}</dd>
          </dl>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="probe-btn"
              disabled={busy !== null}
              onClick={async () => {
                setBusy("check");
                setNote(null);
                await recheck();
                setBusy(null);
              }}
            >
              {busy === "check" ? "Checking…" : "Check now"}
            </button>
            <button
              type="button"
              className="probe-btn"
              disabled={busy !== null}
              onClick={() => setAskDeactivate(true)}
            >
              {busy === "deactivate" ? "Deactivating…" : "Deactivate this device"}
            </button>
          </div>
          <ConfirmDialog
            title="Deactivate this device?"
            body="Probe will ask for a key again, and the key can then be used on another device."
            confirmLabel={busy === "deactivate" ? "Deactivating…" : "Deactivate"}
            open={askDeactivate}
            busy={busy === "deactivate"}
            onOpenChange={setAskDeactivate}
            onConfirm={async () => {
              setAskDeactivate(false);
              setBusy("deactivate");
              setNote(null);
              const failure = await deactivate();
              setBusy(null);
              if (failure) setNote(failure);
            }}
          />
          {note ? <p className="mt-2 text-[12px] text-destructive">{note}</p> : null}
        </>
      ) : (
        <p className="mt-1 text-[12px] text-muted-foreground">Not activated.</p>
      )}
    </div>
  );
}
