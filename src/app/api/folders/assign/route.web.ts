import { assignFolder } from "@/lib/folders/store";
import { isFolderKind } from "@/lib/folders/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PUT(req: Request) {
  const body = (await req.json().catch(() => null)) as {
    kind?: string;
    itemId?: string;
    folderId?: string | null;
  } | null;
  if (!isFolderKind(body?.kind)) {
    return Response.json({ error: "Unknown list." }, { status: 400 });
  }
  if (!body?.itemId) {
    return Response.json({ error: "Item not found" }, { status: 400 });
  }
  try {
    return Response.json(
      await assignFolder(body.kind, body.itemId, body.folderId ?? null),
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not move";
    const status = message.includes("not found") ? 404 : 400;
    return Response.json({ error: message }, { status });
  }
}
