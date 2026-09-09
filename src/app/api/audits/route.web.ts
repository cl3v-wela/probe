import { createAudit, createDraft, listAudits } from "@/lib/audit/store";
import { runAudit } from "@/lib/audit/engine";
import { isFormPost, redirectTo } from "@/lib/http";
import { demoTargetFromRequest, parseHttpUrl } from "@/lib/urls";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type AuditBody = {
  url?: string;
  source?: "demo" | "url";
  maxPages?: number;
  interact?: boolean;
  label?: string;
  script?: string;
  headed?: boolean;
  draft?: boolean;
};

async function readBody(req: Request): Promise<AuditBody> {
  if (isFormPost(req)) {
    const form = await req.formData();
    return {
      source: form.get("source") === "demo" ? "demo" : "url",
      url: String(form.get("url") || ""),
      maxPages: Number(form.get("maxPages") || 4),
      interact: form.get("interact") !== "0",
      label: String(form.get("label") || "") || undefined,
      script: String(form.get("script") || "") || undefined,
      headed: form.get("headed") === "1" || form.get("headed") === "on",
      draft: form.get("draft") === "1",
    };
  }
  return (await req.json()) as AuditBody;
}

export async function GET() {
  const audits = await listAudits();
  return Response.json(
    audits.map((audit) => ({
      id: audit.id,
      createdAt: audit.createdAt,
      targetUrl: audit.targetUrl,
      label: audit.label,
      favorite: Boolean(audit.favorite),
      status: audit.status,
      score: audit.score,
      releaseCall: audit.releaseCall,
      findingCount: audit.findings.length,
    })),
  );
}

export async function POST(req: Request) {
  const form = isFormPost(req);
  let body: AuditBody;
  try {
    body = await readBody(req);
  } catch {
    if (form) return redirectTo(req, "/", "Probe could not read that request.");
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }

  let targetUrl: string;
  let label: string | undefined = body.label;
  try {
    if (body.source === "demo") {
      targetUrl = demoTargetFromRequest(req);
      label = label || "Harbor (demo product)";
    } else {
      if (!body.url?.trim()) {
        if (form) return redirectTo(req, "/", "Paste a URL to inspect.");
        return Response.json({ error: "Paste a URL to inspect." }, { status: 400 });
      }
      targetUrl = parseHttpUrl(body.url.trim()).href;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid URL";
    if (form) return redirectTo(req, "/", message);
    return Response.json({ error: message }, { status: 400 });
  }

  let audit;
  try {
    audit = await createAudit({
      targetUrl,
      label,
      maxPages: body.maxPages,
      interact: body.interact,
      script: body.script,
      headed: body.headed,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid steps";
    if (form) return redirectTo(req, "/", message);
    return Response.json({ error: message }, { status: 400 });
  }

  void runAudit(audit.id);

  if (form) return redirectTo(req, `/audits?id=${audit.id}`);
  return Response.json(audit);
}
