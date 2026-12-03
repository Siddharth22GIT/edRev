import { MyPortfolioScreen } from "@/components/screens/portfolio/portfolio-screen";

// One browser-tab title per page ("My portfolio · REVALANCHE", template in app/layout.tsx)
export const metadata = { title: "My portfolio" };

export default function PortfolioPage() {
  return <MyPortfolioScreen />;
}
