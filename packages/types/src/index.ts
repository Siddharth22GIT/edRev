import type { AllocationSlaFields } from "./sla";
import type { SafeguardLimits, SafeguardRuleId, SafeguardRuleResult, WeeklyHoursSummary } from "./safeguards";

export type Role = "STUDENT" | "BID_DESK_ANALYST" | "PROPOSAL_EDITOR" | "GUILD_LEAD" | "CELL_COORDINATOR" | "FACULTY_DIRECTOR" | "PLACEMENT_OFFICE" | "DEAN" | "ADMINISTRATOR";
export type OpportunityStatus = "OPEN" | "UNDER_REVIEW" | "ALLOCATED" | "CLOSED";
export type StudentStatus = "ACTIVE" | "INACTIVE";
export type Tier = "TIER_1" | "TIER_2" | "TIER_3" | "TIER_4";
export type BidStatus = "SUBMITTED" | "SHORTLISTED" | "REJECTED" | "ALLOCATED" | "WITHDRAWN";
export type SlaStatus = "ACTIVE" | "AT_RISK" | "COMPLETED" | "OVERDUE" | "CANCELLED";
export type VerificationStatus = "PENDING" | "VERIFIED" | "REJECTED";
export type HourStatus = "NORMAL" | "WARNING" | "BLOCKED";
export type ComplianceStatus = "COMPLIANT" | "WARNING" | "NON_COMPLIANT";
export interface Opportunity { id: string; title: string; project: string; description: string; client: string; company: string; category: string; skills: string[]; budget: number; currency: string; deadline: string; status: OpportunityStatus; requiredTier: Tier; estimatedHours: number; numberOfBids: number; slaDeadline: string; matchScore: number; deliverables: string[]; updatedAt: string; allocatedStudentId?: string; /** E2: bidding closes at this moment when set (ISO date-time). Unset = open until allocated. */ bidsCloseAt?: string; /** C1: why, by whom and when staff closed it before allocation. */ closedReason?: string; closedBy?: string; closedAt?: string; }
export interface Student { id: string; name: string; email: string; avatarInitials: string; program: string; course: string; year: number; tier: Tier; status: StudentStatus; skills: string[]; trainingProgress: number; progress: number; cgpa: number; joinedAt: string; projectsCompleted: number; earnings: number; mentor: string; photoUrl?: string; bio?: string; phone?: string; location?: string; onboardingCompletedAt?: string; onboardingSkippedAt?: string; claimedCgpa?: number; interests?: string[]; goals?: string; availabilityHours?: number; portfolioLinks?: PortfolioLink[]; registrationNumber?: string; /** Sign-up details: `year` is recalculated from these every July (docs/modules/signup-details.md). */ admissionYear?: number; lateralEntry?: boolean; durationYears?: number; }
/** Fields a student may edit on their own profile. Tier, CGPA, earnings and identity are never editable here. */
export interface StudentProfileUpdate { bio?: string; phone?: string; location?: string; skills?: string[]; }
export interface TierSummary { studentId: string; currentTier: Tier; nextTier: Tier | null; progressToNextTier: number; requirements: { label: string; completed: boolean }[]; completedTraining: number; }
export interface TrainingModule { id: string; title: string; description: string; status: "COMPLETED" | "IN_PROGRESS" | "NOT_STARTED"; completionPercentage: number; /** A4: the student asked a mentor to confirm completion (the module counts only once confirmed). */ completionRequestedAt?: string; /** A4: the mentor who confirmed completion, and when. */ confirmedBy?: string; confirmedAt?: string; }
export interface Bid { /** B2: the bidder's name, added to staff responses. */ studentName?: string; id: string; opportunityId: string; studentId: string; proposedAmount: number; estimatedCompletionTime: string; message: string; relevantSkills: string; proposalPdfUrl?: string; proposalPdfName?: string; status: BidStatus; createdAt: string; /** E5: when the student last edited or withdrew the bid. */ editedAt?: string; withdrawnAt?: string; }
export interface Allocation extends AllocationSlaFields { opportunityId: string; studentId: string; allocatedBy: string; allocatedAt: string; status: "ALLOCATED" | "ACTIVE" | "COMPLETED" | "CANCELLED"; slaStartAt?: string; slaDeadline?: string; slaStatus?: SlaStatus; deliveredAt?: string; deliveryConfirmedBy?: string; onTime?: boolean; /** E1b: every change of student, oldest first. */ reassignments?: AllocationReassignment[]; /** D7: set when an Administrator assigned a student who didn't bid. */ directAssignmentReason?: string; }
/** E1b: one reassignment of allocated work to a different student (who, when and why). */
export interface AllocationReassignment { fromStudentId: string; toStudentId: string; by: string; at: string; reason: string; }
/** A student's delivery history: the evidence for the top tier. */
export interface DeliveryRecord { studentId: string; completed: number; onTime: number; onTimeRate: number; active: number; }


export interface EarningsEntry { id: string; studentId: string; platformName: string; projectTitle?: string; originalAmount: number; originalCurrency: string; exchangeRate: number; convertedAmount: number; convertedCurrency: string; earningDate: string; verificationStatus: VerificationStatus; evidence: string; screenshotUrl?: string; evidenceStatus: "AVAILABLE" | "MISSING"; createdAt: string; verifiedBy?: string; verifiedAt?: string; rejectionReason?: string; /** A2: the rate before a verifier corrected it. */ rateCorrectedFrom?: number; /** C6: every reopen of a decided earning (who, when, why, from which status). */ reopenHistory?: EarningReopen[]; /** B2: the student's name, added to staff lists (students only see their own). */ studentName?: string; /** E4: SHA-256 of the screenshot's bytes (to spot the same proof sent twice). */ screenshotHash?: string; /** E4: things the verifier should look at (never a decision by themselves). */ flags?: EarningFlag[]; }
export interface EarningFlag { type: "SAME_SCREENSHOT" | "UNUSUAL_AMOUNT"; detail: string; relatedIds?: string[]; }
export interface EarningReopen { at: string; by: string; reason: string; from: VerificationStatus; }
export interface EarningsSummary { studentId?: string; totalSubmitted: number; totalVerified: number; totalPending: number; totalRejected: number; count: number; verifiedCount: number; pendingCount: number; rejectedCount: number; currency: string; }
export interface PlatformAccount { id: string; studentId: string; platform: string; accountIdentifier: string; accountStatus: "ACTIVE" | "INACTIVE"; verificationStatus: VerificationStatus; }
export interface AcademicSnapshot { studentId: string; cgpa: number; requiredCgpa: number; cgpaStatus: "ELIGIBLE" | "RESTRICTED"; complianceStatus: ComplianceStatus; /** G3: attendance % (unset = not recorded, never counted as a pass). */ attendancePercent?: number; /** G3: active backlogs (failed courses not yet cleared). */ activeBacklogs?: number; complianceNote?: string; /** When a Faculty Director last recorded the official CGPA (records with a CGPA above 0 count as recorded too). */ cgpaRecordedAt?: string; complianceUpdatedBy?: string; complianceUpdatedAt?: string; }
export interface HourLog { studentId: string; period: string; allowedHours: number; loggedHours: number; remainingHours: number; status: HourStatus; overridden?: boolean; overrideReason?: string; overriddenBy?: string; overriddenAt?: string; }
export interface BlackoutPeriod { id: string; title: string; startDate: string; endDate: string; /** G4: only these programmes (empty/unset = everyone). */ programs?: string[]; /** G4: only these years of study (empty/unset = everyone). */ years?: number[]; createdBy?: string; }
export interface SafeguardCheck { studentId: string; tierEligible: boolean; cgpaEligible: boolean; hourEligible: boolean; blackoutEligible: boolean; complianceEligible: boolean; eligible: boolean; reasons: string[]; /** Phase 4: every rule with its outcome, what unlocks it and who can help (most important first). */ rules?: SafeguardRuleResult[]; /** Phase 4 (D10): this week's hours as the engine sees them. */ hours?: WeeklyHoursSummary; opportunityId?: string; checkedAt?: string; /** Warnings that never block (e.g. an exam inside the project dates). */ warnings?: string[]; }
export interface StudentReadinessSummary { student: Student; academic: AcademicSnapshot | null; training: { modules: TrainingModule[]; completedCount: number; totalCount: number; progressPercentage: number; }; hours: HourLog | null; blackoutActive: boolean; safeguardCheck: SafeguardCheck; }
export interface DashboardMetrics { activeStudents: number; opportunityPipeline: number; monthlyEarnings: number; completionRate: number; totalBids: number; allocations: number; verifiedEarnings: number; complianceRate: number; }
export interface AnalyticsSnapshot { placementRate: number; proposalWinRate: number; averageResponseHours: number | null; learnerSatisfaction: number | null; weeklyActivity: { label: string; value: number; date?: string }[]; studentsByTier: { tier: Tier; count: number }[]; /** B6: median hours from an earning being sent to being decided (null = none decided). */ medianVerifyHours?: number | null; /** B6: share of confirmed deliveries that were on time (null = none yet). */ onTimeDeliveryRate?: number | null; deliveriesConfirmed?: number; /** B6: earnings waiting for a decision right now. */ earningsWaiting?: number; /** B6: average live bids per opportunity that still takes bids. */ bidsPerOpenOpportunity?: number | null; }
export interface Proposal { id: string; title: string; studentName: string; opportunityId: string; author: string; status: "DRAFT" | "IN_REVIEW" | "APPROVED" | "SUBMITTED"; reviewStatus: "PENDING" | "APPROVED"; version: number; submittedAt: string | null; value: number; }
export interface Safeguard { id: string; name: string; description: string; status: "healthy" | "attention" | "blocked"; owner: string; lastCheckedAt: string; /** G7: the rule behind this card and how many active students it blocks / warns right now. */ rule?: SafeguardRuleId; hard?: boolean; blockedCount?: number; warnedCount?: number; checkedStudents?: number; }
export interface SettingsSummary { organizationName: string; notificationEmail: string; weeklyDigestEnabled: boolean; timezone: string; signupEnabled?: boolean; allowedSignupDomains?: string[]; /** G1: safeguard limits (defaults: DEFAULT_SAFEGUARD_LIMITS). */ safeguardLimits?: SafeguardLimits; /** Sign-up details: course → program list edited by an Administrator (default: DEFAULT_SIGNUP_CATALOG). */ signupCatalog?: SignupCatalog; /** A2: rupees per unit for each allowed currency (default: DEFAULT_EXCHANGE_RATES). */ exchangeRates?: Partial<Record<string, number>>; }
/** Personal app preferences, saved per account. */
export interface UserPreferences { celebrations: boolean; reduceMotion: boolean; showBadges: boolean; /** U3: the workspace icon rail is collapsed. Optional and not in the defaults, so older responses keep their shape. */ navCollapsed?: boolean; /** Dark theme for the workspace. Optional and not in the defaults, so older responses keep their shape. */ darkMode?: boolean; }
export const DEFAULT_USER_PREFERENCES: UserPreferences = { celebrations: true, reduceMotion: false, showBadges: true };
/** Accounts created before self sign-up have no status and count as ACTIVE. */
export type AccountStatus = "ACTIVE" | "PENDING_APPROVAL" | "REJECTED";
export interface SignupDetails { registrationNumber: string; program: string; course: string; year: number; requestedAt: string; attempts: number; decidedBy?: string; decidedAt?: string; rejectionReason?: string; /** Email codes: true for sign-ups that must verify their email (all made from 22 Nov 2026). */ verificationRequired?: boolean; /** Email codes: when the student typed the code sent to their mailbox. */ emailVerifiedAt?: string; /** Sign-up details (docs/modules/signup-details.md): year joined, lateral entry, course length, fields the coordinator should check. */ admissionYear?: number; lateralEntry?: boolean; durationYears?: number; needsReview?: ("course" | "program")[]; }
export interface User { id: string; name: string; email: string; passwordHash?: string; role: Role; studentId?: string; createdAt?: string; updatedAt?: string; preferences?: UserPreferences; status?: AccountStatus; signup?: SignupDetails; /** S5: bumped to end every existing session (never sent to clients). */ tokenVersion?: number; }
export interface AuthResponse { user: Omit<User, "passwordHash">; token: string; }
export interface ApiError { message: string; }

/** Self sign-up defaults: open, @lpu.in only. Administrators can change both in Institutional settings. */
export const DEFAULT_SIGNUP_SETTINGS = { signupEnabled: true, allowedSignupDomains: ["lpu.in"] };
export const SIGNUP_PROGRAMS = ["Computer Science and Engineering", "Data Analytics", "Product Design", "Content Strategy", "Business Administration", "Electronics and Communication", "Mechanical Engineering"] as const;
export const SIGNUP_COURSES = ["B.Tech", "BCA", "B.Des", "BBA", "B.Com", "MBA", "MCA", "M.Tech"] as const;
/** What a prospective student submits. Role is never accepted: self sign-up only creates STUDENT accounts. */
export interface SignupSubmission { name: string; email: string; password: string; registrationNumber: string; program: string; course: string; year: number; acceptSafeguards: boolean; /** Sign-up details: admission year replaces `year` for new forms; "not listed" course/program typed in. */ admissionYear?: number; lateralEntry?: boolean; durationYears?: number; courseIsOther?: boolean; programIsOther?: boolean; }
/** A sign-up as seen by reviewers (Cell Coordinator, Administrator). */
/** Email codes (docs/modules/email-codes.md): what a one-time code is for. */
export type OneTimeCodePurpose = "SIGNUP_VERIFY" | "PASSWORD_RESET";
export interface SignupRequest { userId: string; name: string; email: string; registrationNumber: string; program: string; course: string; year: number; status: AccountStatus; requestedAt: string; attempts: number; decidedBy?: string; decidedAt?: string; rejectionReason?: string; studentId?: string; /** Email codes: when the student verified their email (older requests have none). */ emailVerifiedAt?: string; /** Sign-up details (docs/modules/signup-details.md). */ admissionYear?: number; lateralEntry?: boolean; durationYears?: number; needsReview?: ("course" | "program")[]; }

/** A public portfolio link (GitHub, LinkedIn, Behance…). Never credentials. */
export interface PortfolioLink { label: string; url: string; }
/** Work areas a student can say they are interested in (matches opportunity categories). */
export const INTEREST_AREAS = ["Product design", "Web development", "Data analysis", "Content strategy", "Marketing", "Research", "Mobile apps", "AI / ML"] as const;
/** First-login onboarding answers. Claimed CGPA is a claim only: it never replaces the official academic record. */
export interface OnboardingSubmission { skills: string[]; interests: string[]; claimedCgpa?: number; availabilityHours: number; goals?: string; portfolioLinks?: PortfolioLink[]; bio?: string; }
export type TierSuggestionStatus = "PENDING" | "APPROVED" | "DISMISSED";
/** A system-generated tier recommendation. Only an ADMINISTRATOR can approve it (which changes the official tier). */
export interface TierSuggestion { id: string; studentId: string; studentName: string; currentTier: Tier; suggestedTier: Tier; reasons: string[]; notes: string[]; status: TierSuggestionStatus; createdAt: string; decidedBy?: string; decidedAt?: string; }
export interface HealthStatus { status: "ok"; service: string; db: "connected" | "mock"; }

/* ---------------- Messages ---------------- */
export type ConversationKind = "DIRECT" | "ANNOUNCEMENT";
export type MessagePriority = "NORMAL" | "IMPORTANT";
/** Who a new message goes to. Selected students each get a private DIRECT thread; groups get one ANNOUNCEMENT. */
export interface MessageAudience { type: "STUDENTS" | "ALL_STUDENTS" | "TIER" | "PROGRAM"; studentIds?: string[]; tiers?: Tier[]; programs?: string[]; years?: number[]; }
export interface MessageParty { userId: string; name: string; role: Role; }
export interface Conversation {
  id: string;
  kind: ConversationKind;
  subject: string;
  priority: MessagePriority;
  allowReplies: boolean;
  /** The staff member who owns the conversation (sender of the announcement or direct message). */
  staff: MessageParty;
  /** DIRECT only: the one student in the thread. */
  studentId?: string;
  studentName?: string;
  /** DIRECT threads started by a student replying privately to an announcement. */
  parentAnnouncementId?: string;
  /** ANNOUNCEMENT only, for the sender: a readable description of the audience. Never shown to students. */
  audienceLabel?: string;
  recipientCount: number;
  createdAt: string;
  lastMessageAt: string;
  lastMessagePreview: string;
  withdrawnAt?: string;
}
export interface ChatMessage { id: string; conversationId: string; sender: MessageParty; body: string; createdAt: string; }
export interface InboxItem { conversation: Conversation; unread: boolean; canReply: boolean; isSender: boolean; readCount?: number; }
export interface MessageDraft { audience: MessageAudience; subject: string; body: string; priority: MessagePriority; allowReplies: boolean; }

export * from "./permissions";
export * from "./tiers";
export * from "./safeguards";
export * from "./sla";
export * from "./match";
export * from "./signup-catalog";
export * from "./earnings-rules";
export * from "./activity";
export * from "./recommend";
import type { SignupCatalog } from "./signup-catalog";

export * from "./badges";
