import { DesktopPlanForm } from "@/components/desktop-plan-form";
import { RecentPlans } from "@/components/recent-plans";
import { Screen } from "@/components/shell/screen";

export default function DesktopPlanScreen() {
  return (
    <Screen title="Desktop plan" banner={<DesktopPlanForm />}>
      <RecentPlans />
    </Screen>
  );
}
