import {
  encodeAppTarget,
  isAppTarget,
  parseAppTarget,
} from "@/lib/audit/app-target";

export function parseHttpUrl(raw: string) {
  const url = new URL(raw);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(
      "Only http and https URLs can be audited. For a desktop app, use Desktop plan and pick the .exe.",
    );
  }
  return url;
}

/** Web URL or an app:// / filesystem path for a desktop inspection. */
export function parseInspectTarget(raw: string): string {
  const trimmed = raw.trim();
  if (isAppTarget(trimmed)) {
    const app = parseAppTarget(trimmed);
    return encodeAppTarget(app.executable, app.args.join(" "));
  }
  return parseHttpUrl(trimmed).href;
}

export function demoTargetFromRequest(req: Request) {
  const host = req.headers.get("host") ?? "127.0.0.1:43147";
  const port = host.includes(":")
    ? host.split(":").pop()
    : process.env.PORT || "43147";
  return `http://127.0.0.1:${port}/sandbox`;
}
