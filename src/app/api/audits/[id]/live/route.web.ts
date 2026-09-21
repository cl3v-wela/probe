import { getAuditLive } from "@/lib/audit/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const live = await getAuditLive(id);
  if (!live) {
    return Response.json({ error: "Audit not found" }, { status: 404 });
  }
  return Response.json(live, {
    headers: { "Cache-Control": "no-store" },
  });
}
