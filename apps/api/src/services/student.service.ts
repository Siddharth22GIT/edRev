import type { AcademicSnapshot, HourLog, SafeguardCheck, Student, StudentProfileUpdate, Tier, TierSummary, TrainingModule } from "@edurev/types";
import {
  academicSnapshots as mockAcademicSnapshots,
  getStudent as mockGetStudent,
  getStudentTier as mockGetStudentTier,
  hourLogs as mockHourLogs,
  students as mockStudents,
  tierRank,
  trainingModules as mockTrainingModules,
} from "@edurev/mock-data";
import { isDbConnected } from "../config/db.js";
import {
  AcademicSnapshotModel,
  BlackoutPeriodModel,
  HourLogModel,
  StudentModel,
  TrainingModuleModel,
} from "../models/index.js";
import { checkSafeguardsService } from "./safeguard.service.js";

export async function getStudentsService(): Promise<Student[]> {
  if (isDbConnected()) {
    const list = await StudentModel.find().lean();
    return list.map((item) => stripMongoFields<Student>(item));
  }
  return mockStudents;
}

export async function getStudentByIdService(id: string): Promise<Student | null> {
  if (isDbConnected()) {
    const student = await StudentModel.findOne({ id }).lean();
    return student ? stripMongoFields<Student>(student) : null;
  }
  return mockGetStudent(id) ?? null;
}

export async function getStudentTierService(id: string): Promise<TierSummary | null> {
  if (isDbConnected()) {
    const student = await StudentModel.findOne({ id }).lean<Student>();
    if (!student) return null;

    const modules = await TrainingModuleModel.find({ studentId: id }).lean<TrainingModule[]>();
    const completedCount = modules.filter((m) => m.status === "COMPLETED").length;
    const progressPercentage = modules.length > 0 ? Math.round((completedCount / modules.length) * 100) : student.trainingProgress;

    const rank = tierRank[student.tier as Tier] || 1;
    const nextTier: Tier | null = rank < 4 ? (`TIER_${rank + 1}` as Tier) : null;

    return {
      studentId: id,
      currentTier: student.tier,
      nextTier,
      progressToNextTier: progressPercentage,
      completedTraining: student.projectsCompleted,
      requirements: [
        { label: "Complete training modules", completed: progressPercentage >= 60 },
        { label: "Meet academic eligibility", completed: student.cgpa >= 7 },
        { label: "Complete portfolio work", completed: student.projectsCompleted >= 3 },
      ],
    };
  }

  return mockGetStudentTier(id) ?? null;
}

export async function getStudentTrainingService(id: string): Promise<TrainingModule[]> {
  if (isDbConnected()) {
    const modules = await TrainingModuleModel.find({ studentId: id }).lean();
    return modules.map((item) => stripMongoFields<TrainingModule>(item));
  }
  return mockTrainingModules[id] ?? [];
}

/** A4: what a training change did, so the screen can say "sent to your mentor" instead of "completed". */
export type TrainingOutcome = "UPDATED" | "COMPLETION_REQUESTED" | "CONFIRMED" | "SENT_BACK";

/**
 * A4 (R-03): a student may move their own module to NOT_STARTED / IN_PROGRESS and *ask* for completion; only a
 * mentor (STUDENT_SUPERVISE) marks it COMPLETED (recording who and when). Training % (and so tier suggestions) counts
 * COMPLETED modules only. Modules completed before this change keep counting. Progress is recalculated in one update.
 */
export async function updateTrainingModuleStatusService(
  studentId: string,
  moduleId: string,
  status: "COMPLETED" | "IN_PROGRESS" | "NOT_STARTED",
  actor: { name: string; supervisor: boolean } = { name: "Staff", supervisor: true }
): Promise<{ modules: TrainingModule[]; outcome: TrainingOutcome }> {
  const now = new Date().toISOString();
  const current = isDbConnected()
    ? await TrainingModuleModel.findOne({ studentId, id: moduleId }).lean<TrainingModule>()
    : (mockTrainingModules[studentId] || []).find((x) => x.id === moduleId) ?? null;
  if (!current) {
    const err: any = new Error("Training module not found.");
    err.statusCode = 404;
    throw err;
  }

  let set: Partial<TrainingModule>;
  let unset: Array<keyof TrainingModule> = [];
  let outcome: TrainingOutcome = "UPDATED";
  if (status === "COMPLETED" && !actor.supervisor) {
    if (current.status === "COMPLETED") return { modules: await getStudentTrainingService(studentId), outcome: "UPDATED" };
    // A student's "complete" is a request; it doesn't count until a mentor confirms
    set = { status: "IN_PROGRESS", completionPercentage: Math.max(current.completionPercentage, 50), completionRequestedAt: now };
    outcome = "COMPLETION_REQUESTED";
  } else if (status === "COMPLETED") {
    set = { status: "COMPLETED", completionPercentage: 100, confirmedBy: actor.name, confirmedAt: now };
    unset = ["completionRequestedAt"];
    outcome = "CONFIRMED";
  } else {
    set = { status, completionPercentage: status === "IN_PROGRESS" ? Math.min(Math.max(current.completionPercentage, 50), 90) : 0 };
    unset = ["completionRequestedAt", "confirmedBy", "confirmedAt"];
    if (actor.supervisor && current.completionRequestedAt) outcome = "SENT_BACK";
  }

  if (isDbConnected()) {
    await TrainingModuleModel.updateOne({ studentId, id: moduleId }, { $set: set, ...(unset.length ? { $unset: Object.fromEntries(unset.map((k) => [k, 1])) } : {}) });
    // Supporting info only (never changes the official tier): COMPLETED ÷ all modules, saved in one update
    const [counts] = await TrainingModuleModel.aggregate<{ total: number; done: number }>([
      { $match: { studentId } },
      { $group: { _id: null, total: { $sum: 1 }, done: { $sum: { $cond: [{ $eq: ["$status", "COMPLETED"] }, 1, 0] } } } },
    ]);
    const pct = counts?.total ? Math.round((counts.done / counts.total) * 100) : 0;
    await StudentModel.updateOne({ id: studentId }, { $set: { trainingProgress: pct, progress: pct } });
  } else {
    const m = current as TrainingModule;
    Object.assign(m, set);
    for (const k of unset) delete m[k];
    const modules = mockTrainingModules[studentId] || [];
    const pct = modules.length ? Math.round((modules.filter((x) => x.status === "COMPLETED").length / modules.length) * 100) : 0;
    const student = mockStudents.find((st) => st.id === studentId);
    if (student) {
      student.trainingProgress = pct;
      student.progress = pct;
    }
  }
  return { modules: await getStudentTrainingService(studentId), outcome };
}

export interface StudentReadinessSummary {
  student: Student;
  academic: AcademicSnapshot | null;
  training: {
    modules: TrainingModule[];
    completedCount: number;
    totalCount: number;
    progressPercentage: number;
  };
  hours: HourLog | null;
  blackoutActive: boolean;
  safeguardCheck: SafeguardCheck;
}

export async function getStudentReadinessService(id: string): Promise<StudentReadinessSummary | null> {
  const student = await getStudentByIdService(id);
  if (!student) return null;

  let academic: AcademicSnapshot | null = null;
  let hours: HourLog | null = null;
  let blackoutActive = false;
  let trainingModulesList: TrainingModule[] = [];

  if (isDbConnected()) {
    const [acadDoc, hourDoc, blackouts, trainDocs] = await Promise.all([
      AcademicSnapshotModel.findOne({ studentId: id }).lean(),
      HourLogModel.findOne({ studentId: id }).lean(),
      BlackoutPeriodModel.find().lean(),
      TrainingModuleModel.find({ studentId: id }).lean(),
    ]);

    academic = acadDoc ? stripMongoFields<AcademicSnapshot>(acadDoc) : null;
    hours = hourDoc ? stripMongoFields<HourLog>(hourDoc) : null;
    const now = new Date();
    blackoutActive = blackouts.some((b: any) => now >= new Date(b.startDate) && now <= new Date(b.endDate));
    trainingModulesList = trainDocs.map((item) => stripMongoFields<TrainingModule>(item));
  } else {
    academic = mockAcademicSnapshots.find((a) => a.studentId === id) || null;
    hours = mockHourLogs.find((h) => h.studentId === id) || null;
    trainingModulesList = mockTrainingModules[id] || [];
  }

  const safeguardCheck = await checkSafeguardsService(id);
  const completedCount = trainingModulesList.filter((m) => m.status === "COMPLETED").length;
  const totalCount = trainingModulesList.length;
  const progressPercentage = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : student.trainingProgress;

  return {
    student,
    academic,
    training: {
      modules: trainingModulesList,
      completedCount,
      totalCount,
      progressPercentage,
    },
    hours,
    blackoutActive,
    safeguardCheck,
  };
}

export async function updateStudentTierService(id: string, newTier: Tier): Promise<Student> {
  if (isDbConnected()) {
    const student = await StudentModel.findOne({ id });
    if (!student) {
      const err: any = new Error("Student not found.");
      err.statusCode = 404;
      throw err;
    }
    student.tier = newTier;
    await student.save();
    return stripMongoFields<Student>(student.toObject());
  }

  const student = mockStudents.find((s) => s.id === id);
  if (!student) {
    const err: any = new Error("Student not found.");
    err.statusCode = 404;
    throw err;
  }
  student.tier = newTier;
  return student;
}

/**
 * Applies a student's own profile edits. Only bio, phone, location and skills can change here;
 * tier, CGPA, earnings and identity fields are never touched (input is validated by the controller).
 */
export async function updateStudentProfileService(id: string, update: StudentProfileUpdate): Promise<Student> {
  const fields: StudentProfileUpdate = {};
  for (const key of ["bio", "phone", "location", "skills"] as const) {
    if (update[key] !== undefined) (fields as any)[key] = update[key];
  }

  if (isDbConnected()) {
    const student = await StudentModel.findOne({ id });
    if (!student) throw notFound();
    student.set(fields);
    await student.save();
    return stripMongoFields<Student>(student.toObject());
  }

  const student = mockStudents.find((s) => s.id === id);
  if (!student) throw notFound();
  Object.assign(student, fields);
  return student;
}

/** Sets (or, with null, removes) a student's profile photo. The data URL is validated by the controller. */
export async function updateStudentPhotoService(id: string, photoUrl: string | null): Promise<Student> {
  if (isDbConnected()) {
    const student = await StudentModel.findOne({ id });
    if (!student) throw notFound();
    if (photoUrl) student.set({ photoUrl });
    else student.set({ photoUrl: undefined });
    await student.save();
    return stripMongoFields<Student>(student.toObject());
  }

  const student = mockStudents.find((s) => s.id === id);
  if (!student) throw notFound();
  if (photoUrl) student.photoUrl = photoUrl;
  else delete student.photoUrl;
  return student;
}

function notFound() {
  const err: any = new Error("Student not found.");
  err.statusCode = 404;
  return err;
}

function stripMongoFields<T>(obj: any): T {
  if (!obj) return obj as T;
  const { _id, __v, ...rest } = obj;
  return rest as T;
}
