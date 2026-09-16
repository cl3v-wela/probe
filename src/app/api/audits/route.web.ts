import { createAudit, createDraft, listAudits } from "@/lib/audit/store";
import { runAudit } from "@/lib/audit/engine";
import { isFormPost, redirectTo } from "@/lib/http";
import { demoTargetFromRequest, parseInspectTarget } from "@/lib/urls";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type AuditBody = {
  url?: string;
  source?: "demo" | "url" | "app";
  maxPages?: number;
  interact?: boolean;
  label?: string;
  description?: string;
  script?: string;
  headed?: boolean;
  draft?: boolean;
};

async function readBody(req: Request): Promise<AuditBody> {
  if (isFormPost(req)) {
    const form = await req.formData();
    return {
      source:
        form.get("source") === "demo"
          ? "demo"
          : form.get("source") === "app"
            ? "app"
            : "url",
      url: String(form.get("url") || ""),
      maxPages: Number(form.get("maxPages") || 4),
      interact: form.get("interact") !== "0",
      label: String(form.get("label") || "") || undefined,
      description: String(form.get("description") || "") || undefined,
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
      description: audit.description,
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
      const missing =
        body.source === "app" ? "Choose an app to inspect." : "Paste a URL to inspect.";
      if (!body.url?.trim()) {
        if (form) return redirectTo(req, "/", missing);
        return Response.json({ error: missing }, { status: 400 });
      }
      targetUrl = parseInspectTarget(body.url.trim());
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
      description: body.description,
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
