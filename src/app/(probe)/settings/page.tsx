import { SettingsPanel } from "@/components/shell/settings-panel";
import { Screen } from "@/components/shell/screen";

export default function SettingsScreen() {
  return (
    <Screen title="Settings" description="Preferences for this copy of Probe.">
      <SettingsPanel />
    </Screen>
  );
}
