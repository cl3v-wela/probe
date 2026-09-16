"use client";

import { useEffect, useState } from "react";
import {
  DEFAULT_AI,
  readAiSettings,
  writeAiSettings,
  type AiSettings,
} from "@/lib/ai/config";
import { ProbeField, ProbeSettingsSection } from "@/components/probe-form";

export function AiSettings() {
  const [settings, setSettings] = useState<AiSettings>(DEFAULT_AI);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setSettings(readAiSettings());
    setReady(true);
  }, []);

  function update<K extends keyof AiSettings>(key: K, value: AiSettings[K]) {
    const next = { ...settings, [key]: value };
    setSettings(next);
    writeAiSettings(next);
  }

  return (
    <ProbeSettingsSection
      title="Draft steps"
      description="Stored in this browser. The key is sent only to the model endpoint you set — never written into an inspection."
    >
      <div className="grid max-w-lg gap-3">
        <ProbeField label="API key" htmlFor="ai-key">
          <input
            id="ai-key"
            type="password"
            autoComplete="off"
            placeholder="sk-…"
            value={settings.apiKey}
            disabled={!ready}
            onChange={(event) => update("apiKey", event.target.value)}
            className="probe-input probe-input-mono"
          />
        </ProbeField>
        <ProbeField label="Base URL" htmlFor="ai-base">
          <input
            id="ai-base"
            type="url"
            placeholder={DEFAULT_AI.baseUrl}
            value={settings.baseUrl}
            disabled={!ready}
            onChange={(event) => update("baseUrl", event.target.value)}
            className="probe-input"
          />
        </ProbeField>
        <ProbeField label="Model" htmlFor="ai-model">
          <input
            id="ai-model"
            type="text"
            placeholder={DEFAULT_AI.model}
            value={settings.model}
            disabled={!ready}
            onChange={(event) => update("model", event.target.value)}
            className="probe-input"
          />
        </ProbeField>
      </div>
    </ProbeSettingsSection>
  );
}
