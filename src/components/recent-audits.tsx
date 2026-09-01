import Link from "next/link";
import { formatDate, releaseCopy } from "@/lib/format";
import { listAudits } from "@/lib/audit/store";

export async function RecentAudits() {
  const audits = await listAudits();

  if (audits.length === 0) {
    return (
      <p className="text-sm leading-6 text-muted-foreground">
        No runs yet. Inspect Harbor to see Probe find planted defects, or paste
        a URL you actually ship.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-[var(--rule)]">
      {audits.map((audit) => (
        <li key={audit.id}>
          <Link
            href={`/audits/${audit.id}`}
            className="flex flex-col gap-1 py-3 sm:flex-row sm:items-baseline sm:justify-between"
          >
            <span className="font-medium">{audit.label}</span>
            <span className="text-sm text-muted-foreground">
              {audit.status === "completed"
                ? `${audit.score}/100 · ${releaseCopy(audit.releaseCall)} · ${audit.findings.length} findings`
                : audit.status}
              {" · "}
              {formatDate(audit.createdAt)}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
