import { readFile } from "node:fs/promises";
import { auditExists } from "@/lib/audit/index";
import { isSafeScreenshotName, screenshotPath } from "@/lib/audit/store";
import { writeScreenshotThumbnail } from "@/lib/audit/thumbnails";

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
  if (!(await auditExists(id))) {
    return new Response("Not found", { status: 404 });
  }
  async function readPng(name: string) {
    return readFile(screenshotPath(id, name));
  }

  try {
    let bytes: Buffer;
    try {
      bytes = await readPng(filename);
    } catch {
      if (filename.endsWith(".thumb.png")) {
        const fullName = filename.replace(/\.thumb\.png$/i, ".png");
        try {
          await writeScreenshotThumbnail(id, fullName);
          bytes = await readPng(filename);
        } catch {
          bytes = await readPng(fullName);
        }
      } else if (filename.endsWith(".png") && !filename.endsWith(".thumb.png")) {
        void writeScreenshotThumbnail(id, filename).catch(() => undefined);
        bytes = await readPng(filename);
      } else {
        throw new Error("missing");
      }
    }
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
