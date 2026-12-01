import { Router } from "express";
import { listActivityHandler } from "../controllers/activity.controller.js";
import { authenticate, requirePermission } from "../middleware/auth.middleware.js";

// E1: the institution-wide activity log (Dean, Administrator)
const router = Router();
router.get("/", authenticate, requirePermission("ACTIVITY_VIEW"), listActivityHandler);
export default router;
