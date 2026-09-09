import { draftInspectionSteps, type DraftPhase } from "@/lib/ai/draft";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Streams newline-delimited JSON: `{ phase }` lines while the drafter works,
 * then a final `{ script }` or `{ error }`. The status is always 200 so the
 * client can read the stream; the last line carries the outcome.
 */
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

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (payload: { phase: DraftPhase } | { script: string } | { error: string }) =>
        controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
      try {
        const script = await draftInspectionSteps(
          {
            url: body.url || "",
            goal: body.goal || "",
            apiKey: body.apiKey,
            baseUrl: body.baseUrl,
            model: body.model,
          },
          (phase) => send({ phase }),
        );
        send({ script });
      } catch (error) {
        send({ error: error instanceof Error ? error.message : "Could not draft steps" });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}
