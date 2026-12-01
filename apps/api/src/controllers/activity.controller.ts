import type { Request, Response } from "express";
import { activityCsv, isActivityAction, listActivityService } from "../services/activity.service.js";

// E1 (docs/modules/activity-log.md): GET /activity (ACTIVITY_VIEW) and GET /students/:id/activity (STUDENT_SUPERVISE)

const errorResponse = (res: Response, message: string, status = 400) => res.status(status).json({ message });
const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

async function respond(req: Request, res: Response, studentId?: string): Promise<void> {
  const action = text(req.query.action);
  if (action && !isActivityAction(action)) return void errorResponse(res, "Unknown action filter.");
  const before = text(req.query.before);
  if (before && Number.isNaN(Date.parse(before))) return void errorResponse(res, "before must be a date-time.");
  const csv = req.query.format === "csv";
  const limit = csv ? 200 : Number(req.query.limit) || 50;
  try {
    const page = await listActivityService({ studentId: studentId ?? text(req.query.studentId), action: action as never, actorId: text(req.query.actorId), before, limit });
    if (csv) {
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", `attachment; filename="activity-${new Date().toISOString().slice(0, 10)}.csv"`);
      res.send(`﻿${activityCsv(page.entries)}`);
      return;
    }
    res.json({ data: page });
  } catch (err: any) {
    errorResponse(res, err.message || "Couldn't read the activity log.", 500);
  }
}

export const listActivityHandler = (req: Request, res: Response) => respond(req, res);
export const studentActivityHandler = (req: Request, res: Response) => respond(req, res, String(req.params.id));
