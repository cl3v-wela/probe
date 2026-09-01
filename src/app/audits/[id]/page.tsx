import { AppHeader } from "@/components/app-header";
import { AuditReport } from "@/components/audit-report";
import { getAudit } from "@/lib/audit/store";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function AuditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const audit = await getAudit(id);

  return (
    <div className="flex min-h-full flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        {audit ? (
          <AuditReport audit={audit} />
        ) : (
          <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-6">
            <h1 className="font-heading text-2xl">Inspection unavailable</h1>
            <p className="mt-2 text-sm text-destructive">
              This inspection does not exist.
            </p>
            <Link href="/" className="mt-4 inline-block text-sm underline">
              Back to Probe
            </Link>
          </div>
        )}
      </main>
    </div>
  );
}
