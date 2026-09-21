import { setBaselineForAudit } from "@/lib/audit/baselines";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  try {
    const result = await setBaselineForAudit(id);
    return Response.json(result);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Could not set baseline";
    return Response.json({ error: message }, { status: 400 });
  }
}
