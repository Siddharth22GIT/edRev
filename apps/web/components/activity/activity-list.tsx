"use client";

import { ACTIVITY_LABELS, type ActivityAction, type ActivityEntry } from "@edurev/types";
import { Badge } from "@/components/ui/badge";
import { formatDate, timeAgo } from "@/lib/format";

// E1 (docs/modules/activity-log.md): one row per action: what, who, when and why.

const TONE: Partial<Record<ActivityAction, "orange" | "blue" | "green" | "amber" | "red" | "slate" | "violet">> = {
  TIER_CHANGED: "violet",
  TIER_SUGGESTION_APPROVED: "violet",
  TIER_SUGGESTION_DISMISSED: "slate",
  SAFEGUARD_OVERRIDDEN: "amber",
  SAFEGUARD_OVERRIDE_REVOKED: "slate",
  ACADEMIC_RECORD_UPDATED: "blue",
  EARNING_VERIFIED: "green",
  EARNING_REJECTED: "red",
  EARNING_REOPENED: "amber",
  WORK_ALLOCATED: "orange",
  WORK_REASSIGNED: "orange",
  OPPORTUNITY_CLOSED: "slate",
  SIGNUP_APPROVED: "green",
  SIGNUP_REJECTED: "red",
  TRAINING_CONFIRMED: "green",
  SETTINGS_CHANGED: "blue",
};

export function ActivityList({ entries, compact = false }: { entries: ActivityEntry[]; compact?: boolean }) {
  if (entries.length === 0) return <p className="p-6 text-center text-sm text-brand-text-muted">Nothing recorded yet.</p>;
  return (
    <ol className="divide-y divide-brand-border">
      {entries.map((e) => (
        <li className={`flex flex-col gap-1 ${compact ? "px-4 py-3" : "px-5 py-4"} sm:flex-row sm:items-start sm:gap-4`} key={e.id}>
          <div className="shrink-0 sm:w-44">
            <Badge tone={TONE[e.action] ?? "slate"}>{ACTIVITY_LABELS[e.action] ?? e.action}</Badge>
            <p className="mt-1 text-[11px] text-brand-text-muted" title={formatDate(e.at)}>
              {timeAgo(e.at)}
            </p>
          </div>
          <div className="min-w-0 flex-1">
            <p className="break-words text-sm text-brand-text">{e.summary}</p>
            {e.reason && <p className="mt-0.5 break-words text-xs text-brand-text-muted">Reason: {e.reason}</p>}
            <p className="mt-0.5 text-[11px] text-brand-text-muted">
              by <span className="font-semibold text-brand-text">{e.actorName}</span>
              {e.actorRole !== "SYSTEM" ? ` · ${e.actorRole.replace(/_/g, " ").toLowerCase()}` : ""}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}
