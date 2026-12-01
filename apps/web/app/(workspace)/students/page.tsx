import { StudentsScreen } from "@/components/screens/student-screens";

// B5: one browser-tab title per page ("Students · REVALANCHE", template in app/layout.tsx)
export const metadata = { title: "Students" };

export default function StudentsPage() {
  return <StudentsScreen />;
}
