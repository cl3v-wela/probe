import { getAudit } from "@/lib/audit/store";
import { auditFileName, renderAuditExport } from "@/lib/audit/report";
import { EXPORT_META, isExportFormat, isExportScope } from "@/lib/export/formats";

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
  const params_url = new URL(req.url);
  const formatParam = params_url.searchParams.get("format");
  const scopeParam = params_url.searchParams.get("scope");
  const format = isExportFormat(formatParam) ? formatParam : "markdown";
  const scope = isExportScope(scopeParam) ? scopeParam : "full";
  const by = params_url.searchParams.get("by")?.trim() ?? "";
  if (!by) {
    return new Response("Add your name in Settings before exporting a report.", {
      status: 400,
    });
  }
  const origin = new URL(req.url).origin;
  const imageUrl =
    format === "html"
      ? (filename: string) =>
          `${origin}/api/audits/${id}/files/${encodeURIComponent(filename)}`
      : undefined;
  const meta = EXPORT_META[format];
  return new Response(renderAuditExport(audit, format, {}, scope, by, imageUrl), {
    headers: {
      "Content-Type": meta.mime,
      "Content-Disposition": `attachment; filename="${auditFileName(audit, format, scope)}"`,
    },
  });
}
