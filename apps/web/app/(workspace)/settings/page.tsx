import { SettingsScreen } from "@/components/screens/operations-screens";

// B5: one browser-tab title per page ("Institutional settings · REVALANCHE", template in app/layout.tsx)
export const metadata = { title: "Institutional settings" };

export default function SettingsPage() {
  return <SettingsScreen />;
}
