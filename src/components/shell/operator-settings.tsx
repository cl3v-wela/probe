"use client";

import { useEffect, useState } from "react";
import { ProbeField, ProbeSettingsSection } from "@/components/probe-form";
import { readOperatorName, writeOperatorName } from "@/lib/operator";

export function OperatorSettings() {
  const [name, setName] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setName(readOperatorName());
    setReady(true);
  }, []);

  return (
    <ProbeSettingsSection
      title="Report"
      description="This name is written as Prepared by and Executed by on exports."
    >
      <ProbeField label="Current user" htmlFor="operator-name">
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
    </ProbeSettingsSection>
  );
}
