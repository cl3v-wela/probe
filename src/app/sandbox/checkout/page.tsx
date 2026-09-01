"use client";

import { useState } from "react";

export default function HarborCheckoutPage() {
  const [sent, setSent] = useState(false);

  if (sent) {
    return (
      <div className="rounded-lg border border-[#cde3d0] bg-[#f3faf4] p-6">
        <h3 className="text-xl font-semibold">Invoice sent</h3>
        <p className="mt-2 text-sm">
          Harbor emailed the client and marked the invoice as payable.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-lg">
      <h3 className="text-2xl font-semibold">Create invoice</h3>
      <p className="mt-1 text-sm text-[#8a8378]">Bill a client and send it now.</p>
      <form
        className="mt-6 space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          setSent(true);
        }}
      >
        <div>
          <span className="text-sm">Client email</span>
          <input
            id="customer"
            type="email"
            className="mt-1 block w-full rounded border border-[#ddd4c6] bg-white px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label htmlFor="amount" className="text-sm">
            Amount
          </label>
          <input
            id="customer"
            name="amount"
            className="mt-1 block w-full rounded border border-[#ddd4c6] bg-white px-3 py-2 text-sm"
          />
        </div>
        <div>
          <label htmlFor="memo" className="text-sm">
            Memo
          </label>
          <textarea
            id="memo"
            className="mt-1 block w-full rounded border border-[#ddd4c6] bg-white px-3 py-2 text-sm"
            rows={3}
          />
        </div>
        <div className="flex items-center gap-3">
          <button
            type="submit"
            className="rounded-md bg-[#16332e] px-4 py-2 text-sm text-white"
          >
            Send invoice
          </button>
          <button type="button" className="px-2 py-1 text-transparent">
            {" "}
          </button>
        </div>
      </form>
    </div>
  );
}
