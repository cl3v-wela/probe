import { Suspense } from "react";
import { PlanView } from "@/components/plan-view";

export default function PlanScreen() {
  return (
    <Suspense fallback={<p className="p-3 text-[13px] text-muted-foreground">Loading…</p>}>
      <PlanView />
    </Suspense>
  );
}
