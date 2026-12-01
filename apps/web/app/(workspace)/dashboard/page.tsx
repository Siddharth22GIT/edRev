import { DashboardOverview } from "@/components/screens/dashboard-overview";

// B5: one browser-tab title per page ("Dashboard · REVALANCHE", template in app/layout.tsx)
export const metadata = { title: "Dashboard" };

export default function DashboardPage() {
  return <DashboardOverview />;
}
