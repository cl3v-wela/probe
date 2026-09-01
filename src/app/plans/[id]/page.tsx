import { AppHeader } from "@/components/app-header";
import { formatDate } from "@/lib/format";
import { getPlan } from "@/lib/plans/store";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function PlanPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const plan = await getPlan(id);

  if (!plan) {
    return (
      <div className="flex min-h-full flex-col">
        <AppHeader />
        <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10">
          <h1 className="font-heading text-3xl">Playbook unavailable</h1>
          <p className="mt-3 text-sm text-destructive">Plan not found.</p>
          <Link href="/plans" className="mt-4 inline-block text-sm underline">
            Draft another
          </Link>
        </main>
      </div>
    );
  }

  return (
    <div className="flex min-h-full flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6">
        <p className="text-xs font-medium tracking-[0.22em] text-[var(--seal)] uppercase">
          Desktop playbook
        </p>
        <h1 className="font-heading mt-2 text-4xl">{plan.appName}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {plan.platform} · {plan.kind} · {plan.cases.length} cases ·{" "}
          {formatDate(plan.createdAt)}
        </p>
        <p className="mt-5 text-[1.05rem] leading-7">{plan.summary}</p>
        <a
          href={`/api/plans/${plan.id}/markdown`}
          className="mt-6 inline-flex h-8 items-center rounded-lg border border-border px-3 text-sm hover:bg-muted"
        >
          Download markdown playbook
        </a>
        <ol className="mt-10 flex flex-col gap-5">
          {plan.cases.map((item, index) => (
            <li
              key={item.id}
              className="rounded-xl border border-[var(--rule)] bg-card p-5"
            >
              <p className="text-xs uppercase tracking-wider text-muted-foreground">
                {String(index + 1).padStart(2, "0")} · {item.area}
              </p>
              <h2 className="mt-1 text-lg font-medium">{item.title}</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                {item.why}
              </p>
              <ol className="mt-4 list-decimal space-y-1 pl-5 text-sm leading-6">
                {item.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
              <p className="mt-3 text-sm">
                <span className="font-medium">Expected: </span>
                {item.expected}
              </p>
            </li>
          ))}
        </ol>
      </main>
    </div>
  );
}
