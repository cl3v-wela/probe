"use client";

import { useEffect, useState } from "react";
import { readOperatorName, writeOperatorName } from "@/lib/operator";

export function OperatorSettings() {
  const [name, setName] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setName(readOperatorName());
    setReady(true);
  }, []);

  return (
    <div className="border-t border-[var(--rule)] px-3 py-3">
      <h2 className="text-[11px] font-medium tracking-[0.06em] text-muted-foreground uppercase">
        Report
      </h2>
      <p className="mt-1 text-[12px] text-muted-foreground">
        This name is written as Prepared by and Executed by on exports.
      </p>
      <label htmlFor="operator-name" className="mt-3 grid gap-1">
        <span className="text-[12px] text-muted-foreground">Current user</span>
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
          className="probe-input"
        />
      </label>
    </div>
  );
}
