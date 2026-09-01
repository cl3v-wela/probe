import { createAudit, listAudits } from "@/lib/audit/store";
import { runAudit } from "@/lib/audit/engine";
import { demoTargetFromRequest, parseHttpUrl } from "@/lib/urls";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const audits = await listAudits();
  return Response.json(
    audits.map((audit) => ({
      id: audit.id,
      createdAt: audit.createdAt,
      targetUrl: audit.targetUrl,
      label: audit.label,
      status: audit.status,
      score: audit.score,
      releaseCall: audit.releaseCall,
      findingCount: audit.findings.length,
    })),
  );
}

export async function POST(req: Request) {
  const body = (await req.json()) as {
    url?: string;
    source?: "demo" | "url";
    maxPages?: number;
    interact?: boolean;
    label?: string;
  };

  let targetUrl: string;
  let label: string | undefined = body.label;
  try {
    if (body.source === "demo") {
      targetUrl = demoTargetFromRequest(req);
      label = label || "Harbor (demo product)";
    } else {
      if (!body.url?.trim()) {
        return Response.json({ error: "Paste a URL to inspect." }, { status: 400 });
      }
      targetUrl = parseHttpUrl(body.url.trim()).href;
    }
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Invalid URL" },
      { status: 400 },
    );
  }

  const audit = await createAudit({
    targetUrl,
    label,
    maxPages: body.maxPages,
    interact: body.interact,
  });

  void runAudit(audit.id);

  return Response.json(audit);
}
