import {
  auditScript,
  deleteAudit,
  favoriteAudit,
  getAudit,
  renameAudit,
  updateAudit,
} from "@/lib/audit/store";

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
  const body = (await req.json().catch(() => null)) as {
    label?: string;
    description?: string;
    targetUrl?: string;
    script?: string;
    headed?: boolean;
    favorite?: boolean;
  } | null;
  try {
    if (body && typeof body.favorite === "boolean") {
      return Response.json(await favoriteAudit(id, body.favorite));
    }
    if (
      body &&
      (body.targetUrl !== undefined ||
        body.script !== undefined ||
        body.headed !== undefined)
    ) {
      const current = await getAudit(id);
      if (!current) throw new Error("Inspection not found");
      const audit = await updateAudit(id, {
        label: body.label ?? current.label,
        description: body.description ?? current.description,
        targetUrl: body.targetUrl ?? current.targetUrl,
        script: body.script ?? (await auditScript(id)),
        headed: body.headed ?? Boolean(current.headed),
      });
      return Response.json(audit);
    }
    const audit = await renameAudit(id, body?.label ?? "");
    return Response.json(audit);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not save";
    const status = message.includes("not found") ? 404 : 400;
    return Response.json({ error: message }, { status });
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  try {
    await deleteAudit(id);
    return Response.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not delete";
    const status = message.includes("not found") ? 404 : 400;
    return Response.json({ error: message }, { status });
  }
}
