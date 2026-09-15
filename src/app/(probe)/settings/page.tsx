import { AiSettings } from "@/components/shell/ai-settings";
import { DataSettings } from "@/components/shell/data-settings";
import { LicenseSettings } from "@/components/shell/license-settings";
import { OperatorSettings } from "@/components/shell/operator-settings";
import { ThemePicker } from "@/components/shell/theme-picker";
import { Screen } from "@/components/shell/screen";

export default function SettingsScreen() {
  return (
    <Screen title="Settings">
      <ThemePicker />
      <OperatorSettings />
      <AiSettings />
      <DataSettings />
      <LicenseSettings />
    </Screen>
  );
}
