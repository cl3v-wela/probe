"use client";

import { useState } from "react";

export default function HarborSettingsPage() {
  const [message, setMessage] = useState<string | null>(null);

  return (
    <div className="max-w-lg">
      <h3 className="text-2xl font-semibold">Workspace</h3>
      <p className="mt-1 text-sm text-[#8a8378]">
        Notification and invoice defaults for this Harbor account.
      </p>
      <div className="mt-6 space-y-4">
        <label className="block text-sm">
          Reply-to address
          <input
            className="mt-1 block w-full rounded border border-[#ddd4c6] bg-white px-3 py-2"
            defaultValue="bills@harbor.example"
          />
        </label>
        <button
          type="button"
          className="rounded-md bg-[#16332e] px-4 py-2 text-sm text-white"
          onClick={() => {
            setMessage("Saving");
            throw new Error(
              "TypeError: Cannot read properties of undefined (reading 'preferences')",
            );
          }}
        >
          Save changes
        </button>
        {message ? <p className="text-sm">{message}</p> : null}
      </div>
    </div>
  );
}
