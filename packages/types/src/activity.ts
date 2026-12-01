// E1 (docs/modules/activity-log.md): one record per sensitive action, so the institution can always answer
// "who changed this, when, and why". Summaries never include money amounts (earnings stay private).

export const ACTIVITY_ACTIONS = [
  "TIER_CHANGED",
  "TIER_SUGGESTION_APPROVED",
  "TIER_SUGGESTION_DISMISSED",
  "SAFEGUARD_OVERRIDDEN",
  "SAFEGUARD_OVERRIDE_REVOKED",
  "ACADEMIC_RECORD_UPDATED",
  "EARNING_VERIFIED",
  "EARNING_REJECTED",
  "EARNING_REOPENED",
  "WORK_ALLOCATED",
  "WORK_REASSIGNED",
  "OPPORTUNITY_UPDATED",
  "OPPORTUNITY_CLOSED",
  "SIGNUP_APPROVED",
  "SIGNUP_REJECTED",
  "TRAINING_CONFIRMED",
  "SETTINGS_CHANGED",
  "SESSIONS_ENDED",
] as const;
export type ActivityAction = (typeof ACTIVITY_ACTIONS)[number];

export const ACTIVITY_LABELS: Record<ActivityAction, string> = {
  TIER_CHANGED: "Tier changed",
  TIER_SUGGESTION_APPROVED: "Tier suggestion approved",
  TIER_SUGGESTION_DISMISSED: "Tier suggestion dismissed",
  SAFEGUARD_OVERRIDDEN: "Safeguard overridden",
  SAFEGUARD_OVERRIDE_REVOKED: "Override revoked",
  ACADEMIC_RECORD_UPDATED: "Academic record updated",
  EARNING_VERIFIED: "Earning verified",
  EARNING_REJECTED: "Earning rejected",
  EARNING_REOPENED: "Earning reopened",
  WORK_ALLOCATED: "Work allocated",
  WORK_REASSIGNED: "Work reassigned",
  OPPORTUNITY_UPDATED: "Opportunity edited",
  OPPORTUNITY_CLOSED: "Opportunity closed",
  SIGNUP_APPROVED: "Sign-up approved",
  SIGNUP_REJECTED: "Sign-up rejected",
  TRAINING_CONFIRMED: "Training confirmed",
  SETTINGS_CHANGED: "Settings changed",
  SESSIONS_ENDED: "Signed out everywhere",
};

export interface ActivityEntry {
  id: string;
  at: string;
  action: ActivityAction;
  actorId: string;
  actorName: string;
  actorRole: string;
  /** One plain sentence, e.g. "Changed Rohan Patel's tier from TIER 2 to TIER 3". */
  summary: string;
  reason?: string;
  studentId?: string;
  targetType?: "student" | "opportunity" | "earning" | "signup" | "settings" | "user";
  targetId?: string;
  before?: string;
  after?: string;
}

export interface ActivityPage {
  entries: ActivityEntry[];
  /** Pass as `before` to load older entries; null when there are no more. */
  nextBefore: string | null;
}

/** E3 (docs/modules/notifications.md): one line in the notification centre: something waiting for the signed-in user. */
export interface NotificationItem {
  key: string;
  label: string;
  count: number;
  href: string;
  tone: "orange" | "blue" | "red" | "amber" | "violet";
}
