"use client";

import Link from "next/link";
import { TIER_INFO, type Portfolio } from "@edurev/types";
import { BadgeMedal } from "@/components/achievements/badge-medal";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { TierBadge } from "@/components/ui/tier-badge";
import { useAuth } from "@/lib/auth-context";
import { formatDate } from "@/lib/format";
import { useResource } from "@/lib/use-resource";

/** /portfolio: the signed-in student's own portfolio. */
export function MyPortfolioScreen() {
  const { user } = useAuth();
  if (!user?.studentId) {
    return <EmptyState description="Portfolios belong to students. Open a student from the Students page to see theirs." title="No portfolio for this account" />;
  }
  return <PortfolioScreen studentId={user.studentId} />;
}

/**
 * A student's portfolio: verified deliveries, skills, links and badges. It never shows money, CGPA, phone or
 * email. "Save as PDF" uses the browser's print dialog (the shell and buttons are hidden when printing).
 */
export function PortfolioScreen({ studentId }: { studentId: string }) {
  const res = useResource<Portfolio>(`/students/${studentId}/portfolio`);

  if (res.loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (res.error || !res.data) {
    return (
      <EmptyState
        action={
          <Button onClick={res.retry} variant="secondary">
            Try again
          </Button>
        }
        description={res.error ?? "We couldn't load this portfolio."}
        title="Portfolio unavailable"
      />
    );
  }

  const { student, stats, deliveries, badges } = res.data;
  const earned = badges.filter((b) => b.earned);
  const links = student.links.filter((l) => /^https?:\/\//i.test(l.url));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <p className="text-xs text-brand-text-muted">Only verified facts appear here: no earnings, CGPA or contact details.</p>
        <Button className="text-xs" onClick={() => window.print()} variant="secondary">
          Save as PDF / Print
        </Button>
      </div>

      <Card className="overflow-hidden">
        <div className="h-20 bg-gradient-to-r from-[#30343B] via-[#2B3F58] to-[#204D7D]" />
        <div className="px-6 pb-6">
          {/* Only the photo overlaps the banner; the name starts below its edge so it is readable in light and dark */}
          <div className="flex flex-wrap items-start gap-4">
            <div className="-mt-10 shrink-0">
              <Avatar initials={student.initials} name={student.name} photoUrl={student.photoUrl} ring size={80} />
            </div>
            <div className="min-w-0 pt-3">
              <h1 className="text-2xl font-extrabold tracking-tight text-brand-text">{student.name}</h1>
              <p className="text-sm text-brand-text-muted">
                {student.course} · {student.program} · Year {student.year}
              </p>
            </div>
            <div className="pt-3 sm:ml-auto">
              <TierBadge tier={student.tier} />
            </div>
          </div>
          {student.bio && <p className="mt-4 max-w-3xl text-sm leading-relaxed text-brand-text">{student.bio}</p>}
          {links.length > 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              {links.map((link) => (
                <a
                  className="inline-flex items-center gap-1 rounded-lg bg-brand-orange-light px-3 py-1.5 text-xs font-bold text-brand-text ring-1 ring-brand-orange-border transition hover:ring-brand-orange"
                  href={link.url}
                  key={link.url}
                  rel="noopener noreferrer nofollow"
                  target="_blank"
                >
                  {link.label} ↗
                </a>
              ))}
            </div>
          )}
        </div>
      </Card>

      <div className="grid grid-cols-3 gap-4">
        <Stat label="Deliveries confirmed" value={String(stats.deliveriesConfirmed)} />
        <Stat label="Delivered on time" value={stats.deliveriesConfirmed ? `${stats.onTimeRate}%` : "–"} />
        <Stat label="Training confirmed" value={String(stats.trainingConfirmed)} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card className="p-6">
          <h2 className="font-bold text-brand-text">Delivered work</h2>
          {deliveries.length === 0 ? (
            <p className="mt-3 text-sm text-brand-text-muted">No confirmed deliveries yet. They appear here once staff confirm completed client work.</p>
          ) : (
            <ul className="mt-4 divide-y divide-[#E6E6E6]">
              {deliveries.map((d, i) => (
                <li className="py-3" key={`${d.title}-${i}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold text-brand-text">{d.title}</p>
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${d.onTime ? "bg-emerald-50 text-emerald-800" : "bg-brand-orange-light text-brand-orange-dark"}`}>
                      {d.onTime ? "On time" : "Delivered late"}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-brand-text-muted">
                    {[d.client, d.category, d.deliveredAt ? formatDate(d.deliveredAt) : null].filter(Boolean).join(" · ")}
                  </p>
                  {d.skills.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {d.skills.map((s) => (
                        <span className="rounded-md bg-brand-blue-light px-2 py-0.5 text-[11px] font-semibold text-brand-blue-dark" key={s}>
                          {s}
                        </span>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="space-y-6">
          <Card className="p-6">
            <h2 className="font-bold text-brand-text">Skills</h2>
            {student.skills.length === 0 ? (
              <p className="mt-3 text-sm text-brand-text-muted">No skills listed yet.</p>
            ) : (
              <div className="mt-3 flex flex-wrap gap-2">
                {student.skills.map((s) => (
                  <span className="rounded-full bg-brand-blue-light px-3 py-1 text-xs font-bold text-brand-blue-dark ring-1 ring-brand-blue-border" key={s}>
                    {s}
                  </span>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-6">
            <h2 className="font-bold text-brand-text">
              Achievements <span className="nums text-sm font-semibold text-brand-text-muted">{earned.length} of {badges.length}</span>
            </h2>
            <div className="mt-4 grid grid-cols-3 gap-3">
              {badges.map((b) => (
                <BadgeMedal badge={b} key={b.id} />
              ))}
            </div>
          </Card>
        </div>
      </div>

      <p className="text-center text-[11px] text-brand-text-light">
        REVALANCHE portfolio · {TIER_INFO[student.tier].name} tier · generated {formatDate(new Date().toISOString())}
      </p>
      <p className="text-center text-xs print:hidden">
        <Link className="font-bold text-brand-orange-dark hover:underline" href="/profile">
          Edit bio, skills and links on my profile →
        </Link>
      </p>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card className="p-4 text-center">
      <p className="num text-2xl font-extrabold text-brand-text">{value}</p>
      <p className="mt-1 text-[11px] font-semibold text-brand-text-muted">{label}</p>
    </Card>
  );
}
