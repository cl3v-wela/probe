import { getAudit } from "@/lib/audit/store";
import { auditFileName, renderAuditExport } from "@/lib/audit/report";
import { EXPORT_META, isExportFormat } from "@/lib/export/formats";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const audit = await getAudit(id);
  if (!audit) {
    return new Response("Not found", { status: 404 });
  }
  const formatParam = new URL(req.url).searchParams.get("format");
  const format = isExportFormat(formatParam) ? formatParam : "markdown";
  const meta = EXPORT_META[format];
  return new Response(renderAuditExport(audit, format), {
    headers: {
      "Content-Type": meta.mime,
      "Content-Disposition": `attachment; filename="${auditFileName(audit, format)}"`,
    },
  });
}
