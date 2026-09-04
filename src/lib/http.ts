export function publicOrigin(req: Request) {
  const host =
    req.headers.get("x-forwarded-host") ||
    req.headers.get("host") ||
    "127.0.0.1:43147";
  const proto = req.headers.get("x-forwarded-proto") || "http";
  return `${proto}://${host}`;
}

export function isFormPost(req: Request) {
  const type = req.headers.get("content-type") || "";
  return (
    type.includes("application/x-www-form-urlencoded") ||
    type.includes("multipart/form-data")
  );
}

export function redirectTo(req: Request, path: string, error?: string) {
  const url = new URL(path, `${publicOrigin(req)}/`);
  if (error) url.searchParams.set("error", error);
  return Response.redirect(url, 303);
}
