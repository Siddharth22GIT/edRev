import { Router } from "express";
import {
  createProposalHandler,
  getAcademicSnapshotHandler,
  getAnalyticsHandler,
  getDashboardHandler,
  getProposalsHandler,
  getSettingsHandler,
  updateSettingsHandler,
} from "../controllers/analytics.controller.js";

import { updateAcademicRecordHandler } from "../controllers/delivery.controller.js";
import { recordActivity } from "../middleware/activity.middleware.js";
import { programmeReportHandler, systemStatusHandler } from "../controllers/activity.controller.js";
import { authenticate, requirePermission, requireSelfOrPermission } from "../middleware/auth.middleware.js";

const router = Router();

// Institutional reporting is staff-only (students have their own home and profile)
router.get("/dashboard", authenticate, requirePermission("ANALYTICS_VIEW"), getDashboardHandler);
router.get("/analytics", authenticate, requirePermission("ANALYTICS_VIEW"), getAnalyticsHandler);
// E5: aggregate programme report (CSV, small groups suppressed)
router.get("/analytics/report", authenticate, requirePermission("ANALYTICS_VIEW"), programmeReportHandler);
// E6: deployment health for the Administrator
router.get("/system/status", authenticate, requirePermission("SETTINGS_MANAGE"), systemStatusHandler);
router.get("/proposals", authenticate, getProposalsHandler);
router.post("/proposals", authenticate, requirePermission("PROPOSAL_CREATE"), createProposalHandler);
router.get("/settings", authenticate, getSettingsHandler);
router.put(
  "/settings",
  authenticate,
  requirePermission("SETTINGS_MANAGE"),
  recordActivity("SETTINGS_CHANGED", (req) => ({ summary: `Changed institution settings: ${Object.keys(req.body ?? {}).join(", ")}`, targetType: "settings", targetId: "default" })),
  updateSettingsHandler
);
router.get("/academic/:studentId", authenticate, requireSelfOrPermission("STUDENT_RECORDS_VIEW", "studentId"), getAcademicSnapshotHandler);
router.put(
  "/academic/:studentId",
  authenticate,
  requirePermission("ACADEMIC_RECORD_MANAGE"),
  recordActivity("ACADEMIC_RECORD_UPDATED", (req, body) => ({
    summary: `Recorded the official CGPA of ${req.params.studentId}: ${body?.data?.cgpa ?? req.body?.cgpa}`,
    studentId: String(req.params.studentId),
    targetType: "student",
    targetId: String(req.params.studentId),
    after: body?.data?.cgpa !== undefined ? String(body.data.cgpa) : undefined,
  })),
  updateAcademicRecordHandler
);

export default router;
