import { thumbScreenshotName } from "./screenshot-names";
import { screenshotPath } from "./store";

const THUMB_WIDTH = 480;

/** Best-effort 480px-wide PNG for lists and timelines. */
export async function writeScreenshotThumbnail(
  auditId: string,
  filename: string,
): Promise<void> {
  let sharp: typeof import("sharp").default;
  try {
    ({ default: sharp } = await import("sharp"));
  } catch {
    return;
  }
  const source = screenshotPath(auditId, filename);
  const target = screenshotPath(auditId, thumbScreenshotName(filename));
  await sharp(source)
    .resize(THUMB_WIDTH, undefined, { fit: "inside", withoutEnlargement: true })
    .png()
    .toFile(target);
}
