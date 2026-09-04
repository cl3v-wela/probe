import { Suspense } from "react";
import { AppHeader } from "@/components/app-header";
import { AuditView } from "@/components/audit-view";

export default function AuditPage() {
  return (
    <div className="flex min-h-full flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <Suspense
          fallback={
            <p className="py-6 text-sm text-muted-foreground">Loading…</p>
          }
        >
          <AuditView />
        </Suspense>
      </main>
    </div>
  );
}
