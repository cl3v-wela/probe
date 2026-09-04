import { RecentAudits } from "@/components/recent-audits";
import { Screen } from "@/components/shell/screen";
import { WebAuditForm } from "@/components/web-audit-form";

export default function WebAuditScreen() {
  return (
    <Screen title="Web audit" banner={<WebAuditForm />}>
      <RecentAudits />
    </Screen>
  );
}
