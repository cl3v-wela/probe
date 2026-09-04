"use client";

// Planted defect: Save takes the user to a route whose client code throws.
// The throw happens in the browser (not at build time) so the page can be
// statically exported; Probe still sees the uncaught exception and the
// "Application error" boundary.
export default function HarborCrashPage() {
  if (typeof window !== "undefined") {
    throw new Error(
      "TypeError: Cannot read properties of undefined (reading 'preferences')",
    );
  }
  return (
    <div className="max-w-lg">
      <h3 className="text-2xl font-semibold">Saving workspace…</h3>
    </div>
  );
}
