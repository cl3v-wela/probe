export type DesktopPlatform =
  | "windows"
  | "macos"
  | "linux"
  | "electron"
  | "tauri";

export type DesktopKind =
  | "productivity"
  | "media"
  | "developer"
  | "utility"
  | "other";

export type PlanCase = {
  id: string;
  area: string;
  title: string;
  steps: string[];
  expected: string;
  why: string;
};

export type DesktopPlan = {
  id: string;
  createdAt: string;
  appName: string;
  platform: DesktopPlatform;
  kind: DesktopKind;
  features: string;
  summary: string;
  cases: PlanCase[];
};

export type CreatePlanInput = {
  appName: string;
  platform: DesktopPlatform;
  kind: DesktopKind;
  features: string;
};
