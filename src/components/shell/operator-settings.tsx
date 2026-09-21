"use client";

import { useEffect, useState } from "react";
import { ProbeField, ProbeSettingsItem } from "@/components/probe-form";
import { readOperatorName, writeOperatorName } from "@/lib/operator";

export function OperatorSettings() {
  const [name, setName] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setName(readOperatorName());
    setReady(true);
  }, []);

  return (
    <ProbeSettingsItem
      title="Report"
      description="Required before you can export. Written as Prepared by and Executed by on the report."
    >
      <ProbeField label="Your name" htmlFor="operator-name">
        <input
          id="operator-name"
          type="text"
          autoComplete="name"
          placeholder="Your name"
          value={name}
          disabled={!ready}
          onChange={(event) => {
            const next = event.target.value;
            setName(next);
            writeOperatorName(next);
          }}
          className="probe-input sm:max-w-md"
        />
      </ProbeField>
    </ProbeSettingsItem>
  );
}
