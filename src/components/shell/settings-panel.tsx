"use client";

import { ProbeSettingsGroup } from "@/components/probe-form";
import { AboutSettings } from "./about-settings";
import { AiSettings } from "./ai-settings";
import { DataSettings } from "./data-settings";
import { LicenseSettings } from "./license-settings";
import { OperatorSettings } from "./operator-settings";
import { ThemePicker } from "./theme-picker";

export function SettingsPanel() {
  return (
    <div className="mx-auto max-w-2xl pb-6">
      <ProbeSettingsGroup
        first
        title="General"
        description="How Probe looks and how exports are signed."
      >
        <ThemePicker />
        <OperatorSettings />
      </ProbeSettingsGroup>

      <ProbeSettingsGroup
        title="AI drafting"
        description="Optional. Powers Draft steps on the web audit form."
      >
        <AiSettings />
      </ProbeSettingsGroup>

      <ProbeSettingsGroup
        title="Desktop"
        description="License and local data for the installed app."
      >
        <LicenseSettings />
        <DataSettings />
      </ProbeSettingsGroup>

      <ProbeSettingsGroup title="About">
        <AboutSettings />
      </ProbeSettingsGroup>
    </div>
  );
}
