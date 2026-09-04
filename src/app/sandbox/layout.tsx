import Link from "next/link";
import { BootErrors } from "./boot-errors";

export default function HarborLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-full bg-[#f6f3ee] text-[#1c2422]">
      <BootErrors />
      <script
        dangerouslySetInnerHTML={{
          __html: `console.error("Harbor API: GET /v1/tax-rates failed with 500");fetch("/sandbox/missing-data.json");`,
        }}
      />
      <header className="bg-[#16332e] text-[#e7efe8]">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
          <Link href="/sandbox" className="flex items-center gap-2 font-medium">
            {/* broken logo, missing alt — planted defect */}
            {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- planted a11y defect for Probe */}
            <img src="/sandbox/harbor-mark.png" width={28} height={28} />
            Harbor
          </Link>
          <nav className="flex items-center gap-5 text-sm">
            <Link href="/sandbox" className="inline-flex min-h-8 items-center">
              Invoices
            </Link>
            <Link
              href="/sandbox/checkout"
              className="inline-flex min-h-8 items-center"
            >
              New invoice
            </Link>
            <Link
              href="/sandbox/reports"
              className="inline-flex min-h-8 items-center"
            >
              Monthly reports
            </Link>
            <Link href="/sandbox/settings" className="text-[10px] leading-none">
              prefs
            </Link>
          </nav>
        </div>
      </header>
      <div className="mx-auto max-w-5xl px-4 py-8">{children}</div>
      <footer className="border-t border-[#ddd4c6] py-6 text-center text-xs text-[#b9b1a6]">
        Harbor demo — planted defects for Probe. Not a real billing product.
      </footer>
    </div>
  );
}
