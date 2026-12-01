"use client";

import { useEffect } from "react";
import Link from "next/link";
import { StatusPage, statusPrimary, statusSecondary } from "@/components/ui/status-page";

// B4: when a page crashes, show a branded message with "Try again" instead of the framework's error screen.
// The technical details go to the browser console only (never on screen).
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <StatusPage
      actions={
        <>
          <button className={statusPrimary} onClick={reset} type="button">
            Try again
          </button>
          <Link className={statusSecondary} href="/dashboard">
            Go to my dashboard
          </Link>
        </>
      }
      code={error.digest ? `Ref ${error.digest}` : undefined}
      title="Something went wrong on this page"
    >
      Your data is safe. Try again, and if it keeps happening, tell your cell coordinator what you were doing{error.digest ? " and quote the reference above" : ""}.
    </StatusPage>
  );
}
