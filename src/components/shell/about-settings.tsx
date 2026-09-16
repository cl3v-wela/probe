"use client";

import { ProbeSettingsItem } from "@/components/probe-form";
import { APP_CREATOR, APP_NAME, APP_VERSION } from "@/lib/app";

export function AboutSettings() {
  return (
    <ProbeSettingsItem
      title="Version"
      description={`${APP_NAME} · by ${APP_CREATOR}`}
    >
      <p className="text-[13px] tabular-nums text-foreground">{APP_VERSION}</p>
    </ProbeSettingsItem>
  );
}
