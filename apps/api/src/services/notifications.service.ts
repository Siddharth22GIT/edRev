import { can, computeSla, waitingForDecision, type NotificationItem, type User } from "@edurev/types";
import { earnings as mockEarnings, opportunities as mockOpportunities, trainingModules as mockTraining } from "@edurev/mock-data";
import { isDbConnected } from "../config/db.js";
import { EarningsEntryModel, HelpRequestModel, OpportunityModel, TierSuggestionModel, TrainingModuleModel, UserModel } from "../models/index.js";
import { getSafeguardLimitsService } from "./limits.service.js";
import { allocationsOfStudent, liveAllocations } from "./workload.js";

// E3 (docs/modules/notifications.md): "what is waiting for me", worked out on the server in one small request
// (counts only, no lists or files). Each line is gated by the same permission as the page it links to.

type Viewer = Pick<User, "id" | "role" | "studentId">;

export async function notificationsService(user: Viewer): Promise<NotificationItem[]> {
  const items: NotificationItem[] = [];
  const add = (count: number, item: Omit<NotificationItem, "count">) => {
    if (count > 0) items.push({ ...item, count });
  };
  const db = isDbConnected();
  const role = user.role;

  if (role === "STUDENT" && user.studentId) {
    const limits = await getSafeguardLimitsService();
    const mine = (await allocationsOfStudent(user.studentId)).filter((a) => a.status !== "COMPLETED" && a.status !== "CANCELLED");
    const states = mine.map((a) => computeSla(a, new Date(), limits.kickoffHours).state);
    add(states.filter((s) => s === "OVERDUE").length, { key: "my-overdue", label: "Project past its deadline", href: "/dashboard", tone: "red" });
    add(states.filter((s) => s === "AT_RISK" || s === "NOT_STARTED").length, { key: "my-attention", label: "Project needs attention (kick-off or at risk)", href: "/dashboard", tone: "amber" });
    const rejected = db
      ? await EarningsEntryModel.countDocuments({ studentId: user.studentId, verificationStatus: "REJECTED", verifiedAt: { $gte: new Date(Date.now() - 30 * 86400000).toISOString() } })
      : mockEarnings.filter((e) => e.studentId === user.studentId && e.verificationStatus === "REJECTED").length;
    add(rejected, { key: "my-rejected", label: "Earning not verified (you can send a corrected one)", href: "/earnings?tab=records", tone: "amber" });
    return items;
  }

  if (can(role, "EARNINGS_VERIFY")) {
    add(db ? await EarningsEntryModel.countDocuments({ verificationStatus: "PENDING" }) : mockEarnings.filter((e) => e.verificationStatus === "PENDING").length, {
      key: "earnings", label: "Earnings to verify", href: "/earnings?tab=verify", tone: "orange",
    });
  }
  if (can(role, "SIGNUP_REVIEW") && db) {
    add(
      await UserModel.countDocuments({ status: "PENDING_APPROVAL", "signup.registrationNumber": { $exists: true }, $nor: [{ "signup.verificationRequired": true, "signup.emailVerifiedAt": { $exists: false } }] }),
      { key: "signups", label: "Sign-ups waiting for approval", href: "/students#signup-requests", tone: "blue" }
    );
  }
  if (can(role, "OPPORTUNITY_ALLOCATE")) {
    add(db ? await OpportunityModel.countDocuments({ status: "UNDER_REVIEW" }) : mockOpportunities.filter((o) => o.status === "UNDER_REVIEW").length, {
      key: "bids", label: "Opportunities with bids to allocate", href: "/opportunities", tone: "orange",
    });
  }
  if (can(role, "TIER_UPDATE") && db) {
    add(await TierSuggestionModel.countDocuments({ status: "PENDING" }), { key: "tiers", label: "Tier suggestions to decide", href: "/students", tone: "violet" });
  }
  if (can(role, "STUDENT_SUPERVISE")) {
    const waiting = db
      ? await TrainingModuleModel.countDocuments({ completionRequestedAt: { $exists: true }, status: { $ne: "COMPLETED" } })
      : Object.values(mockTraining).flat().filter((m) => m.completionRequestedAt && m.status !== "COMPLETED").length;
    add(waiting, { key: "training", label: "Training waiting for your confirmation", href: "/students", tone: "blue" });
  }
  if (can(role, "HELP_RESOLVE") && db) {
    add(await HelpRequestModel.countDocuments({ status: "OPEN" }), { key: "help", label: "Students asking for help", href: "/dashboard", tone: "amber" });
  }
  if (can(role, "SLA_MANAGE") || can(role, "SLA_BOARD_VIEW")) {
    const limits = await getSafeguardLimitsService();
    const live = await liveAllocations();
    const now = new Date();
    if (can(role, "SLA_MANAGE")) {
      // C5 + R-13: requests that protect a student until staff decide
      add(live.filter((a) => (a.extensions ?? []).some((e) => e.status === "PENDING") || a.handBack).length, {
        key: "decisions", label: "Extension or hand-back requests to decide", href: "/dashboard", tone: "violet",
      });
      add(live.filter((a) => waitingForDecision(a) && computeSla(a, now, limits.kickoffHours).state === "WAITING_DECISION").length, {
        key: "decisions-late", label: "Deadline passed while a request waits for you", href: "/dashboard", tone: "red",
      });
    }
    if (can(role, "SLA_BOARD_VIEW")) {
      add(live.filter((a) => computeSla(a, now, limits.kickoffHours).state === "OVERDUE").length, { key: "overdue", label: "Projects overdue", href: "/dashboard", tone: "red" });
    }
  }
  return items;
}
