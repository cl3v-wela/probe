import { requestContinue } from "@/lib/audit/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  try {
    await requestContinue(id);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not continue";
    return Response.json({ error: message }, { status: 400 });
  }
  return Response.json({ ok: true });
}
