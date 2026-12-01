import { MessagesScreen } from "@/components/screens/messages/messages-screen";

// B5: one browser-tab title per page ("Messages · REVALANCHE", template in app/layout.tsx)
export const metadata = { title: "Messages" };

export default function MessagesPage() {
  return <MessagesScreen />;
}
