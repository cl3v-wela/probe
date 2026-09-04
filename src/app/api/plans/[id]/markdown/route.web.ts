import { getPlan } from "@/lib/plans/store";
import { planToMarkdown } from "@/lib/plans/markdown";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const plan = await getPlan(id);
  if (!plan) {
    return new Response("Not found", { status: 404 });
  }
  return new Response(planToMarkdown(plan), {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="probe-${plan.appName.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.md"`,
    },
  });
}
