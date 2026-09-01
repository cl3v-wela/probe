import { generateDesktopPlan } from "@/lib/plans/generator";
import { listPlans, savePlan } from "@/lib/plans/store";
import type { DesktopKind, DesktopPlatform } from "@/lib/plans/types";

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
  const body = (await req.json()) as {
    appName?: string;
    platform?: DesktopPlatform;
    kind?: DesktopKind;
    features?: string;
  };

  if (!body.appName?.trim()) {
    return Response.json({ error: "Name the desktop app." }, { status: 400 });
  }
  if (!body.platform || !PLATFORMS.includes(body.platform)) {
    return Response.json({ error: "Pick a platform." }, { status: 400 });
  }
  if (!body.kind || !KINDS.includes(body.kind)) {
    return Response.json({ error: "Pick a product kind." }, { status: 400 });
  }

  const plan = generateDesktopPlan({
    appName: body.appName,
    platform: body.platform,
    kind: body.kind,
    features: body.features ?? "",
  });
  await savePlan(plan);
  return Response.json(plan);
}
