import Link from "next/link";

export function AppHeader() {
  return (
    <header className="border-b border-[var(--rule)] bg-[var(--paper)]/90 backdrop-blur">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="grid size-7 place-items-center rounded-sm bg-[var(--seal)] text-[11px] font-semibold tracking-[0.14em] text-[var(--paper)]">
            P
          </span>
          <span className="font-heading text-lg tracking-tight">Probe</span>
        </Link>
        <nav className="flex items-center gap-5 text-sm">
          <Link href="/#web" className="text-foreground/70 hover:text-foreground">
            Web audit
          </Link>
          <Link href="/plans" className="text-foreground/70 hover:text-foreground">
            Desktop plan
          </Link>
          <Link
            href="/sandbox"
            className="text-foreground/70 hover:text-foreground"
          >
            Demo product
          </Link>
        </nav>
      </div>
    </header>
  );
}
