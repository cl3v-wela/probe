import { Suspense } from "react";
import { DesktopBehaviors } from "@/components/shell/desktop-behaviors";
import { LicenseGate } from "@/components/shell/license-gate";
import { ProbeRecordsProvider } from "@/components/shell/probe-records";
import { Sidebar } from "@/components/shell/sidebar";
import { ThemeProvider } from "@/components/shell/theme-provider";
import { ToastHost } from "@/components/shell/toast";
import { TitleBar } from "@/components/shell/title-bar";
import { IS_TAURI } from "@/lib/backend";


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
        <LicenseGate>
          <ProbeRecordsProvider>
            <div className="flex min-h-0 flex-1">
              <Suspense
                fallback={
                  <aside className="w-56 shrink-0 border-r border-sidebar-border bg-sidebar" />
                }
              >
                <Sidebar />
              </Suspense>
              <main className="relative isolate z-0 flex min-w-0 flex-1 flex-col overflow-hidden">
                {children}
              </main>
            </div>
          </ProbeRecordsProvider>
        </LicenseGate>
      </ToastHost>
    </ThemeProvider>
  );
}
