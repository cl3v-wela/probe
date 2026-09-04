import { getAudit } from "@/lib/audit/store";
import { auditToMarkdown } from "@/lib/audit/markdown";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const audit = await getAudit(id);
  if (!audit) {
    return new Response("Not found", { status: 404 });
  }
  return new Response(auditToMarkdown(audit), {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="probe-${audit.label.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.md"`,
    },
  });
}
