import { Suspense } from "react";
import { AuditView } from "@/components/audit-view";

export default function AuditScreen() {
  return (
    <Suspense fallback={<p className="p-3 text-[13px] text-muted-foreground">Loading…</p>}>
      <AuditView />
    </Suspense>
  );
}
