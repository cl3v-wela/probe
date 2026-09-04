import { getAudit, renameAudit } from "@/lib/audit/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const audit = await getAudit(id);
  if (!audit) {
    return Response.json({ error: "Audit not found" }, { status: 404 });
  }
  return Response.json(audit);
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as { label?: string } | null;
  try {
    const audit = await renameAudit(id, body?.label ?? "");
    return Response.json(audit);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not rename";
    const status = message.includes("not found") ? 404 : 400;
    return Response.json({ error: message }, { status });
  }
}
