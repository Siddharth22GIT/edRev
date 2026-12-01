import { OpportunitiesScreen } from "@/components/screens/opportunity-screens";

// B5: one browser-tab title per page ("Opportunities · REVALANCHE", template in app/layout.tsx)
export const metadata = { title: "Opportunities" };

export default function OpportunitiesPage() {
  return <OpportunitiesScreen />;
}
