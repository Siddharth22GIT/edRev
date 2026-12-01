import { students as mockStudents } from "@edurev/mock-data";
import { isDbConnected } from "../config/db.js";
import { demoLoginsBlocked, isProduction, mailTransportName, shouldSeedDemoData } from "../config/runtime.js";
import { ActivityModel, EarningsEntryModel, OpportunityModel, StudentModel, UserModel } from "../models/index.js";
import { getAnalyticsService, getDashboardMetricsService } from "./analytics.service.js";
import { lastDailyRunService } from "./safeguard.service.js";

const startedAt = new Date();

/** E6 (docs/modules/system-status.md): the health of this deployment, for the Administrator. No secrets, ever. */
export async function systemStatusService() {
  const db = isDbConnected();
  const [users, students, openOpportunities, earningsWaiting, activityEntries] = db
    ? await Promise.all([
        UserModel.countDocuments(),
        StudentModel.countDocuments({ status: "ACTIVE" }),
        OpportunityModel.countDocuments({ status: { $in: ["OPEN", "UNDER_REVIEW"] } }),
        EarningsEntryModel.countDocuments({ verificationStatus: "PENDING" }),
        ActivityModel.countDocuments(),
      ])
    : [null, mockStudents.length, null, null, null];
  return {
    database: db ? "connected" : "demo data mode",
    environment: isProduction() ? "production" : "development",
    mailTransport: mailTransportName(),
    demoAccounts: { seededOnEmptyDatabase: shouldSeedDemoData(), demoPasswordAccepted: !demoLoginsBlocked() },
    // Render sets RENDER_GIT_COMMIT; elsewhere the commit is unknown
    version: { commit: (process.env.RENDER_GIT_COMMIT ?? process.env.GIT_COMMIT ?? "").slice(0, 7) || null, node: process.version },
    startedAt: startedAt.toISOString(),
    uptimeMinutes: Math.round((Date.now() - startedAt.getTime()) / 60000),
    lastHourlyChecks: await lastDailyRunService().catch(() => null),
    counts: { users, activeStudents: students, openOpportunities, earningsWaiting, activityEntries },
  };
}

/** R-30: groups with fewer students than this are shown as "fewer than 5", never as an exact number. */
export const SMALL_GROUP = 5;

/**
 * E5 (docs/modules/analytics.md §Report): a programme report as CSV for the Dean. Aggregate only: no names, no
 * individual earnings; a group with fewer than 5 students is suppressed so nobody can be singled out.
 */
export async function programmeReportCsv(): Promise<string> {
  const [analytics, metrics] = await Promise.all([getAnalyticsService(), getDashboardMetricsService()]);
  const programmes = db() ? await StudentModel.aggregate<{ _id: string; count: number }>([{ $match: { status: "ACTIVE" } }, { $group: { _id: "$program", count: { $sum: 1 } } }, { $sort: { _id: 1 } }]) : countBy(mockStudents.map((s) => s.program));
  const small = (n: number) => (n > 0 && n < SMALL_GROUP ? `fewer than ${SMALL_GROUP}` : String(n));
  const cell = (v: string | number | null | undefined) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const rows: Array<Array<string | number | null>> = [
    ["REVALANCHE programme report", new Date().toISOString().slice(0, 10)],
    [],
    ["Measure", "Value"],
    ["Active students", metrics.activeStudents],
    ["Open opportunities", metrics.opportunityPipeline],
    ["Bids placed", metrics.totalBids],
    ["Allocations", metrics.allocations],
    ["Placement rate (%)", analytics.placementRate],
    ["Proposal win rate (%)", analytics.proposalWinRate],
    ["Hours from bid to allocation (average)", analytics.averageResponseHours ?? "not enough data"],
    ["On-time delivery (%)", analytics.onTimeDeliveryRate ?? "not enough data"],
    ["Hours to verify an earning (median)", analytics.medianVerifyHours ?? "not enough data"],
    ["Verified earnings, all students together (INR)", metrics.activeStudents >= SMALL_GROUP ? metrics.verifiedEarnings : `hidden: fewer than ${SMALL_GROUP} students`],
    [],
    ["Students by tier", "Students"],
    ...analytics.studentsByTier.map((t) => [t.tier.replace("_", " "), small(t.count)]),
    [],
    ["Students by programme", "Students"],
    ...programmes.map((p) => [p._id || "Not set", small(p.count)]),
    [],
    ["Privacy", `Aggregate only. No names or individual earnings. Groups smaller than ${SMALL_GROUP} are not shown as exact numbers.`],
  ];
  return rows.map((r) => r.map(cell).join(",")).join("\r\n");
}

const db = () => isDbConnected();
function countBy(values: string[]) {
  const m = new Map<string, number>();
  for (const v of values) m.set(v, (m.get(v) ?? 0) + 1);
  return [...m.entries()].map(([_id, count]) => ({ _id, count })).sort((a, b) => a._id.localeCompare(b._id));
}
