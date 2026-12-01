import { Router } from "express";
import { approveSignupHandler, listSignupRequestsHandler, rejectSignupHandler } from "../controllers/signup.controller.js";
import { recordActivity } from "../middleware/activity.middleware.js";
import { authenticate, requirePermission } from "../middleware/auth.middleware.js";

const router = Router();

// Only Cell Coordinators and Administrators review student sign-ups
router.get("/", authenticate, requirePermission("SIGNUP_REVIEW"), listSignupRequestsHandler);
router.post(
  "/:id/approve",
  authenticate,
  requirePermission("SIGNUP_REVIEW"),
  recordActivity("SIGNUP_APPROVED", (_req, body) => ({ summary: `Approved the sign-up of ${body?.data?.name ?? "a student"} (${body?.data?.registrationNumber ?? ""})`, studentId: body?.data?.studentId, targetType: "signup", targetId: body?.data?.userId })),
  approveSignupHandler
);
router.post(
  "/:id/reject",
  authenticate,
  requirePermission("SIGNUP_REVIEW"),
  recordActivity("SIGNUP_REJECTED", (req, body) => ({ summary: `Rejected the sign-up of ${body?.data?.name ?? "a student"} (${body?.data?.registrationNumber ?? ""})`, reason: req.body?.reason, targetType: "signup", targetId: body?.data?.userId })),
  rejectSignupHandler
);

export default router;
