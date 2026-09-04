import { draftInspectionSteps } from "@/lib/ai/draft";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let body: {
    url?: string;
    goal?: string;
    apiKey?: string;
    baseUrl?: string;
    model?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }

  try {
    const script = await draftInspectionSteps({
      url: body.url || "",
      goal: body.goal || "",
      apiKey: body.apiKey,
      baseUrl: body.baseUrl,
      model: body.model,
    });
    return Response.json({ script });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not draft steps";
    return Response.json({ error: message }, { status: 400 });
  }
}
