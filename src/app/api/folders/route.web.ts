import { createFolder, listFolders } from "@/lib/folders/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return Response.json(await listFolders());
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not list folders";
    return Response.json({ error: message }, { status: 400 });
  }
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { name?: string } | null;
  try {
    return Response.json(await createFolder(body?.name ?? ""));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not create folder";
    return Response.json({ error: message }, { status: 400 });
  }
}
