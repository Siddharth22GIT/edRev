import type { Role } from "./index";

// Single source of truth for "which roles may do what".
// The API enforces these lists and the web app uses the same lists to decide which controls to show.

export const ALL_ROLES: readonly Role[] = [
  "STUDENT",
  "BID_DESK_ANALYST",
  "PROPOSAL_EDITOR",
  "GUILD_LEAD",
  "CELL_COORDINATOR",
  "FACULTY_DIRECTOR",
  "PLACEMENT_OFFICE",
  "DEAN",
  "ADMINISTRATOR",
];

/** Every institutional (non-student) role. */
export const STAFF_ROLES: readonly Role[] = ALL_ROLES.filter((role) => role !== "STUDENT");

export const PERMISSIONS = {
  /** Publish a new client opportunity. */
  OPPORTUNITY_CREATE: ["BID_DESK_ANALYST", "CELL_COORDINATOR", "ADMINISTRATOR"],
  /** Allocate an opportunity to a bidding student. */
  OPPORTUNITY_ALLOCATE: ["BID_DESK_ANALYST", "CELL_COORDINATOR", "ADMINISTRATOR"],
  /** E1b: move allocated (not yet delivered) work to a different student, with a recorded reason. */
  ALLOCATION_REASSIGN: ["CELL_COORDINATOR", "ADMINISTRATOR"],
  /** D7: allocate work to a student who didn't bid (with a recorded reason). Everyone else allocates only to bidders. */
  ALLOCATION_DIRECT_ASSIGN: ["ADMINISTRATOR"],
  /** Submit a bid (always as the authenticated student). */
  BID_SUBMIT: ["STUDENT"],
  /** See every bid on an opportunity and its proposal document. Students only see their own bid. */
  BID_REVIEW: STAFF_ROLES,
  /** View any student's profile, readiness, academic snapshot, safeguards and hours. Students only see their own. */
  STUDENT_RECORDS_VIEW: STAFF_ROLES,
  /** Update another student's training modules and log hours on their behalf. Students may do this for themselves. */
  STUDENT_SUPERVISE: ["GUILD_LEAD", "CELL_COORDINATOR", "FACULTY_DIRECTOR", "ADMINISTRATOR"],
  /** Change a student's official tier. */
  TIER_UPDATE: ["ADMINISTRATOR"],
  /** Override the weekly hour cap for a student. */
  HOUR_CAP_OVERRIDE: ["FACULTY_DIRECTOR", "CELL_COORDINATOR", "ADMINISTRATOR"],
  /** Submit an earnings record (always as the authenticated student). */
  EARNINGS_SUBMIT: ["STUDENT"],
  /** View earnings across all students. Students only see their own. */
  EARNINGS_VIEW_ALL: ["FACULTY_DIRECTOR", "CELL_COORDINATOR", "ADMINISTRATOR", "DEAN", "PLACEMENT_OFFICE"],
  /** Verify or reject a pending earnings record. */
  EARNINGS_VERIFY: ["FACULTY_DIRECTOR", "CELL_COORDINATOR", "ADMINISTRATOR", "DEAN"],
  /** Edit any student's profile details and photo. Students may always edit their own. */
  PROFILE_EDIT_ANY: ["ADMINISTRATOR"],
  /** Record a student's official CGPA (the academic record that safeguards and tier rules use). */
  ACADEMIC_RECORD_MANAGE: ["FACULTY_DIRECTOR", "ADMINISTRATOR"],
  /** Approve or reject student self sign-ups. */
  SIGNUP_REVIEW: ["CELL_COORDINATOR", "ADMINISTRATOR"],
  /** Start messages to students (selected students, a tier or a program). Students can only reply. */
  MESSAGE_SEND: ["GUILD_LEAD", "CELL_COORDINATOR", "FACULTY_DIRECTOR", "DEAN", "ADMINISTRATOR"],
  /** Send an announcement to every student. */
  MESSAGE_BROADCAST_ALL: ["CELL_COORDINATOR", "ADMINISTRATOR"],
  /** Change institution-wide settings (organisation name, notification email, timezone, digest). */
  SETTINGS_MANAGE: ["ADMINISTRATOR"],
  /** Programme analytics and dashboard metrics. Institutional reporting, not student-facing. */
  ANALYTICS_VIEW: STAFF_ROLES,
  /** Create a proposal. Students are always recorded as the author. */
  PROPOSAL_CREATE: ALL_ROLES,

  /* ---- Phase 4: safeguards, hours and SLA (docs/modules/safeguards.md, docs/modules/sla-and-delivery.md) ---- */
  /** Work on one's own allocated project: kick off, milestones, submit, extension request, hand back, timer, check-in. */
  PROJECT_WORK: ["STUDENT"],
  /** G6: a blocked student asks for help with a safeguard rule (opens a private thread with the right staff). */
  HELP_REQUEST: ["STUDENT"],
  /** G5: override a soft safeguard rule for one student, with a reason and an expiry. Hard rules can't be overridden. */
  SAFEGUARD_OVERRIDE: ["FACULTY_DIRECTOR", "CELL_COORDINATOR", "ADMINISTRATOR"],
  /** G4: add or remove exam blackouts. */
  BLACKOUT_MANAGE: ["FACULTY_DIRECTOR", "ADMINISTRATOR"],
  /** G10: decide extensions, pause/resume or cancel allocated work, and allow a third revision. */
  SLA_MANAGE: ["CELL_COORDINATOR", "ADMINISTRATOR"],
  /** G12: the SLA board and "At-risk projects" card. */
  SLA_BOARD_VIEW: ["BID_DESK_ANALYST", "GUILD_LEAD", "CELL_COORDINATOR", "FACULTY_DIRECTOR", "DEAN", "ADMINISTRATOR"],
  /** Answer and resolve students' "Request help" questions about a block. */
  HELP_RESOLVE: ["GUILD_LEAD", "CELL_COORDINATOR", "FACULTY_DIRECTOR", "ADMINISTRATOR"],

  /* ---- E1: activity log (docs/modules/activity-log.md) ---- */
  /** The institution-wide activity log: who changed what, when and why (tiers, overrides, CGPA, decisions, settings). */
  ACTIVITY_VIEW: ["DEAN", "ADMINISTRATOR"],
} satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role | null | undefined, permission: Permission): boolean {
  return Boolean(role) && (PERMISSIONS[permission] as readonly Role[]).includes(role as Role);
}
