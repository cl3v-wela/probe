export function thumbScreenshotName(filename: string): string {
  return filename.replace(/\.png$/i, ".thumb.png");
}
