import Link from "next/link";
import { StatusPage, statusPrimary, statusSecondary } from "@/components/ui/status-page";

// B4: a branded 404 instead of the framework's default black page
export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <StatusPage
      actions={
        <>
          <Link className={statusPrimary} href="/dashboard">
            Go to my dashboard
          </Link>
          <Link className={statusSecondary} href="/opportunities">
            Browse opportunities
          </Link>
        </>
      }
      code="404"
      title="We couldn't find that page"
    >
      The link may be old or mistyped. Everything you need is one step away from your dashboard.
    </StatusPage>
  );
}
