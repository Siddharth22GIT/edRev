import type { NextFunction, Request, Response } from "express";
import type { ActivityAction, ActivityEntry } from "@edurev/types";
import { logActivity } from "../services/activity.service.js";

type Described = Omit<ActivityEntry, "id" | "at" | "actorId" | "actorName" | "actorRole" | "action">;

/**
 * E1 (docs/modules/activity-log.md): logs an action after the route answered successfully (status below 400), using
 * the response body to describe it. One place for the cross-cutting concern, so handlers stay unchanged; a failed
 * or refused request is never logged. Logging is best effort and never delays or breaks the response.
 */
export function recordActivity(action: ActivityAction, describe: (req: Request, body: any) => Described | null) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const original = res.json.bind(res);
    res.json = ((body: unknown) => {
      if (res.statusCode < 400) {
        try {
          const entry = describe(req, body);
          if (entry) void logActivity(req.user, { action, ...entry });
        } catch (error) {
          console.warn(`[activity] could not describe ${action}: ${(error as Error).message}`);
        }
      }
      return original(body);
    }) as Response["json"];
    next();
  };
}
