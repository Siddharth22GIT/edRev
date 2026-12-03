import { PortfolioScreen } from "@/components/screens/portfolio/portfolio-screen";

export const metadata = { title: "Student portfolio" };

// Staff with record access read any student's portfolio (the API also lets a student read their own)
export default async function StudentPortfolioPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PortfolioScreen studentId={id} />;
}
