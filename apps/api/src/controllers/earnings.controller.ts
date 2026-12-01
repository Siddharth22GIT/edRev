import type { Request, Response } from "express";
import { EARNING_CURRENCIES, EARNING_TEXT_LIMITS, isEarningCurrency, MAX_EARNING_AMOUNT, MAX_EXCHANGE_RATE, PERMISSIONS, type Role } from "@edurev/types";
import {
  getEarningsService,
  getEarningsSummaryService,
  getExchangeRatesService,
  getPlatformAccountsService,
  reopenEarningService,
  submitEarningService,
  verifyEarningService,
  withStudentNames,
} from "../services/earnings.service.js";
import { screenshotProblem } from "../utils/uploads.js";
import { notifyStudent } from "../services/workload.js";

const rupees = (n: number) => `₹${Number(n).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

// Roles that may read earnings across all students (see PERMISSIONS in @edurev/types)
export const AUTHORIZED_INSTITUTIONAL_ROLES: readonly Role[] = PERMISSIONS.EARNINGS_VIEW_ALL;

const errorResponse = (res: Response, message: string, status = 400) =>
  res.status(status).json({ message });

const getParam = (param: string | string[] | undefined): string =>
  Array.isArray(param) ? param[0] : param || "";

export async function getEarningsHandler(req: Request, res: Response): Promise<void> {
  const user = req.user;
  if (!user) {
    errorResponse(res, "Authentication required.", 401);
    return;
  }

  let studentId: string | undefined;

  if (user.role === "STUDENT") {
    studentId = user.studentId || user.id;
    if (!studentId) {
      errorResponse(res, "Authenticated student identity missing.", 403);
      return;
    }
    const requestedStudentId = req.query.studentId as string | undefined;
    if (requestedStudentId && requestedStudentId !== studentId) {
      errorResponse(res, "Forbidden: Students can only view their own earnings.", 403);
      return;
    }
  } else {
    const isAuthorized = AUTHORIZED_INSTITUTIONAL_ROLES.includes(user.role);
    if (!isAuthorized) {
      errorResponse(res, `Forbidden: Role '${user.role}' is not authorized to view earnings.`, 403);
      return;
    }
    studentId = req.query.studentId as string | undefined;
  }

  try {
    const list = await getEarningsService(studentId);
    // B2: staff see names; a student's own list doesn't need them
    // E4: fraud hints and screenshot hashes are for verifiers only
    const data = user.role === "STUDENT" ? list.map(({ flags: _f, screenshotHash: _h, ...rest }) => rest) : await withStudentNames(list);
    res.json({ data });
  } catch (err: any) {
    errorResponse(res, err.message || "Failed to fetch earnings.", 500);
  }
}

export async function getEarningsSummaryHandler(req: Request, res: Response): Promise<void> {
  const user = req.user;
  if (!user) {
    errorResponse(res, "Authentication required.", 401);
    return;
  }

  let studentId: string | undefined;

  if (user.role === "STUDENT") {
    studentId = user.studentId || user.id;
    if (!studentId) {
      errorResponse(res, "Authenticated student identity missing.", 403);
      return;
    }
    const requestedStudentId = req.query.studentId as string | undefined;
    if (requestedStudentId && requestedStudentId !== studentId) {
      errorResponse(res, "Forbidden: Students can only view their own earnings summary.", 403);
      return;
    }
  } else {
    const isAuthorized = AUTHORIZED_INSTITUTIONAL_ROLES.includes(user.role);
    if (!isAuthorized) {
      errorResponse(res, `Forbidden: Role '${user.role}' is not authorized to view earnings summary.`, 403);
      return;
    }
    studentId = req.query.studentId as string | undefined;
  }

  try {
    const data = await getEarningsSummaryService(studentId);
    res.json({ data });
  } catch (err: any) {
    errorResponse(res, err.message || "Failed to fetch earnings summary.", 500);
  }
}

export const getStudentEarningsSummaryHandler = getEarningsSummaryHandler;

export async function submitEarningHandler(req: Request, res: Response): Promise<void> {
  const user = req.user;
  if (!user) {
    errorResponse(res, "Authentication required.", 401);
    return;
  }

  if (user.role !== "STUDENT") {
    errorResponse(res, "Forbidden: Only students can submit earnings.", 403);
    return;
  }

  // Derive student identity strictly from the authenticated user token (not client request body)
  const studentId = user.studentId || user.id;
  if (!studentId) {
    errorResponse(res, "Authenticated student identity missing.", 403);
    return;
  }

  const {
    platformName,
    projectTitle,
    originalAmount,
    originalCurrency = "USD",
    exchangeRate,
    earningDate,
    evidence = "Uploaded receipt",
    screenshotUrl,
  } = req.body;

  if (!platformName || originalAmount === undefined || originalAmount === null || originalAmount === "") {
    errorResponse(res, "platformName and originalAmount are required.");
    return;
  }

  const numAmount = Number(originalAmount);
  if (isNaN(numAmount) || numAmount <= 0) {
    errorResponse(res, "originalAmount must be a positive number.");
    return;
  }
  if (numAmount > MAX_EARNING_AMOUNT) {
    errorResponse(res, `originalAmount looks too large (at most ${MAX_EARNING_AMOUNT.toLocaleString("en-IN")}). Check for a typo.`);
    return;
  }

  // A2: only the institution's currencies, and never the student's own exchange rate (ignored if sent)
  if (!isEarningCurrency(originalCurrency)) {
    errorResponse(res, `Choose a currency from the list (${EARNING_CURRENCIES.join(", ")}).`);
    return;
  }
  void exchangeRate;

  // A2: text limits (they also keep the verification screens readable)
  const tooLong = (
    [
      ["Platform", platformName, EARNING_TEXT_LIMITS.platformName],
      ["Project title", projectTitle, EARNING_TEXT_LIMITS.projectTitle],
      ["Proof note", evidence, EARNING_TEXT_LIMITS.evidence],
    ] as const
  ).find(([, value, max]) => value !== undefined && value !== null && (typeof value !== "string" || value.trim().length > max));
  if (tooLong) {
    errorResponse(res, `${tooLong[0]} must be text of at most ${tooLong[2]} characters.`);
    return;
  }

  // S10: a screenshot must be a real image file (checked by its bytes), never a link or script URL
  const imageProblem = screenshotProblem(screenshotUrl);
  if (imageProblem) {
    errorResponse(res, imageProblem);
    return;
  }

  try {
    const data = await submitEarningService({
      studentId, // derived from authenticated user
      platformName: String(platformName).trim(),
      projectTitle: projectTitle ? String(projectTitle).trim() : undefined,
      originalAmount: numAmount,
      originalCurrency: String(originalCurrency).trim().toUpperCase(),
      earningDate: earningDate ? String(earningDate) : undefined,
      evidence: evidence ? String(evidence).trim() : "Proof of payout submitted",
      screenshotUrl: screenshotUrl ? String(screenshotUrl) : undefined,
    });
    const { flags: _f, screenshotHash: _h, ...visible } = data; // E4: never shown to the student
    res.status(201).json({ data: visible, message: "Earnings record submitted and pending institutional verification." });
  } catch (err: any) {
    const statusCode = err.statusCode || 400;
    errorResponse(res, err.message || "Unable to submit earning record.", statusCode);
  }
}

export async function verifyEarningHandler(req: Request, res: Response): Promise<void> {
  const user = req.user;
  if (!user) {
    errorResponse(res, "Authentication required.", 401);
    return;
  }

  const { status = "VERIFIED", rejectionReason, exchangeRate } = req.body ?? {};
  if (status !== "VERIFIED" && status !== "REJECTED") {
    errorResponse(res, "status must be either VERIFIED or REJECTED.", 400);
    return;
  }

  if (status === "REJECTED" && (!rejectionReason || typeof rejectionReason !== "string" || !rejectionReason.trim())) {
    errorResponse(res, "rejectionReason is required when rejecting an earning.", 400);
    return;
  }
  if (typeof rejectionReason === "string" && rejectionReason.trim().length > EARNING_TEXT_LIMITS.reason) {
    errorResponse(res, `rejectionReason must be at most ${EARNING_TEXT_LIMITS.reason} characters.`);
    return;
  }

  // A2: a verifier may correct the exchange rate while verifying (the old rate is kept)
  let correctedRate: number | undefined;
  if (exchangeRate !== undefined && exchangeRate !== null && exchangeRate !== "") {
    correctedRate = Number(exchangeRate);
    if (status !== "VERIFIED" || !Number.isFinite(correctedRate) || correctedRate <= 0 || correctedRate > MAX_EXCHANGE_RATE) {
      errorResponse(res, `A corrected exchangeRate must be a number above 0 and at most ${MAX_EXCHANGE_RATE}, and only when verifying.`);
      return;
    }
  }

  // Derive verifier strictly from authenticated user
  const verifiedBy = user.name || user.email || user.role;
  const id = getParam(req.params.id);

  try {
    const data = await verifyEarningService(
      id,
      verifiedBy,
      status,
      rejectionReason ? String(rejectionReason).trim() : undefined,
      correctedRate
    );
    // C2 (R-10): the student hears about the decision (and the reason when it's rejected)
    await notifyStudent(
      data.studentId,
      status === "VERIFIED" ? `Earning verified: ${data.platformName}` : `Earning not verified: ${data.platformName}`,
      status === "VERIFIED"
        ? `${verifiedBy} verified your earning from ${data.platformName} (${rupees(data.convertedAmount)}). It now counts toward your verified total.${data.rateCorrectedFrom !== undefined ? ` The exchange rate was corrected to ₹${data.exchangeRate}.` : ""}`
        : `${verifiedBy} couldn't verify your earning from ${data.platformName}.

Reason: ${data.rejectionReason}

You can send a corrected one from Earnings → My records.`
    );
    res.json({
      data,
      message: status === "VERIFIED" ? "Earnings record verified successfully." : "Earnings record marked as REJECTED.",
    });
  } catch (err: any) {
    const statusCode = err.statusCode || 400;
    errorResponse(res, err.message || "Failed to update earning verification status.", statusCode);
  }
}

/** C6 (R-18): POST /earnings/:id/reopen { reason }: a decided earning goes back to PENDING (EARNINGS_VERIFY). */
export async function reopenEarningHandler(req: Request, res: Response): Promise<void> {
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
  if (reason.length < 5 || reason.length > EARNING_TEXT_LIMITS.reason) {
    errorResponse(res, `Give a reason of 5 to ${EARNING_TEXT_LIMITS.reason} characters for reopening this earning.`);
    return;
  }
  try {
    const data = await reopenEarningService(getParam(req.params.id), req.user!.name || req.user!.email, reason);
    await notifyStudent(data.studentId, `Earning under review again: ${data.platformName}`, `${req.user!.name} reopened the decision on your earning from ${data.platformName}, so it is waiting for a decision again.

Reason: ${reason}`);
    res.json({ data, message: "Earning reopened. It is waiting for a decision again." });
  } catch (err: any) {
    errorResponse(res, err.message || "Couldn't reopen this earning.", err.statusCode || 400);
  }
}

/** A2: GET /earnings/rates: the institution's exchange rates, so the form can show the rupee value before sending. */
export async function getExchangeRatesHandler(_req: Request, res: Response): Promise<void> {
  try {
    res.json({ data: await getExchangeRatesService() });
  } catch (err: any) {
    errorResponse(res, err.message || "Couldn't read the exchange rates.", 500);
  }
}

export async function getPlatformAccountsHandler(req: Request, res: Response): Promise<void> {
  const user = req.user;
  if (!user) {
    errorResponse(res, "Authentication required.", 401);
    return;
  }

  let studentId: string | undefined;

  if (user.role === "STUDENT") {
    studentId = user.studentId || user.id;
    if (!studentId) {
      errorResponse(res, "Authenticated student identity missing.", 403);
      return;
    }
    const requestedStudentId = req.query.studentId as string | undefined;
    if (requestedStudentId && requestedStudentId !== studentId) {
      errorResponse(res, "Forbidden: Students can only view their own platform accounts.", 403);
      return;
    }
  } else {
    const isAuthorized = AUTHORIZED_INSTITUTIONAL_ROLES.includes(user.role);
    if (!isAuthorized) {
      errorResponse(res, `Forbidden: Role '${user.role}' is not authorized to view platform accounts.`, 403);
      return;
    }
    studentId = req.query.studentId as string | undefined;
  }

  try {
    const data = await getPlatformAccountsService(studentId);
    res.json({ data });
  } catch (err: any) {
    errorResponse(res, err.message || "Failed to fetch platform accounts.", 500);
  }
}
