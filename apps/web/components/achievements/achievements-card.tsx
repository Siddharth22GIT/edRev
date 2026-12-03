"use client";

import type { Badge } from "@edurev/types";
import { TabCard } from "@/components/ui/tab-card";
import { IconCheckCircle } from "@/components/ui/icons";
import { useResource } from "@/lib/use-resource";
import { BadgeMedal } from "./badge-medal";

/**
 * Achievement badges for one student. Private to the student and supervising staff: it shows what they have
 * earned and what is closest, never a ranking.
 */
export function AchievementsCard({ studentId, className }: { studentId: string; className?: string }) {
  const badges = useResource<Badge[]>(`/students/${studentId}/achievements`);
  const list = badges.data ?? [];
  const earned = list.filter((b) => b.earned);
  // The three unearned badges nearest to done
  const next = list
    .filter((b) => !b.earned && b.progress)
    .sort((a, b) => b.progress!.current / b.progress!.target - a.progress!.current / a.progress!.target)
    .slice(0, 3);

  return (
    <TabCard
      className={className}
      count={earned.length || undefined}
      empty={Boolean(badges.data) && earned.length === 0 && next.length === 0}
      emptyText="Badges appear here as you train, deliver and build your profile."
      error={badges.error}
      href="/portfolio"
      icon={<IconCheckCircle size={13} />}
      loading={badges.loading}
      onRetry={badges.retry}
      title="Achievements"
      viewAllLabel="My portfolio"
    >
      <div className="space-y-4">
        {earned.length > 0 ? (
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
            {earned.slice(0, 8).map((b) => (
              <BadgeMedal badge={b} key={b.id} />
            ))}
          </div>
        ) : (
          <p className="text-xs text-brand-text-muted">No badges yet. Pick one below to start.</p>
        )}
        {next.length > 0 && (
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-brand-text-muted">Closest to earning</p>
            <div className="mt-2 space-y-2.5">
              {next.map((b) => (
                <BadgeMedal badge={b} key={b.id} size="sm" />
              ))}
            </div>
          </div>
        )}
      </div>
    </TabCard>
  );
}
