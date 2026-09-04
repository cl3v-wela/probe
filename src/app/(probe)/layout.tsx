import { Suspense } from "react";
import { DesktopBehaviors } from "@/components/shell/desktop-behaviors";
import { Sidebar } from "@/components/shell/sidebar";
import { ThemeProvider } from "@/components/shell/theme-provider";
import { ToastHost } from "@/components/shell/toast";
import { TitleBar } from "@/components/shell/title-bar";
import { IS_TAURI } from "@/lib/backend";

/**
 * The Probe workspace: a fixed-height window split into title bar (desktop
 * build only), sidebar, and a screen. The Harbor demo under /sandbox lives
 * outside this group on purpose — it has to stay an ordinary web page so the
 * crawler has something realistic to inspect.
 */
export default function ProbeShellLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ThemeProvider>
      <ToastHost>
        {IS_TAURI ? <TitleBar /> : null}
        <DesktopBehaviors />
        <div className="flex min-h-0 flex-1">
          <Suspense
            fallback={
              <aside className="w-56 shrink-0 border-r border-sidebar-border bg-sidebar" />
            }
          >
            <Sidebar />
          </Suspense>
          <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
            {children}
          </main>
        </div>
      </ToastHost>
    </ThemeProvider>
  );
}
