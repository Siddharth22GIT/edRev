import type { EarningsEntry, EarningsSummary, PlatformAccount } from "@edurev/types";
import {
  earnings as mockEarnings,
  platformAccounts as mockPlatformAccounts,
  students as mockStudents,
} from "@edurev/mock-data";
import { isDbConnected } from "../config/db.js";
import { EarningsEntryModel, PlatformAccountModel, StudentModel } from "../models/index.js";

/**
 * Default INR exchange rates used when a student does not supply an explicit rate.
 * Updated periodically; for exact conversions the student should provide the rate
 * from their platform payout receipt.
 */
const DEFAULT_EXCHANGE_RATES: Record<string, number> = {
  USD: 83.2,
  EUR: 91.5,
  GBP: 108.0,
  INR: 1.0,
};

/** Fallback exchange rate applied when the currency is unrecognised. */
const FALLBACK_EXCHANGE_RATE = 83.2;

/**
 * Retrieves earnings records. When called with a studentId, returns only that
 * student's records (used for STUDENT role scoping). Without a studentId, returns
 * the full institutional ledger (institutional roles only).
 */
export async function getEarningsService(studentId?: string): Promise<EarningsEntry[]> {
  if (isDbConnected()) {
    const query = studentId ? { studentId } : {};
    const list = await EarningsEntryModel.find(query).sort({ createdAt: -1 }).lean();
    return list.map((item) => stripMongoFields<EarningsEntry>(item));
  }
  return studentId ? mockEarnings.filter((x) => x.studentId === studentId) : [...mockEarnings];
}

export interface CreateEarningInput {
  studentId: string;
  platformName: string;
  projectTitle?: string;
  originalAmount: number;
  originalCurrency: string;
  exchangeRate?: number;
  earningDate?: string;
  evidence?: string;
  screenshotUrl?: string;
}

/**
 * Records a new external freelance earning for a student. The record always starts
 * in PENDING state — it must be explicitly verified by an institutional role before
 * it counts toward the student's earnings total or tier progression.
 *
 * Performs a server-side duplicate check (studentId + platformName + amount + date)
 * before inserting; a race condition is caught by the unique index at the DB layer.
 */
export async function submitEarningService(input: CreateEarningInput): Promise<EarningsEntry> {
  const currency = (input.originalCurrency || "USD").toUpperCase();
  const rate = input.exchangeRate || DEFAULT_EXCHANGE_RATES[currency] || FALLBACK_EXCHANGE_RATE;
  const earningDate = input.earningDate || new Date().toISOString().split("T")[0];
  const convertedAmount = Number((input.originalAmount * rate).toFixed(2));

  // Server-side duplicate checking (studentId + platformName + originalAmount + earningDate)
  if (isDbConnected()) {
    const existing = await EarningsEntryModel.findOne({
      studentId: input.studentId,
      platformName: input.platformName,
      originalAmount: input.originalAmount,
      earningDate,
    });
    if (existing) {
      const err: any = new Error("Duplicate earning submission detected for this platform, date, and amount.");
      err.statusCode = 409;
      throw err;
    }
  } else {
    const dup = mockEarnings.find(
      (x) =>
        x.studentId === input.studentId &&
        x.platformName === input.platformName &&
        x.originalAmount === input.originalAmount &&
        x.earningDate === earningDate
    );
    if (dup) {
      const err: any = new Error("Duplicate earning submission detected.");
      err.statusCode = 409;
      throw err;
    }
  }

  const newEarning: EarningsEntry = {
    id: `earn-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    studentId: input.studentId,
    platformName: input.platformName,
    projectTitle: input.projectTitle || `${input.platformName} Freelance Project`,
    originalAmount: input.originalAmount,
    originalCurrency: currency,
    exchangeRate: rate,
    convertedAmount,
    convertedCurrency: "INR",
    earningDate,
    verificationStatus: "PENDING", // MUST always be initial PENDING state
    evidence: input.evidence || "Proof statement uploaded",
    screenshotUrl: input.screenshotUrl,
    evidenceStatus: "AVAILABLE",
    createdAt: new Date().toISOString(),
  };

  if (isDbConnected()) {
    try {
      const created = await EarningsEntryModel.create(newEarning);
      return stripMongoFields<EarningsEntry>(created.toObject());
    } catch (error: any) {
      // E6: a second identical submission that raced past the check above hits the unique index
      if (error?.code === 11000 && error?.keyPattern?.platformName) {
        const err: any = new Error("Duplicate earning submission detected for this platform, date, and amount.");
        err.statusCode = 409;
        throw err;
      }
      throw error;
    }
  }

  mockEarnings.unshift(newEarning);
  return newEarning;
}

/**
 * Verifies or rejects a PENDING earning. Only one decision is allowed — a second
 * attempt on an already-decided record returns 409 (conflict), preventing
 * double-counting when two institutional reviewers act simultaneously.
 *
 * On VERIFIED, recalculates and persists the student's cumulative verified total
 * from all verified entries (not by incrementing), so the figure stays consistent
 * even if records are later corrected.
 */
export async function verifyEarningService(
  id: string,
  verifiedBy: string = "FACULTY_DIRECTOR",
  status: "VERIFIED" | "REJECTED" = "VERIFIED",
  rejectionReason?: string
): Promise<EarningsEntry> {
  if (isDbConnected()) {
    // E6: decide only if the earning is still PENDING, in one database update. Two verifiers acting at
    // the same moment can't both succeed: the second finds nothing PENDING and gets 409.
    const decision =
      status === "REJECTED"
        ? { $set: { verificationStatus: status, verifiedBy, verifiedAt: new Date().toISOString(), rejectionReason: rejectionReason || "No rejection reason provided" } }
        : { $set: { verificationStatus: status, verifiedBy, verifiedAt: new Date().toISOString() }, $unset: { rejectionReason: 1 } };
    const earning = await EarningsEntryModel.findOneAndUpdate({ id, verificationStatus: "PENDING" }, decision, { new: true });
    if (!earning) {
      const current = await EarningsEntryModel.findOne({ id }).lean<EarningsEntry>();
      const err: any = new Error(current ? `Earning has already been ${current.verificationStatus.toLowerCase()}.` : "Earning record not found.");
      err.statusCode = current ? 409 : 404;
      throw err;
    }

    if (status === "VERIFIED") {
      const student = await StudentModel.findOne({ id: earning.studentId });
      if (student) {
        // Calculate true total verified earnings from all verified entries to prevent double-counting
        const allVerified = await EarningsEntryModel.find({
          studentId: earning.studentId,
          verificationStatus: "VERIFIED",
        }).lean();
        const verifiedTotal = allVerified.reduce((sum, item) => sum + (item.convertedAmount || 0), 0);
        student.earnings = verifiedTotal;
        await student.save();
      }
    }

    return stripMongoFields<EarningsEntry>(earning.toObject());
  }

  const earning = mockEarnings.find((x) => x.id === id);
  if (!earning) {
    const err: any = new Error("Earning not found.");
    err.statusCode = 404;
    throw err;
  }

  // E6: an earning is decided once (409 for a second decision, same as MongoDB mode)
  if (earning.verificationStatus !== "PENDING") {
    const err: any = new Error(`Earning has already been ${earning.verificationStatus.toLowerCase()}.`);
    err.statusCode = 409;
    throw err;
  }

  earning.verificationStatus = status;
  earning.verifiedBy = verifiedBy;
  earning.verifiedAt = new Date().toISOString();
  if (status === "REJECTED") {
    earning.rejectionReason = rejectionReason || "No rejection reason provided";
  } else {
    earning.rejectionReason = undefined;
    const student = mockStudents.find((s) => s.id === earning.studentId);
    if (student) {
      const verifiedTotal = mockEarnings
        .filter((e) => e.studentId === earning.studentId && e.verificationStatus === "VERIFIED")
        .reduce((sum, e) => sum + (e.convertedAmount || 0), 0);
      student.earnings = verifiedTotal;
    }
  }

  return earning;
}

/**
 * Computes a summary of an individual student's (or all students') earnings,
 * broken down by verification state. The sum of verified + pending + rejected
 * always equals totalSubmitted — this invariant is verified in tests.
 */
export async function getEarningsSummaryService(studentId?: string): Promise<EarningsSummary> {
  const list = await getEarningsService(studentId);
  let totalSubmitted = 0;
  let totalVerified = 0;
  let totalPending = 0;
  let totalRejected = 0;
  let verifiedCount = 0;
  let pendingCount = 0;
  let rejectedCount = 0;

  for (const item of list) {
    const amt = item.convertedAmount || 0;
    totalSubmitted += amt;
    if (item.verificationStatus === "VERIFIED") {
      totalVerified += amt;
      verifiedCount++;
    } else if (item.verificationStatus === "REJECTED") {
      totalRejected += amt;
      rejectedCount++;
    } else {
      totalPending += amt;
      pendingCount++;
    }
  }

  return {
    studentId,
    totalSubmitted: Number(totalSubmitted.toFixed(2)),
    totalVerified: Number(totalVerified.toFixed(2)),
    totalPending: Number(totalPending.toFixed(2)),
    totalRejected: Number(totalRejected.toFixed(2)),
    count: list.length,
    verifiedCount,
    pendingCount,
    rejectedCount,
    currency: "INR",
  };
}

/**
 * Returns the connected platform accounts (Upwork, Fiverr, etc.) for a given
 * student, or all accounts when no studentId is supplied (institutional roles).
 */
export async function getPlatformAccountsService(studentId?: string): Promise<PlatformAccount[]> {
  if (isDbConnected()) {
    const query = studentId ? { studentId } : {};
    const list = await PlatformAccountModel.find(query).lean();
    return list.map((item) => stripMongoFields<PlatformAccount>(item));
  }
  return studentId ? mockPlatformAccounts.filter((x) => x.studentId === studentId) : [...mockPlatformAccounts];
}

function stripMongoFields<T>(obj: any): T {
  if (!obj) return obj as T;
  const { _id, __v, ...rest } = obj;
  return rest as T;
}
