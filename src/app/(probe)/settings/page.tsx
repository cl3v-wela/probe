import { AiSettings } from "@/components/shell/ai-settings";
import { ThemePicker } from "@/components/shell/theme-picker";
import { Screen } from "@/components/shell/screen";

export default function SettingsScreen() {
  return (
    <Screen title="Settings">
      <ThemePicker />
      <AiSettings />
    </Screen>
  );
}
