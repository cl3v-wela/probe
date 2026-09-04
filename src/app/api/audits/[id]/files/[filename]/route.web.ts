import { readFile } from "node:fs/promises";
import { getAudit, isSafeScreenshotName, screenshotPath } from "@/lib/audit/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string; filename: string }> },
) {
  const { id, filename } = await params;
  if (!isSafeScreenshotName(filename)) {
    return new Response("Invalid file", { status: 400 });
  }
  const audit = await getAudit(id);
  if (!audit) {
    return new Response("Not found", { status: 404 });
  }
  try {
    const bytes = await readFile(screenshotPath(id, filename));
    return new Response(bytes, {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
