import { DesktopPlanBanner } from "@/components/desktop-plan-banner";
import { RecentPlans } from "@/components/recent-plans";
import { Screen } from "@/components/shell/screen";

export default function DesktopPlanScreen() {
  return (
    <Screen title="Desktop plan" banner={<DesktopPlanBanner />}>
      <RecentPlans />
    </Screen>
  );
}
