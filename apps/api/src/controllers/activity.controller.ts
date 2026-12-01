import type { Request, Response } from "express";
import { activityCsv, isActivityAction, listActivityService } from "../services/activity.service.js";
import { notificationsService } from "../services/notifications.service.js";
import { programmeReportCsv, systemStatusService } from "../services/system.service.js";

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

/** E3: GET /notifications: counts of what is waiting for the signed-in user (role-aware). */
export async function notificationsHandler(req: Request, res: Response): Promise<void> {
  try {
    const items = await notificationsService(req.user!);
    res.json({ data: { items, total: items.reduce((n, i) => n + i.count, 0) } });
  } catch (err: any) {
    errorResponse(res, err.message || "Couldn't load notifications.", 500);
  }
}

/** E6: GET /system/status (SETTINGS_MANAGE). */
export async function systemStatusHandler(_req: Request, res: Response): Promise<void> {
  try {
    res.json({ data: await systemStatusService() });
  } catch (err: any) {
    errorResponse(res, err.message || "Couldn't read the system status.", 500);
  }
}

/** E5: GET /analytics/report (ANALYTICS_VIEW): the aggregate programme report as CSV. */
export async function programmeReportHandler(_req: Request, res: Response): Promise<void> {
  try {
    const csv = await programmeReportCsv();
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="programme-report-${new Date().toISOString().slice(0, 10)}.csv"`);
    res.send(`﻿${csv}`);
  } catch (err: any) {
    errorResponse(res, err.message || "Couldn't build the report.", 500);
  }
}
