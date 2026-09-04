"use client";

import { useEffect, useState } from "react";
import {
  DEFAULT_AI,
  readAiSettings,
  writeAiSettings,
  type AiSettings,
} from "@/lib/ai/config";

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
    <div className="border-t border-[var(--rule)] px-3 py-3">
      <h2 className="text-[11px] font-medium tracking-[0.06em] text-muted-foreground uppercase">
        Draft steps
      </h2>
      <p className="mt-1 text-[12px] text-muted-foreground">
        Stored in this browser. The key is sent only to the model endpoint you
        set — never written into an audit.
      </p>
      <div className="mt-3 grid gap-2">
        <Field
          id="ai-key"
          label="API key"
          type="password"
          autoComplete="off"
          placeholder="sk-…"
          value={settings.apiKey}
          disabled={!ready}
          onChange={(value) => update("apiKey", value)}
        />
        <Field
          id="ai-base"
          label="Base URL"
          type="url"
          placeholder={DEFAULT_AI.baseUrl}
          value={settings.baseUrl}
          disabled={!ready}
          onChange={(value) => update("baseUrl", value)}
        />
        <Field
          id="ai-model"
          label="Model"
          type="text"
          placeholder={DEFAULT_AI.model}
          value={settings.model}
          disabled={!ready}
          onChange={(value) => update("model", value)}
        />
      </div>
    </div>
  );
}

function Field({
  id,
  label,
  type,
  value,
  placeholder,
  disabled,
  autoComplete,
  onChange,
}: {
  id: string;
  label: string;
  type: string;
  value: string;
  placeholder: string;
  disabled: boolean;
  autoComplete?: string;
  onChange: (value: string) => void;
}) {
  return (
    <label htmlFor={id} className="grid gap-1">
      <span className="text-[12px] text-muted-foreground">{label}</span>
      <input
        id={id}
        type={type}
        autoComplete={autoComplete}
        placeholder={placeholder}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className="probe-input"
      />
    </label>
  );
}
