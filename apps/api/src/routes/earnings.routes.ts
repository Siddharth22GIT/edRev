import { Router } from "express";
import {
  getEarningsHandler,
  getEarningsSummaryHandler,
  getExchangeRatesHandler,
  getPlatformAccountsHandler,
  reopenEarningHandler,
  submitEarningHandler,
  verifyEarningHandler,
} from "../controllers/earnings.controller.js";
import { recordActivity } from "../middleware/activity.middleware.js";
import { authenticate, requirePermission } from "../middleware/auth.middleware.js";
import { limitPerUser } from "../middleware/security.middleware.js";

// S9: per-user write limits (env RATE_LIMIT_EARNINGS overrides)
const earningLimit = limitPerUser("earnings", 30, 60 * 60 * 1000);

const router = Router();

// Specific sub-paths must be registered before parameterized paths
router.get("/earnings/summary", authenticate, getEarningsSummaryHandler);
router.get("/earnings/rates", authenticate, getExchangeRatesHandler);
router.get("/earnings", authenticate, getEarningsHandler);
router.post("/earnings", authenticate, requirePermission("EARNINGS_SUBMIT"), earningLimit, submitEarningHandler);
router.patch(
  "/earnings/:id/verify",
  authenticate,
  requirePermission("EARNINGS_VERIFY"),
  // E1: decisions are logged without amounts (earnings stay private); C2 messages the student (controller)
  recordActivity("EARNING_VERIFIED", (_req, body) =>
    body?.data?.verificationStatus === "VERIFIED"
      ? { summary: `Verified an earning from ${body.data.platformName}${body.data.rateCorrectedFrom !== undefined ? " (rate corrected)" : ""}`, studentId: body.data.studentId, targetType: "earning", targetId: body.data.id }
      : null
  ),
  recordActivity("EARNING_REJECTED", (_req, body) =>
    body?.data?.verificationStatus === "REJECTED"
      ? { summary: `Rejected an earning from ${body.data.platformName}`, reason: body.data.rejectionReason, studentId: body.data.studentId, targetType: "earning", targetId: body.data.id }
      : null
  ),
  verifyEarningHandler
);
// C6: reopen a decided earning with a reason
router.post(
  "/earnings/:id/reopen",
  authenticate,
  requirePermission("EARNINGS_VERIFY"),
  limitPerUser("earning-reopen", 60, 60 * 60 * 1000),
  recordActivity("EARNING_REOPENED", (req, body) => ({ summary: `Reopened a decided earning from ${body?.data?.platformName}`, reason: req.body?.reason, studentId: body?.data?.studentId, targetType: "earning", targetId: body?.data?.id })),
  reopenEarningHandler
);

router.get("/platform-accounts", authenticate, getPlatformAccountsHandler);

export default router;
