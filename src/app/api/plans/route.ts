import { generateDesktopPlan } from "@/lib/plans/generator";
import { listPlans, savePlan } from "@/lib/plans/store";
import type { DesktopKind, DesktopPlatform } from "@/lib/plans/types";
import { isFormPost, redirectTo } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PLATFORMS: DesktopPlatform[] = [
  "windows",
  "macos",
  "linux",
  "electron",
  "tauri",
];
const KINDS: DesktopKind[] = [
  "productivity",
  "media",
  "developer",
  "utility",
  "other",
];

export async function GET() {
  const plans = await listPlans();
  return Response.json(
    plans.map((plan) => ({
      id: plan.id,
      createdAt: plan.createdAt,
      appName: plan.appName,
      platform: plan.platform,
      kind: plan.kind,
      caseCount: plan.cases.length,
    })),
  );
}

export async function POST(req: Request) {
  const form = isFormPost(req);
  let appName = "";
  let platform: DesktopPlatform | undefined;
  let kind: DesktopKind | undefined;
  let features = "";

  try {
    if (form) {
      const data = await req.formData();
      appName = String(data.get("appName") || "");
      platform = data.get("platform") as DesktopPlatform;
      kind = data.get("kind") as DesktopKind;
      features = String(data.get("features") || "");
    } else {
      const body = (await req.json()) as {
        appName?: string;
        platform?: DesktopPlatform;
        kind?: DesktopKind;
        features?: string;
      };
      appName = body.appName ?? "";
      platform = body.platform;
      kind = body.kind;
      features = body.features ?? "";
    }
  } catch {
    if (form) return redirectTo(req, "/plans", "Probe could not read that request.");
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }

  if (!appName.trim()) {
    if (form) return redirectTo(req, "/plans", "Name the desktop app.");
    return Response.json({ error: "Name the desktop app." }, { status: 400 });
  }
  if (!platform || !PLATFORMS.includes(platform)) {
    if (form) return redirectTo(req, "/plans", "Pick a platform.");
    return Response.json({ error: "Pick a platform." }, { status: 400 });
  }
  if (!kind || !KINDS.includes(kind)) {
    if (form) return redirectTo(req, "/plans", "Pick a product kind.");
    return Response.json({ error: "Pick a product kind." }, { status: 400 });
  }

  const plan = generateDesktopPlan({
    appName,
    platform,
    kind,
    features,
  });
  await savePlan(plan);
  if (form) return redirectTo(req, `/plans/${plan.id}`);
  return Response.json(plan);
}
