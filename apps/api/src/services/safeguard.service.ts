import { can, type BlackoutPeriod, type HourLog, type Role, type Safeguard, type SafeguardCheck, type Student, type Tier } from "@edurev/types";
import {
  blackouts as mockBlackouts,
  checkSafeguards as mockCheckSafeguards,
  hourLogs as mockHourLogs,
  safeguards as mockSafeguards,
  tierRank,
} from "@edurev/mock-data";
import { isDbConnected } from "../config/db.js";
import {
  AcademicSnapshotModel,
  BlackoutPeriodModel,
  HourLogModel,
  OpportunityModel,
  SafeguardModel,
  StudentModel,
} from "../models/index.js";

/**
 * Runs all five eligibility gates for a student before they can receive an allocation:
 *  1. Tier eligibility — student tier must meet or exceed the opportunity's required tier.
 *  2. CGPA eligibility — academic snapshot must be in ELIGIBLE state.
 *  3. Hour eligibility — student must not have hit the weekly work-hour cap (unless overridden).
 *  4. Blackout eligibility — no active exam blackout period for the current date.
 *  5. Compliance eligibility — student must not be in NON_COMPLIANT academic standing.
 *
 * Returns a {@link SafeguardCheck} with per-gate boolean flags and a human-readable
 * list of blocking reasons. The allocation service calls this before proceeding.
 */
export async function checkSafeguardsService(studentId: string, opportunityId?: string): Promise<SafeguardCheck> {
  if (isDbConnected()) {
    const student = await StudentModel.findOne({ id: studentId }).lean<Student>();
    if (!student) {
      return {
        studentId,
        tierEligible: false,
        cgpaEligible: false,
        hourEligible: false,
        blackoutEligible: false,
        complianceEligible: false,
        eligible: false,
        reasons: ["Student not found."],
      };
    }

    const hourLog = await HourLogModel.findOne({ studentId }).lean<HourLog>();
    const academic = await AcademicSnapshotModel.findOne({ studentId }).lean();
    const opp = opportunityId ? await OpportunityModel.findOne({ id: opportunityId }).lean() : null;
    const blackouts = await BlackoutPeriodModel.find().lean();

    const now = new Date();
    const blackout = blackouts.some((b: any) => now >= new Date(b.startDate) && now <= new Date(b.endDate));
    const studentRank = tierRank[student.tier as Tier] || 1;
    const oppRank = opp ? tierRank[opp.requiredTier as Tier] || 1 : 1;
    const tierEligible = !opp || studentRank >= oppRank;
    const cgpaEligible = academic ? academic.cgpaStatus === "ELIGIBLE" : true;
    const hourEligible = hourLog ? (Boolean(hourLog.overridden) || hourLog.status !== "BLOCKED") : true;
    const blackoutEligible = !blackout;
    const complianceEligible = academic ? academic.complianceStatus !== "NON_COMPLIANT" : true;

    const reasons: string[] = [];
    if (!tierEligible) reasons.push("Student tier does not meet the opportunity requirement.");
    if (!cgpaEligible) reasons.push("CGPA eligibility is restricted.");
    if (!hourEligible) reasons.push("Weekly work-hour limit reached.");
    if (blackout) reasons.push("Exam blackout is active.");
    if (!complianceEligible) reasons.push("Compliance requirements are incomplete.");

    return {
      studentId,
      tierEligible,
      cgpaEligible,
      hourEligible,
      blackoutEligible,
      complianceEligible,
      eligible: reasons.length === 0,
      reasons,
    };
  }

  return mockCheckSafeguards(studentId, opportunityId);
}

/**
 * Returns all institutional safeguard configuration records (e.g. hour caps,
 * CGPA thresholds). These are managed by coordinators and faculty directors,
 * and are read by the front-end Safeguard Monitor screen.
 */
export async function getSafeguardsService(): Promise<Safeguard[]> {
  if (isDbConnected()) {
    const list = await SafeguardModel.find().lean();
    return list.map((item) => stripMongoFields<Safeguard>(item));
  }
  return mockSafeguards;
}

export async function getHourLogService(studentId: string): Promise<HourLog | null> {
  if (isDbConnected()) {
    const log = await HourLogModel.findOne({ studentId }).lean();
    return log ? stripMongoFields<HourLog>(log) : null;
  }
  return mockHourLogs.find((x) => x.studentId === studentId) ?? null;
}

export async function getBlackoutPeriodsService(): Promise<BlackoutPeriod[]> {
  if (isDbConnected()) {
    const list = await BlackoutPeriodModel.find().lean();
    return list.map((item) => stripMongoFields<BlackoutPeriod>(item));
  }
  return mockBlackouts;
}

export async function overrideHourCapService(
  studentId: string,
  role: Role,
  reason: string,
  approverId?: string
): Promise<HourLog> {
  if (!reason || !can(role, "HOUR_CAP_OVERRIDE")) {
    const err: any = new Error("An authorized Faculty Director or Cell Coordinator reason is required.");
    err.statusCode = 400;
    throw err;
  }

  const audit = {
    overrideReason: reason,
    overriddenBy: approverId ? `${role}:${approverId}` : role,
    overriddenAt: new Date().toISOString(),
  };

  if (isDbConnected()) {
    const log = await HourLogModel.findOne({ studentId });
    if (!log) {
      const err: any = new Error("Hour log not found.");
      err.statusCode = 404;
      throw err;
    }

    log.status = "WARNING";
    log.overridden = true;
    log.remainingHours = 1;
    log.set(audit);
    await log.save();

    return stripMongoFields<HourLog>(log.toObject());
  }

  const log = mockHourLogs.find((x) => x.studentId === studentId);
  if (log) {
    log.status = "WARNING";
    log.overridden = true;
    log.remainingHours = 1;
    Object.assign(log, audit);
    return log;
  }
  throw new Error("Hour log not found.");
}

function stripMongoFields<T>(obj: any): T {
  if (!obj) return obj as T;
  const { _id, __v, ...rest } = obj;
  return rest as T;
}
