import { Suspense } from "react";
import { AppHeader } from "@/components/app-header";
import { PlanView } from "@/components/plan-view";

export default function PlanPage() {
  return (
    <div className="flex min-h-full flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6">
        <Suspense
          fallback={<p className="text-sm text-muted-foreground">Loading…</p>}
        >
          <PlanView />
        </Suspense>
      </main>
    </div>
  );
}
