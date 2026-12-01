import { convertToInr, effectiveExchangeRates, type EarningCurrency, type EarningsEntry, type EarningsSummary, type PlatformAccount } from "@edurev/types";
import {
  earnings as mockEarnings,
  platformAccounts as mockPlatformAccounts,
  students as mockStudents,
} from "@edurev/mock-data";
import { isDbConnected } from "../config/db.js";
import { EarningsEntryModel, PlatformAccountModel, StudentModel } from "../models/index.js";
import { getSettingsService } from "./analytics.service.js";
import { createHash } from "node:crypto";
import { parseBase64DataUrl } from "../utils/uploads.js";
import type { EarningFlag } from "@edurev/types";

/** E4: an amount this many times the student's usual (median) verified earning is flagged. */
export const UNUSUAL_AMOUNT_FACTOR = 3;

/** E4: SHA-256 of the screenshot's bytes, or undefined when there is no screenshot. */
export function screenshotHashOf(dataUrl?: string): string | undefined {
  const parsed = dataUrl ? parseBase64DataUrl(dataUrl) : null;
  return parsed ? createHash("sha256").update(parsed.bytes).digest("hex") : undefined;
}

/**
 * E4 (docs/modules/earnings.md §E4): checks a new earning against the ledger. The same screenshot already used by
 * another earning (any student), or an amount far above the student's usual verified earnings, adds a flag for the
 * verifier. Flags only inform; the verifier still decides.
 */
async function fraudFlags(studentId: string, hash: string | undefined, convertedAmount: number): Promise<EarningFlag[]> {
  const flags: EarningFlag[] = [];
  const all: EarningsEntry[] = isDbConnected()
    ? await EarningsEntryModel.find({ $or: [...(hash ? [{ screenshotHash: hash }] : []), { studentId, verificationStatus: "VERIFIED" }] }, { id: 1, studentId: 1, screenshotHash: 1, verificationStatus: 1, convertedAmount: 1 }).lean<EarningsEntry[]>()
    : mockEarnings;
  if (hash) {
    const same = all.filter((e) => e.screenshotHash === hash);
    if (same.length) {
      const others = same.filter((e) => e.studentId !== studentId).length;
      flags.push({
        type: "SAME_SCREENSHOT",
        detail: others ? `The same screenshot is already attached to ${same.length} other earning${same.length === 1 ? "" : "s"}, ${others === same.length ? "all from other students" : "including other students"}.` : `This student already sent this exact screenshot with ${same.length} other earning${same.length === 1 ? "" : "s"}.`,
        relatedIds: same.map((e) => e.id),
      });
    }
  }
  const verified = all.filter((e) => e.studentId === studentId && e.verificationStatus === "VERIFIED").map((e) => e.convertedAmount).sort((a, b) => a - b);
  if (verified.length >= 3) {
    const median = verified[Math.floor(verified.length / 2)];
    if (median > 0 && convertedAmount > median * UNUSUAL_AMOUNT_FACTOR) {
      flags.push({ type: "UNUSUAL_AMOUNT", detail: `About ${Math.round(convertedAmount / median)}× this student's usual verified earning.` });
    }
  }
  return flags;
}

/** A2: the institution's rate table (Settings.exchangeRates on top of DEFAULT_EXCHANGE_RATES). */
export async function getExchangeRatesService(): Promise<Record<EarningCurrency, number>> {
  const settings = await getSettingsService();
  return effectiveExchangeRates(settings.exchangeRates);
}

/** C6 + R-18: a student's verified total, recalculated from the ledger in one update (no read-then-save). */
export async function recalculateStudentEarnings(studentId: string): Promise<number> {
  if (isDbConnected()) {
    const [row] = await EarningsEntryModel.aggregate<{ total: number }>([
      { $match: { studentId, verificationStatus: "VERIFIED" } },
      { $group: { _id: null, total: { $sum: "$convertedAmount" } } },
    ]);
    const total = Number((row?.total ?? 0).toFixed(2));
    await StudentModel.updateOne({ id: studentId }, { $set: { earnings: total } });
    return total;
  }
  const total = Number(
    mockEarnings.filter((e) => e.studentId === studentId && e.verificationStatus === "VERIFIED").reduce((sum, e) => sum + (e.convertedAmount || 0), 0).toFixed(2)
  );
  const student = mockStudents.find((st) => st.id === studentId);
  if (student) student.earnings = total;
  return total;
}

export async function getEarningsService(studentId?: string): Promise<EarningsEntry[]> {
  if (isDbConnected()) {
    const query = studentId ? { studentId } : {};
    const list = await EarningsEntryModel.find(query).sort({ createdAt: -1 }).lean();
    return list.map((item) => stripMongoFields<EarningsEntry>(item));
  }
  return studentId ? mockEarnings.filter((x) => x.studentId === studentId) : [...mockEarnings];
}

/** B2: staff lists show the student's name instead of an id like "stu-202" (one query for the whole list). */
export async function withStudentNames(list: EarningsEntry[]): Promise<EarningsEntry[]> {
  const ids = [...new Set(list.map((e) => e.studentId))];
  if (ids.length === 0) return list;
  const names = new Map<string, string>();
  if (isDbConnected()) {
    const rows = await StudentModel.find({ id: { $in: ids } }, { id: 1, name: 1 }).lean<Array<{ id: string; name: string }>>();
    for (const r of rows) names.set(r.id, r.name);
  } else {
    for (const st of mockStudents) if (ids.includes(st.id)) names.set(st.id, st.name);
  }
  return list.map((e) => ({ ...e, studentName: names.get(e.studentId) ?? e.studentId }));
}

export interface CreateEarningInput {
  studentId: string;
  platformName: string;
  projectTitle?: string;
  originalAmount: number;
  originalCurrency: string;
  /** Ignored since A2: the rate always comes from the institution's table. Kept so old clients still work. */
  exchangeRate?: number;
  earningDate?: string;
  evidence?: string;
  screenshotUrl?: string;
}

export async function submitEarningService(input: CreateEarningInput): Promise<EarningsEntry> {
  const currency = (input.originalCurrency || "USD").toUpperCase() as EarningCurrency;
  // A2: never the student's own rate. The controller has already checked the currency is on the list.
  const rate = (await getExchangeRatesService())[currency];
  const earningDate = input.earningDate || new Date().toISOString().split("T")[0];
  const convertedAmount = convertToInr(input.originalAmount, rate);

  // Server-side duplicate checking (studentId + platformName + originalAmount + earningDate).
  // A6: a REJECTED entry doesn't count, so a corrected resubmission is allowed.
  if (isDbConnected()) {
    const existing = await EarningsEntryModel.findOne({
      studentId: input.studentId,
      platformName: input.platformName,
      originalAmount: input.originalAmount,
      earningDate,
      verificationStatus: { $in: ["PENDING", "VERIFIED"] },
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
        x.earningDate === earningDate &&
        x.verificationStatus !== "REJECTED"
    );
    if (dup) {
      const err: any = new Error("Duplicate earning submission detected.");
      err.statusCode = 409;
      throw err;
    }
  }

  const screenshotHash = screenshotHashOf(input.screenshotUrl);
  const flags = await fraudFlags(input.studentId, screenshotHash, convertedAmount);
  const newEarning: EarningsEntry = {
    ...(screenshotHash ? { screenshotHash } : {}),
    ...(flags.length ? { flags } : {}),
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

export async function verifyEarningService(
  id: string,
  verifiedBy: string = "FACULTY_DIRECTOR",
  status: "VERIFIED" | "REJECTED" = "VERIFIED",
  rejectionReason?: string,
  /** A2: a verifier may correct the rate when verifying (the old rate is kept in rateCorrectedFrom). */
  correctedRate?: number
): Promise<EarningsEntry> {
  if (isDbConnected()) {
    // A2: work out the corrected amount from the stored entry (amount x corrected rate)
    let rateFields: Record<string, number> = {};
    if (status === "VERIFIED" && correctedRate !== undefined) {
      const current = await EarningsEntryModel.findOne({ id, verificationStatus: "PENDING" }).lean<EarningsEntry>();
      if (current && current.exchangeRate !== correctedRate) {
        rateFields = { exchangeRate: correctedRate, convertedAmount: convertToInr(current.originalAmount, correctedRate), rateCorrectedFrom: current.exchangeRate };
      }
    }
    // E6: decide only if the earning is still PENDING, in one database update. Two verifiers acting at
    // the same moment can't both succeed: the second finds nothing PENDING and gets 409.
    const decision =
      status === "REJECTED"
        ? { $set: { verificationStatus: status, verifiedBy, verifiedAt: new Date().toISOString(), rejectionReason: rejectionReason || "No rejection reason provided" } }
        : { $set: { verificationStatus: status, verifiedBy, verifiedAt: new Date().toISOString(), ...rateFields }, $unset: { rejectionReason: 1 } };
    const earning = await EarningsEntryModel.findOneAndUpdate({ id, verificationStatus: "PENDING" }, decision, { new: true });
    if (!earning) {
      const current = await EarningsEntryModel.findOne({ id }).lean<EarningsEntry>();
      const err: any = new Error(current ? `Earning has already been ${current.verificationStatus.toLowerCase()}.` : "Earning record not found.");
      err.statusCode = current ? 409 : 404;
      throw err;
    }

    // C6: the verified total is recalculated from the ledger in one update (no read-then-save)
    if (status === "VERIFIED") await recalculateStudentEarnings(earning.studentId);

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
    if (correctedRate !== undefined && correctedRate !== earning.exchangeRate) {
      earning.rateCorrectedFrom = earning.exchangeRate;
      earning.exchangeRate = correctedRate;
      earning.convertedAmount = convertToInr(earning.originalAmount, correctedRate);
    }
    await recalculateStudentEarnings(earning.studentId);
  }

  return earning;
}

function earningError(message: string, statusCode: number): Error {
  const err: any = new Error(message);
  err.statusCode = statusCode;
  return err;
}

/**
 * C6 (R-18): a verifier reopens a decided earning (VERIFIED or REJECTED -> PENDING) with a reason, for example a
 * verification made by mistake. Conditional update, history kept, the student's total recalculated.
 */
export async function reopenEarningService(id: string, by: string, reason: string): Promise<EarningsEntry> {
  const at = new Date().toISOString();
  if (isDbConnected()) {
    const current = await EarningsEntryModel.findOne({ id }).lean<EarningsEntry>();
    if (!current) throw earningError("Earning record not found.", 404);
    if (current.verificationStatus === "PENDING") throw earningError("This earning is already waiting for a decision.", 409);
    let earning;
    try {
      earning = await EarningsEntryModel.findOneAndUpdate(
        { id, verificationStatus: current.verificationStatus },
        {
          $set: { verificationStatus: "PENDING" },
          $unset: { verifiedBy: 1, verifiedAt: 1, rejectionReason: 1 },
          $push: { reopenHistory: { at, by, reason, from: current.verificationStatus } },
        },
        { new: true }
      );
    } catch (error: any) {
      // A6: a rejected entry whose corrected resubmission is already recorded can't come back as a second copy
      if (error?.code === 11000) throw earningError("A newer submission of this earning is already recorded, so this one can't be reopened.", 409);
      throw error;
    }
    if (!earning) throw earningError("Someone else changed this earning at the same moment. Refresh and try again.", 409);
    if (current.verificationStatus === "VERIFIED") await recalculateStudentEarnings(earning.studentId);
    return stripMongoFields<EarningsEntry>(earning.toObject());
  }

  const earning = mockEarnings.find((x) => x.id === id);
  if (!earning) throw earningError("Earning record not found.", 404);
  if (earning.verificationStatus === "PENDING") throw earningError("This earning is already waiting for a decision.", 409);
  const live = mockEarnings.some(
    (x) => x.id !== id && x.studentId === earning.studentId && x.platformName === earning.platformName && x.originalAmount === earning.originalAmount && x.earningDate === earning.earningDate && x.verificationStatus !== "REJECTED"
  );
  if (earning.verificationStatus === "REJECTED" && live) throw earningError("A newer submission of this earning is already recorded, so this one can't be reopened.", 409);
  const from = earning.verificationStatus;
  earning.verificationStatus = "PENDING";
  earning.verifiedBy = undefined;
  earning.verifiedAt = undefined;
  earning.rejectionReason = undefined;
  earning.reopenHistory = [...(earning.reopenHistory ?? []), { at, by, reason, from }];
  if (from === "VERIFIED") await recalculateStudentEarnings(earning.studentId);
  return earning;
}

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
