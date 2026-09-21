import { runAudit } from "@/lib/audit/engine";
import { createAudit, getAudit, scriptForRerun } from "@/lib/audit/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const previous = await getAudit(id);
  if (!previous) {
    return Response.json({ error: "Audit not found" }, { status: 404 });
  }

  try {
    const audit = await createAudit({
      targetUrl: previous.targetUrl,
      label: previous.label,
      description: previous.description,
      maxPages: previous.maxPages,
      interact: previous.interact,
      script: await scriptForRerun(id),
      sourceAuditId: id,
      // Not carried over: older scripted runs had the window forced on.
    });
    const { copyAssignment } = await import("@/lib/folders/store");
    await copyAssignment("audits", id, audit.id);
    void runAudit(audit.id);
    return Response.json(audit);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not run again";
    return Response.json({ error: message }, { status: 400 });
  }
}
