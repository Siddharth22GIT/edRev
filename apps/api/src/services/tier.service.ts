import { TIER_INFO, type Student, type Tier, type User } from "@edurev/types";
import { students as mockStudents } from "@edurev/mock-data";
import { isDbConnected } from "../config/db.js";
import { StudentModel, TierSuggestionModel } from "../models/index.js";
import { logActivity } from "./activity.service.js";
import { notifyStudent } from "./workload.js";

// C3 (docs/modules/onboarding-and-tiers.md §C3): the one way an official tier changes, by hand or by approving a
// suggestion. A reason is required and kept in the activity log, the change is a conditional update (two
// Administrators at once can't overwrite each other), pending suggestions are resolved, and the student is told (C2).

type Actor = Pick<User, "id" | "name" | "role">;
const label = (t: Tier) => `${t.replace("_", " ")} (${TIER_INFO[t]?.name ?? t})`;

function httpError(message: string, statusCode: number) {
  const err: any = new Error(message);
  err.statusCode = statusCode;
  return err;
}

export async function changeOfficialTierService(
  studentId: string,
  newTier: Tier,
  actor: Actor,
  reason: string,
  options: { viaSuggestionId?: string } = {}
): Promise<Student> {
  let student: Student;
  let from: Tier;
  if (isDbConnected()) {
    const current = await StudentModel.findOne({ id: studentId }, { tier: 1, name: 1 }).lean<Pick<Student, "tier" | "name">>();
    if (!current) throw httpError("Student not found.", 404);
    if (current.tier === newTier) throw httpError(`This student is already ${label(newTier)}.`, 400);
    from = current.tier;
    const updated = await StudentModel.findOneAndUpdate({ id: studentId, tier: from }, { $set: { tier: newTier } }, { new: true }).lean<Student>();
    if (!updated) throw httpError("The tier changed in the meantime. Refresh and check it again.", 409);
    const { _id, __v, ...rest } = updated as Student & { _id?: unknown; __v?: unknown };
    student = rest;
    // Pending suggestions are settled by this decision (the one being approved is settled by its caller)
    const now = new Date().toISOString();
    await TierSuggestionModel.updateMany(
      { studentId, status: "PENDING", ...(options.viaSuggestionId ? { id: { $ne: options.viaSuggestionId } } : {}), suggestedTier: newTier },
      { $set: { status: "APPROVED", decidedBy: actor.name, decidedAt: now } }
    );
    await TierSuggestionModel.updateMany(
      { studentId, status: "PENDING", ...(options.viaSuggestionId ? { id: { $ne: options.viaSuggestionId } } : {}), suggestedTier: { $ne: newTier } },
      { $set: { status: "DISMISSED", decidedBy: `${actor.name} (tier changed by hand)`, decidedAt: now } }
    );
  } else {
    const found = mockStudents.find((st) => st.id === studentId);
    if (!found) throw httpError("Student not found.", 404);
    if (found.tier === newTier) throw httpError(`This student is already ${label(newTier)}.`, 400);
    from = found.tier;
    found.tier = newTier;
    student = found;
  }

  await logActivity(actor, {
    action: "TIER_CHANGED",
    summary: `Changed ${student.name}'s official tier from ${label(from)} to ${label(newTier)}`,
    reason,
    studentId,
    targetType: "student",
    targetId: studentId,
    before: from,
    after: newTier,
  });
  const up = Number(newTier.split("_")[1]) > Number(from.split("_")[1]);
  await notifyStudent(
    studentId,
    up ? `You're now ${label(newTier)}` : `Your official tier changed to ${label(newTier)}`,
    `${actor.name} changed your official tier from ${label(from)} to ${label(newTier)}.\n\nReason: ${reason}${up ? "\n\nWork that needs your new tier is now open to you on the Opportunities page." : ""}`,
    true
  );
  return student;
}
