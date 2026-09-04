export function parseHttpUrl(raw: string) {
  const url = new URL(raw);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Only http and https URLs can be audited.");
  }
  return url;
}

export function demoTargetFromRequest(req: Request) {
  const host = req.headers.get("host") ?? "127.0.0.1:43147";
  const port = host.includes(":")
    ? host.split(":").pop()
    : process.env.PORT || "43147";
  return `http://127.0.0.1:${port}/sandbox`;
}
