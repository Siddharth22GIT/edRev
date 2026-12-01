import { MyProfileScreen } from "@/components/screens/profile/my-profile-screen";

// B5: one browser-tab title per page ("My profile · REVALANCHE", template in app/layout.tsx)
export const metadata = { title: "My profile" };

export default function ProfilePage() {
  return <MyProfileScreen />;
}
