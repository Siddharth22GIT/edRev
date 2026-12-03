import { Router } from "express";
import { studentActivityHandler } from "../controllers/activity.controller.js";
import {
  deleteStudentPhotoHandler,
  getStudentAchievementsHandler,
  getStudentByIdHandler,
  getStudentPortfolioHandler,
  getStudentReadinessHandler,
  getStudentsHandler,
  getStudentTierHandler,
  getStudentTrainingHandler,
  updateStudentPhotoHandler,
  updateStudentProfileHandler,
  updateStudentTierHandler,
  updateTrainingModuleStatusHandler,
} from "../controllers/student.controller.js";
import { getDeliveryRecordHandler } from "../controllers/delivery.controller.js";
import { completeOnboardingHandler, skipOnboardingHandler } from "../controllers/onboarding.controller.js";
import { authenticate, requirePermission, requireSelfOrPermission } from "../middleware/auth.middleware.js";
import { limitPerUser } from "../middleware/security.middleware.js";

// S9: per-user upload limit (env RATE_LIMIT_UPLOADS overrides)
const uploadLimit = limitPerUser("uploads", 20, 60 * 60 * 1000);

const router = Router();

// Students see only their own record (scoped in the handler); staff see the whole cohort
router.get("/", authenticate, getStudentsHandler);
router.get("/:id", authenticate, requireSelfOrPermission("STUDENT_RECORDS_VIEW"), getStudentByIdHandler);
router.get("/:id/readiness", authenticate, requireSelfOrPermission("STUDENT_RECORDS_VIEW"), getStudentReadinessHandler);
router.get("/:id/tier", authenticate, requireSelfOrPermission("STUDENT_RECORDS_VIEW"), getStudentTierHandler);
router.get("/:id/training", authenticate, requireSelfOrPermission("STUDENT_RECORDS_VIEW"), getStudentTrainingHandler);
// E1: one student's history (tier changes, overrides, confirmations…) for mentors and Administrators
router.get("/:id/activity", authenticate, requirePermission("STUDENT_SUPERVISE"), studentActivityHandler);
router.get("/:id/achievements", authenticate, requireSelfOrPermission("STUDENT_RECORDS_VIEW"), getStudentAchievementsHandler);
router.get("/:id/portfolio", authenticate, requireSelfOrPermission("STUDENT_RECORDS_VIEW"), getStudentPortfolioHandler);
router.get("/:id/delivery-record", authenticate, requireSelfOrPermission("STUDENT_RECORDS_VIEW"), getDeliveryRecordHandler);

// Interactive training update (the student themself, or a mentor/coordinator/faculty/admin)
router.patch("/:id/training/:moduleId", authenticate, requireSelfOrPermission("STUDENT_SUPERVISE"), updateTrainingModuleStatusHandler);

// Own profile details and photo (the student themself, or an administrator)
router.patch("/:id/profile", authenticate, requireSelfOrPermission("PROFILE_EDIT_ANY"), updateStudentProfileHandler);
router.put("/:id/photo", authenticate, requireSelfOrPermission("PROFILE_EDIT_ANY"), uploadLimit, updateStudentPhotoHandler);
router.delete("/:id/photo", authenticate, requireSelfOrPermission("PROFILE_EDIT_ANY"), deleteStudentPhotoHandler);

// First-login onboarding (the student themself, or an administrator on their behalf)
router.put("/:id/onboarding", authenticate, requireSelfOrPermission("PROFILE_EDIT_ANY"), completeOnboardingHandler);
router.post("/:id/onboarding/skip", authenticate, requireSelfOrPermission("PROFILE_EDIT_ANY"), skipOnboardingHandler);

// Admin-only Tier update endpoint
router.patch("/:id/tier", authenticate, requirePermission("TIER_UPDATE"), updateStudentTierHandler);

export default router;
