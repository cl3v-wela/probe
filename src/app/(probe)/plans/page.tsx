import { DesktopPlanBanner } from "@/components/desktop-plan-banner";
import { RecentPlans } from "@/components/recent-plans";
import { Screen } from "@/components/shell/screen";

export default function DesktopPlanScreen() {
  return (
    <Screen
      title="Desktop"
      description="Inspect Electron and webview apps with a script, or draft a manual playbook for native binaries."
      banner={<DesktopPlanBanner />}
    >
      <RecentPlans />
    </Screen>
  );
}
