import { randomUUID } from "node:crypto";
import { ACTIVITY_ACTIONS, ACTIVITY_LABELS, type ActivityAction, type ActivityEntry, type ActivityPage, type User } from "@edurev/types";
import { isDbConnected } from "../config/db.js";
import { ActivityModel } from "../models/index.js";
import { createdDuringTests, trackingTestRecords } from "../utils/test-tracking.js";

// E1 (docs/modules/activity-log.md): who changed what, when and why. Writing is best effort: a failed log entry never
// undoes or blocks the action itself (it is logged to the console instead).

type Actor = Pick<User, "id" | "name" | "role">;
const mockActivity: ActivityEntry[] = [];
const MAX_MOCK = 500;

export async function logActivity(actor: Actor | undefined, entry: Omit<ActivityEntry, "id" | "at" | "actorId" | "actorName" | "actorRole">): Promise<void> {
  const record: ActivityEntry = {
    id: `act-${randomUUID()}`,
    at: new Date().toISOString(),
    actorId: actor?.id ?? "system",
    actorName: actor?.name ?? "System",
    actorRole: actor?.role ?? "SYSTEM",
    ...entry,
    summary: entry.summary.slice(0, 300),
    ...(entry.reason ? { reason: entry.reason.slice(0, 300) } : {}),
  };
  try {
    if (trackingTestRecords()) createdDuringTests.activity.add(record.id);
    if (isDbConnected()) await ActivityModel.create(record);
    else {
      mockActivity.unshift(record);
      mockActivity.length = Math.min(mockActivity.length, MAX_MOCK);
    }
  } catch (error) {
    console.warn(`[activity] could not log ${entry.action}: ${(error as Error).message}`);
  }
}

export interface ActivityQuery {
  studentId?: string;
  action?: ActivityAction;
  actorId?: string;
  /** Cursor: only entries older than this time (ISO). */
  before?: string;
  limit?: number;
}

/** Newest first, `limit` (1–200, default 50) at a time, with a cursor for the next page. */
export async function listActivityService(q: ActivityQuery): Promise<ActivityPage> {
  const limit = Math.min(Math.max(q.limit ?? 50, 1), 200);
  const filter: Record<string, unknown> = {};
  if (q.studentId) filter.studentId = q.studentId;
  if (q.action) filter.action = q.action;
  if (q.actorId) filter.actorId = q.actorId;
  if (q.before) filter.at = { $lt: q.before };
  let rows: ActivityEntry[];
  if (isDbConnected()) {
    rows = (await ActivityModel.find(filter).sort({ at: -1, id: -1 }).limit(limit + 1).lean<Array<ActivityEntry & { _id?: unknown; __v?: unknown }>>()).map(({ _id, __v, ...rest }) => rest);
  } else {
    rows = mockActivity
      .filter((e) => (!q.studentId || e.studentId === q.studentId) && (!q.action || e.action === q.action) && (!q.actorId || e.actorId === q.actorId) && (!q.before || e.at < q.before))
      .slice(0, limit + 1);
  }
  const more = rows.length > limit;
  const entries = rows.slice(0, limit);
  return { entries, nextBefore: more ? entries[entries.length - 1].at : null };
}

export const isActivityAction = (value: unknown): value is ActivityAction => typeof value === "string" && (ACTIVITY_ACTIONS as readonly string[]).includes(value);

/** CSV of the entries (spreadsheet-safe: a cell starting with = + - @ gets a leading apostrophe). */
export function activityCsv(entries: ActivityEntry[]): string {
  const cell = (value: string | undefined) => {
    let v = value ?? "";
    if (/^[=+\-@]/.test(v)) v = `'${v}`;
    return `"${v.replace(/"/g, '""')}"`;
  };
  const head = ["When", "Action", "By", "Role", "Summary", "Reason", "Student", "Before", "After"].map(cell).join(",");
  const lines = entries.map((e) => [e.at, ACTIVITY_LABELS[e.action] ?? e.action, e.actorName, e.actorRole, e.summary, e.reason, e.studentId, e.before, e.after].map(cell).join(","));
  return [head, ...lines].join("\r\n");
}

/** Test helper: removes the entries this test process created (see utils/test-tracking.ts). */
export async function deleteTrackedActivity(): Promise<void> {
  const ids = [...createdDuringTests.activity];
  createdDuringTests.activity.clear();
  if (ids.length === 0) return;
  if (isDbConnected()) await ActivityModel.deleteMany({ id: { $in: ids } });
  else for (let i = mockActivity.length - 1; i >= 0; i--) if (ids.includes(mockActivity[i].id)) mockActivity.splice(i, 1);
}

/** Test helper: removes entries a test created. */
export async function deleteActivityFor(filter: { studentId?: string; actorId?: string; summaryPrefix?: string }): Promise<void> {
  if (isDbConnected()) {
    const q: Record<string, unknown> = {};
    if (filter.studentId) q.studentId = filter.studentId;
    if (filter.actorId) q.actorId = filter.actorId;
    if (filter.summaryPrefix) q.summary = new RegExp(`^${filter.summaryPrefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);
    if (Object.keys(q).length) await ActivityModel.deleteMany(q);
    return;
  }
  for (let i = mockActivity.length - 1; i >= 0; i--) {
    const e = mockActivity[i];
    if ((filter.studentId && e.studentId === filter.studentId) || (filter.actorId && e.actorId === filter.actorId) || (filter.summaryPrefix && e.summary.startsWith(filter.summaryPrefix))) mockActivity.splice(i, 1);
  }
}
