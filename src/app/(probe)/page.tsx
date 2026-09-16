import { RecentAudits } from "@/components/recent-audits";
import { Screen } from "@/components/shell/screen";
import { WebAuditForm } from "@/components/web-audit-form";

export default function WebAuditScreen() {
  return (
    <Screen
      title="Web audit"
      description="Point Probe at a URL. It crawls pages, runs your script, and reports what broke."
      banner={<WebAuditForm />}
    >
      <RecentAudits />
    </Screen>
  );
}
