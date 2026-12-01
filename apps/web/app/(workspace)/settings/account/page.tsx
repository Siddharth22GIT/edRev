import { AccountSettingsScreen } from "@/components/screens/settings/account-settings-screen";

// B5: one browser-tab title per page ("Account settings · REVALANCHE", template in app/layout.tsx)
export const metadata = { title: "Account settings" };

export default function AccountSettingsPage() {
  return <AccountSettingsScreen />;
}
