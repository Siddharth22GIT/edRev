import { OpportunityDetailScreen } from "@/components/screens/opportunity-screens";

// B5: one browser-tab title per page ("Opportunity · REVALANCHE", template in app/layout.tsx)
export const metadata = { title: "Opportunity" };

export default async function OpportunityDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <OpportunityDetailScreen id={id} />;
}
