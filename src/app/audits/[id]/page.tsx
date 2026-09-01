import { AppHeader } from "@/components/app-header";
import { AuditView } from "./audit-view";

export default async function AuditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <div className="flex min-h-full flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <AuditView id={id} />
      </main>
    </div>
  );
}
