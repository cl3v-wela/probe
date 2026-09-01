import { AppHeader } from "@/components/app-header";
import { DesktopPlanForm } from "@/components/desktop-plan-form";

export const dynamic = "force-dynamic";

export default async function PlansPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  return (
    <div className="flex min-h-full flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6 sm:py-16">
        <p className="text-xs font-medium tracking-[0.22em] text-[var(--seal)] uppercase">
          Desktop bureau
        </p>
        <h1 className="font-heading mt-3 text-4xl leading-tight">
          A bot cannot click your native window. It can still refuse to let you
          ship untested.
        </h1>
        <p className="mt-4 text-base leading-7 text-muted-foreground">
          Probe does not inject itself into Electron, WPF, SwiftUI, or Qt. What
          it can do — today — is write the inspection a QA engineer would run
          on a release candidate: install, windowing, keyboard, files, crash
          recovery, and the features you say must not break. Run the playbook
          by hand, then keep the cases that caught something.
        </p>
        <div className="mt-10 rounded-xl border border-[var(--rule)] bg-card p-5 shadow-sm sm:p-7">
          <DesktopPlanForm error={error} />
        </div>
      </main>
    </div>
  );
}
