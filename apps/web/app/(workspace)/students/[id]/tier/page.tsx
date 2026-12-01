import { StudentTierScreen } from "@/components/screens/student-screens";

// B5: one browser-tab title per page ("Student tier · REVALANCHE", template in app/layout.tsx)
export const metadata = { title: "Student tier" };

export default async function StudentTierPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <StudentTierScreen id={id} />;
}
