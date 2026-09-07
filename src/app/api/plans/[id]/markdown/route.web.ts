import { EXPORT_META, isExportFormat } from "@/lib/export/formats";
import { planFileName, renderPlanExport } from "@/lib/plans/report";
import { getPlan } from "@/lib/plans/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const plan = await getPlan(id);
  if (!plan) {
    return new Response("Not found", { status: 404 });
  }
  const search = new URL(req.url).searchParams;
  const formatParam = search.get("format");
  const format = isExportFormat(formatParam) ? formatParam : "markdown";
  const meta = EXPORT_META[format];
  const by = search.get("by") ?? undefined;
  return new Response(renderPlanExport(plan, format, by), {
    headers: {
      "Content-Type": meta.mime,
      "Content-Disposition": `attachment; filename="${planFileName(plan, format)}"`,
    },
  });
}
