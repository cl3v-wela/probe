"use client";

import { useRouter } from "next/navigation";

export function NewInvoiceControl() {
  const router = useRouter();
  return (
    <div
      data-clickable="true"
      className="cursor-pointer rounded-md bg-[#16332e] px-3 py-2 text-sm text-white"
      onClick={() => router.push("/sandbox/checkout")}
    >
      New invoice
    </div>
  );
}
