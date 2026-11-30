import bcrypt from "bcryptjs";
import {
  admissionYearProblem,
  CATALOG_NAME_PATTERN,
  catalogProblems,
  DEFAULT_SIGNUP_SETTINGS,
  effectiveCatalog,
  matchCourse,
  matchProgram,
  MAX_DURATION_YEARS,
  MIN_DURATION_YEARS,
  tidyName,
  yearOfStudy,
  type AccountStatus,
  type CatalogCourse,
  type SignupCatalog,
  type SignupRequest,
  type SignupSubmission,
  type User,
} from "@edurev/types";
import { isDbConnected } from "../config/db.js";
import { AcademicSnapshotModel, HourLogModel, StudentModel, UserModel } from "../models/index.js";
import { getSettingsService, updateSettingsService } from "./analytics.service.js";
import { currentAcademicYear, dateInTimeZone, getInstitutionTimeZone } from "../utils/time.js";
import { needsEmailVerification, sendSignupCode } from "./email-codes.service.js";
import { deleteCodesFor } from "./otp.service.js";

const MAX_ATTEMPTS = 3;

function httpError(message: string, statusCode: number) {
  const err: any = new Error(message);
  err.statusCode = statusCode;
  return err;
}

/**
 * Public sign-up configuration: whether sign-ups are open, which email domains are allowed and, for the form
 * (docs/modules/signup-details.md), the course → program list and the current academic year.
 */
export async function getSignupConfigService(): Promise<{ enabled: boolean; domains: string[]; catalog: SignupCatalog; academicYear: number }> {
  const settings = await getSettingsService();
  return {
    enabled: isDbConnected() && (settings.signupEnabled ?? DEFAULT_SIGNUP_SETTINGS.signupEnabled),
    domains: settings.allowedSignupDomains?.length ? settings.allowedSignupDomains : DEFAULT_SIGNUP_SETTINGS.allowedSignupDomains,
    catalog: effectiveCatalog(settings.signupCatalog),
    academicYear: await currentAcademicYear(),
  };
}

export interface ResolvedSignupDetails {
  course: string;
  program: string;
  year: number;
  admissionYear?: number;
  lateralEntry?: boolean;
  durationYears?: number;
  needsReview: ("course" | "program")[];
}

type DetailsInput = Pick<SignupSubmission, "course" | "program" | "year" | "admissionYear" | "lateralEntry" | "durationYears" | "courseIsOther" | "programIsOther">;

/**
 * Sign-up details (docs/modules/signup-details.md): matches the course and program to the list (case and spaces
 * ignored, SD-04), accepts typed-in names when marked "not listed" (SD-01 / SD-02) and tags them for review,
 * tags a listed program under the wrong course (SD-03), and turns the admission year into the year of study
 * (SD-06..SD-09). Requests without an admission year keep the old `year` (SD-11).
 */
export function resolveSignupDetails(input: DetailsInput, catalog: SignupCatalog, academicYear: number): ResolvedSignupDetails {
  const needsReview: ("course" | "program")[] = [];
  const typedCourse = tidyName(String(input.course ?? ""));
  let course: CatalogCourse | null = matchCourse(catalog, typedCourse);
  let courseName: string;
  let durationYears: number | undefined;
  if (course) {
    courseName = course.name;
    durationYears = course.durationYears;
  } else if (input.courseIsOther) {
    if (!CATALOG_NAME_PATTERN.test(typedCourse)) throw httpError("Course name must be 2 to 60 letters or digits (also allowed: . & ( ) ' / , + -).", 400);
    if (!Number.isInteger(input.durationYears) || input.durationYears! < MIN_DURATION_YEARS || input.durationYears! > MAX_DURATION_YEARS) {
      throw httpError(`Course length must be ${MIN_DURATION_YEARS} to ${MAX_DURATION_YEARS} years.`, 400);
    }
    courseName = typedCourse;
    durationYears = input.durationYears;
    needsReview.push("course");
  } else {
    throw httpError("Please choose your course from the list, or choose “My course isn't listed”.", 400);
  }

  const typedProgram = tidyName(String(input.program ?? ""));
  const program = matchProgram(catalog, typedProgram, course);
  let programName: string;
  if (program) {
    programName = program.name;
    if (!program.underCourse) needsReview.push("program");
  } else if (input.programIsOther) {
    if (!CATALOG_NAME_PATTERN.test(typedProgram)) throw httpError("Program name must be 2 to 60 letters or digits (also allowed: . & ( ) ' / , + -).", 400);
    programName = typedProgram;
    needsReview.push("program");
  } else {
    throw httpError("Please choose your program from the list, or choose “My program isn't listed”.", 400);
  }

  if (input.admissionYear !== undefined && input.admissionYear !== null) {
    const yearInput = { admissionYear: Number(input.admissionYear), durationYears: durationYears!, lateralEntry: input.lateralEntry === true };
    const problem = admissionYearProblem(yearInput, academicYear);
    if (problem) throw httpError(problem, 400);
    return { course: courseName, program: programName, year: yearOfStudy(yearInput, academicYear), admissionYear: yearInput.admissionYear, lateralEntry: yearInput.lateralEntry, durationYears, needsReview };
  }
  if (!Number.isInteger(input.year) || input.year < 1 || input.year > 5) throw httpError("Year must be between 1 and 5.", 400);
  return { course: courseName, program: programName, year: input.year, durationYears, needsReview };
}

function isDuplicateKey(err: any): boolean {
  return err?.code === 11000;
}

function registrationTaken() {
  return httpError("This registration number is already registered. Please contact your cell coordinator.", 409);
}

/**
 * Creates (or re-opens, after a rejection) a PENDING student account. Duplicate or already-active emails get
 * the same neutral "received" outcome so the form cannot be used to discover who has an account.
 * Input is validated by the controller; the role is always STUDENT.
 */
export async function signupService(input: SignupSubmission): Promise<void> {
  if (!isDbConnected()) throw httpError("Sign-up isn't available in demo data mode (no database is connected).", 503);

  const config = await getSignupConfigService();
  if (!config.enabled) throw httpError("Sign-ups are currently closed. Please contact your cell coordinator.", 403);

  const email = input.email.trim().toLowerCase();
  const domain = email.split("@")[1];
  if (!config.domains.includes(domain)) throw httpError(`Please use your college email (${config.domains.map((d) => `@${d}`).join(" or ")}).`, 400);

  const registrationNumber = input.registrationNumber.trim().toUpperCase();
  const existing = await UserModel.findOne({ email });

  // Registration numbers are unique across sign-ups and student records
  const [regUser, regStudent] = await Promise.all([
    UserModel.findOne({ "signup.registrationNumber": registrationNumber }).lean<User>(),
    StudentModel.findOne({ registrationNumber }).lean(),
  ]);
  if (regStudent || (regUser && regUser.email !== email)) throw registrationTaken();

  // Sign-up details (docs/modules/signup-details.md): list matching, "not listed" values and the year of study
  const resolved = resolveSignupDetails(input, config.catalog, config.academicYear);
  const details = {
    registrationNumber,
    program: resolved.program,
    course: resolved.course,
    year: resolved.year,
    requestedAt: new Date().toISOString(),
    ...(resolved.admissionYear !== undefined ? { admissionYear: resolved.admissionYear, lateralEntry: resolved.lateralEntry } : {}),
    ...(resolved.durationYears !== undefined ? { durationYears: resolved.durationYears } : {}),
    ...(resolved.needsReview.length ? { needsReview: resolved.needsReview } : {}),
  };

  if (existing) {
    const attempts = existing.signup?.attempts ?? 0;

    // Email codes (VERIFY-03): nobody has proven this mailbox yet, so the latest form replaces the details and
    // password, and a code goes out again. Verifying needs that latest password.
    if (needsEmailVerification(existing.toObject())) {
      existing.set({
        name: input.name.trim(),
        passwordHash: await bcrypt.hash(input.password, 10),
        signup: { ...details, attempts: Math.max(attempts, 1), verificationRequired: true },
      });
      try {
        await existing.save();
      } catch (err) {
        if (isDuplicateKey(err)) throw registrationTaken();
        throw err;
      }
      await sendSignupCode({ id: existing.id, name: existing.name, email });
      return;
    }

    // Only a rejected request can be re-submitted, and only a few times. Anything else stays silent.
    if (existing.status !== "REJECTED" || attempts >= MAX_ATTEMPTS) return;
    // VERIFY-07: an email verified earlier stays verified; otherwise the student verifies it now
    const verifiedAt: string | undefined = existing.signup?.emailVerifiedAt;
    existing.set({
      name: input.name.trim(),
      passwordHash: await bcrypt.hash(input.password, 10),
      status: "PENDING_APPROVAL",
      signup: { ...details, attempts: attempts + 1, verificationRequired: true, ...(verifiedAt ? { emailVerifiedAt: verifiedAt } : {}) },
    });
    try {
      await existing.save();
    } catch (err) {
      if (isDuplicateKey(err)) throw registrationTaken();
      throw err;
    }
    if (!verifiedAt) await sendSignupCode({ id: existing.id, name: existing.name, email });
    return;
  }

  const id = `usr-${registrationNumber.toLowerCase()}`;
  try {
    await UserModel.create({
      id,
      name: input.name.trim(),
      email,
      passwordHash: await bcrypt.hash(input.password, 10),
      role: "STUDENT",
      status: "PENDING_APPROVAL",
      // Email codes: hidden from the coordinator until the student types the code sent to this mailbox
      signup: { ...details, attempts: 1, verificationRequired: true },
    });
  } catch (err: any) {
    // A concurrent request may have won the race: same email → silent, same registration number → conflict
    if (isDuplicateKey(err)) {
      if (err.keyPattern?.email) return;
      throw registrationTaken();
    }
    throw err;
  }
  await sendSignupCode({ id, name: input.name.trim(), email });
}

function toRequest(user: User): SignupRequest {
  const s = user.signup!;
  return {
    userId: user.id,
    name: user.name,
    email: user.email,
    registrationNumber: s.registrationNumber,
    program: s.program,
    course: s.course,
    year: s.year,
    status: (user.status ?? "ACTIVE") as AccountStatus,
    requestedAt: s.requestedAt,
    attempts: s.attempts,
    decidedBy: s.decidedBy,
    decidedAt: s.decidedAt,
    rejectionReason: s.rejectionReason,
    studentId: user.studentId,
    ...(s.emailVerifiedAt ? { emailVerifiedAt: s.emailVerifiedAt } : {}),
    ...(s.admissionYear !== undefined ? { admissionYear: s.admissionYear, lateralEntry: Boolean(s.lateralEntry) } : {}),
    ...(s.durationYears !== undefined ? { durationYears: s.durationYears } : {}),
    ...(s.needsReview?.length ? { needsReview: [...s.needsReview] } : {}),
  };
}

export async function listSignupRequestsService(status?: AccountStatus): Promise<SignupRequest[]> {
  if (!isDbConnected()) return [];
  // Email codes (VERIFY-05): a sign-up that hasn't verified its email isn't shown to reviewers yet
  const filter: Record<string, unknown> = {
    "signup.registrationNumber": { $exists: true },
    $nor: [{ status: "PENDING_APPROVAL", "signup.verificationRequired": true, "signup.emailVerifiedAt": { $exists: false } }],
  };
  if (status) filter.status = status;
  const users = await UserModel.find(filter).sort({ "signup.requestedAt": -1 }).lean<User[]>();
  return users.map(toRequest);
}

function isoWeek(date = new Date()): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

async function pendingUser(userId: string) {
  if (!isDbConnected()) throw httpError("Sign-up requests aren't available in demo data mode.", 503);
  const user = await UserModel.findOne({ id: userId });
  if (!user || !user.signup?.registrationNumber) throw httpError("Sign-up request not found.", 404);
  if (user.status !== "PENDING_APPROVAL") throw httpError(`This request was already ${user.status === "ACTIVE" ? "approved" : "rejected"}.`, 409);
  if (needsEmailVerification(user.toObject())) throw httpError("The student hasn't verified their email yet.", 409);
  return user;
}

/**
 * Approves a sign-up: creates the student record at TIER_1 with an academic record that blocks allocation
 * until a Faculty Director enters the official CGPA, and activates the account.
 */
export interface ApproveOptions {
  /** SD-12: the coordinator's corrections (validated like a sign-up; typed-in names allowed). */
  details?: Partial<Pick<SignupSubmission, "course" | "program" | "admissionYear" | "lateralEntry" | "durationYears" | "year">>;
  /** SD-13: add a typed-in course / program to the list (Administrator only). */
  addToCatalog?: boolean;
  /** Whether the approver may change the list (SETTINGS_MANAGE). */
  canEditCatalog?: boolean;
}

/** SD-13: adds a course and/or program to the saved list (keeps it valid). */
async function addToCatalog(courseName: string, programName: string, durationYears: number): Promise<void> {
  const settings = await getSettingsService();
  const catalog: SignupCatalog = JSON.parse(JSON.stringify(effectiveCatalog(settings.signupCatalog)));
  let course = matchCourse(catalog, courseName);
  if (!course) {
    course = { name: courseName, durationYears, programs: [] };
    catalog.courses.push(course);
  }
  if (!course.programs.some((p) => tidyName(p).toLowerCase() === tidyName(programName).toLowerCase())) course.programs.push(programName);
  const checked = catalogProblems(catalog);
  if (!checked.catalog) throw httpError(checked.problems.join(" "), 400);
  await updateSettingsService({ signupCatalog: checked.catalog });
}

/** A10: a claim older than this is treated as abandoned (the server stopped half-way), so the request isn't stuck. */
const CLAIM_TTL_MS = 2 * 60 * 1000;
const unclaimed = (now: Date) => ({ $or: [{ "signup.decidingAt": { $exists: false } }, { "signup.decidingAt": { $lt: new Date(now.getTime() - CLAIM_TTL_MS).toISOString() } }] });

/**
 * A10 (R-06): approving claims the request first, in one conditional update, so two staff deciding at the same
 * moment can't both act (the second gets 409). The claim is released if anything fails.
 */
async function claimRequest(userId: string, decidedBy: string): Promise<string> {
  const claimedAt = new Date();
  const claimed = await UserModel.findOneAndUpdate(
    { id: userId, status: "PENDING_APPROVAL", ...unclaimed(claimedAt) },
    { $set: { "signup.decidingAt": claimedAt.toISOString(), "signup.decidingBy": decidedBy } },
    { new: true }
  );
  if (!claimed) {
    const current = await UserModel.findOne({ id: userId }).lean<{ status?: string }>();
    if (current?.status && current.status !== "PENDING_APPROVAL") throw httpError(`This request was already ${current.status === "ACTIVE" ? "approved" : "rejected"}.`, 409);
    throw httpError("Someone else is deciding this request right now. Refresh in a moment.", 409);
  }
  return claimedAt.toISOString();
}

async function releaseClaim(userId: string, claimedAt: string): Promise<void> {
  await UserModel.updateOne({ id: userId, "signup.decidingAt": claimedAt }, { $unset: { "signup.decidingAt": 1, "signup.decidingBy": 1 } }).catch(() => undefined);
}

export async function approveSignupService(userId: string, decidedBy: string, options: ApproveOptions = {}): Promise<SignupRequest> {
  const user = await pendingUser(userId);
  const claimedAt = await claimRequest(userId, decidedBy);
  try {
    return await approveClaimed(user, decidedBy, options, claimedAt);
  } catch (error) {
    await releaseClaim(userId, claimedAt);
    throw error;
  }
}

async function approveClaimed(user: Awaited<ReturnType<typeof pendingUser>>, decidedBy: string, options: ApproveOptions, claimedAt: string): Promise<SignupRequest> {
  const userId = user.id as string;
  const s = user.signup!;

  // Sign-up details (SD-12 / SD-13): the coordinator may correct the course, program and admission year
  let final = { course: s.course, program: s.program, year: s.year, admissionYear: s.admissionYear as number | undefined, lateralEntry: s.lateralEntry as boolean | undefined, durationYears: s.durationYears as number | undefined };
  let reviewed = false;
  const settings = await getSettingsService();
  const catalog = effectiveCatalog(settings.signupCatalog);
  const academicYear = await currentAcademicYear();
  if (options.addToCatalog && !options.canEditCatalog) throw httpError("Only an Administrator can add to the course and program list.", 403);
  if (options.details && Object.keys(options.details).length > 0) {
    const d = options.details;
    const admissionYear = d.admissionYear !== undefined ? d.admissionYear : s.admissionYear;
    const resolved = resolveSignupDetails(
      {
        course: d.course ?? s.course,
        program: d.program ?? s.program,
        year: d.year ?? s.year,
        admissionYear: admissionYear ?? undefined,
        lateralEntry: d.lateralEntry ?? s.lateralEntry ?? false,
        durationYears: d.durationYears ?? s.durationYears,
        courseIsOther: true,
        programIsOther: true,
      },
      catalog,
      academicYear
    );
    final = { course: resolved.course, program: resolved.program, year: resolved.year, admissionYear: resolved.admissionYear, lateralEntry: resolved.lateralEntry, durationYears: resolved.durationYears };
    reviewed = true;
  } else if (s.admissionYear !== undefined && s.durationYears !== undefined) {
    // time may have passed since the request: recalculate the year of study
    final.year = yearOfStudy({ admissionYear: s.admissionYear, durationYears: s.durationYears, lateralEntry: s.lateralEntry }, academicYear);
  }
  if (options.addToCatalog) await addToCatalog(final.course, final.program, final.durationYears ?? 4);
  const studentId = `stu-${s.registrationNumber.toLowerCase()}`;
  const existing = await StudentModel.findOne({ $or: [{ id: studentId }, { registrationNumber: s.registrationNumber }] }, { id: 1, email: 1 }).lean<{ id: string; email: string }>();
  // A10: a record left by an approval that stopped half-way (same registration number and email) is linked, so
  // the request never gets stuck; anyone else's record with this number is still a conflict
  const recovering = Boolean(existing && existing.id === studentId && existing.email === user.email);
  if (existing && !recovering) {
    throw httpError("A student record with this registration number already exists.", 409);
  }

  const initials = user.name
    .split(/\s+/)
    .map((part: string) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  if (!recovering) await StudentModel.create({
    id: studentId,
    registrationNumber: s.registrationNumber,
    name: user.name,
    email: user.email,
    avatarInitials: initials || "ST",
    program: final.program,
    course: final.course,
    year: final.year,
    ...(final.admissionYear !== undefined ? { admissionYear: final.admissionYear, lateralEntry: Boolean(final.lateralEntry) } : {}),
    ...(final.durationYears !== undefined ? { durationYears: final.durationYears } : {}),
    tier: "TIER_1",
    status: "ACTIVE",
    skills: [],
    trainingProgress: 0,
    progress: 0,
    cgpa: 0,
    // E9: today's date where the institution is (UTC could still be "yesterday" in India before 05:30)
    joinedAt: dateInTimeZone(new Date(), await getInstitutionTimeZone()),
    projectsCompleted: 0,
    earnings: 0,
    mentor: "Unassigned",
  });
  // Not eligible for allocation until the official CGPA is recorded
  await AcademicSnapshotModel.updateOne(
    { studentId },
    { $setOnInsert: { studentId, cgpa: 0, requiredCgpa: 7, cgpaStatus: "RESTRICTED", complianceStatus: "WARNING" } },
    { upsert: true }
  );
  await HourLogModel.updateOne(
    { studentId },
    { $setOnInsert: { studentId, period: isoWeek(), allowedHours: 20, loggedHours: 0, remainingHours: 20, status: "NORMAL" } },
    { upsert: true }
  );

  // A10: the decision only lands while this request still holds its claim (conditional update, never read-then-save)
  const decided = await UserModel.findOneAndUpdate(
    { id: userId, status: "PENDING_APPROVAL", "signup.decidingAt": claimedAt },
    {
      $set: {
        status: "ACTIVE",
        studentId,
        "signup.decidedBy": decidedBy,
        "signup.decidedAt": new Date().toISOString(),
        "signup.course": final.course,
        "signup.program": final.program,
        "signup.year": final.year,
        ...(final.admissionYear !== undefined ? { "signup.admissionYear": final.admissionYear, "signup.lateralEntry": Boolean(final.lateralEntry) } : {}),
        ...(final.durationYears !== undefined ? { "signup.durationYears": final.durationYears } : {}),
        // SD-12: the coordinator checked the details
        ...(reviewed ? { "signup.needsReview": [] } : {}),
      },
      $unset: { "signup.rejectionReason": 1, "signup.decidingAt": 1, "signup.decidingBy": 1 },
    },
    { new: true }
  );
  if (!decided) throw httpError("This request changed while it was being approved. Refresh and check it again.", 409);
  return toRequest(decided.toObject());
}

export async function rejectSignupService(userId: string, decidedBy: string, reason: string): Promise<SignupRequest> {
  await pendingUser(userId);
  // A10: one conditional update; it can't overwrite an approval that is in progress or already done
  const now = new Date();
  const decided = await UserModel.findOneAndUpdate(
    { id: userId, status: "PENDING_APPROVAL", ...unclaimed(now) },
    { $set: { status: "REJECTED", "signup.decidedBy": decidedBy, "signup.decidedAt": now.toISOString(), "signup.rejectionReason": reason }, $unset: { "signup.decidingAt": 1, "signup.decidingBy": 1 } },
    { new: true }
  );
  if (!decided) {
    const current = await UserModel.findOne({ id: userId }).lean<{ status?: string }>();
    if (current?.status && current.status !== "PENDING_APPROVAL") throw httpError(`This request was already ${current.status === "ACTIVE" ? "approved" : "rejected"}.`, 409);
    throw httpError("Someone else is deciding this request right now. Refresh in a moment.", 409);
  }
  return toRequest(decided.toObject());
}

/** Test/cleanup helper: removes a signed-up account and anything created for it. */
export async function deleteSignupAccount(email: string): Promise<void> {
  if (!isDbConnected()) return;
  await deleteCodesFor([email]);
  const user = await UserModel.findOne({ email: email.toLowerCase() }).lean<User>();
  if (!user) return;
  if (user.studentId) {
    await StudentModel.deleteOne({ id: user.studentId });
    await AcademicSnapshotModel.deleteOne({ studentId: user.studentId });
    await HourLogModel.deleteOne({ studentId: user.studentId });
  }
  await UserModel.deleteOne({ id: user.id });
}

/**
 * SD-10: moves every student with an admission year to the right year of study (rolls over on 1 July).
 * Idempotent; run by the hourly checks. Returns how many students changed.
 */
export async function refreshYearsOfStudyService(now = new Date(), onlyStudentIds?: string[]): Promise<number> {
  if (!isDbConnected()) return 0;
  const academicYear = await currentAcademicYear(now);
  const filter: Record<string, unknown> = { admissionYear: { $type: "number" }, durationYears: { $type: "number" } };
  if (onlyStudentIds) filter.id = { $in: onlyStudentIds };
  const students = await StudentModel.find(filter, { id: 1, year: 1, admissionYear: 1, durationYears: 1, lateralEntry: 1 }).lean<
    { id: string; year: number; admissionYear: number; durationYears: number; lateralEntry?: boolean }[]
  >();
  let changed = 0;
  for (const st of students) {
    const year = yearOfStudy(st, academicYear);
    if (year === st.year) continue;
    await StudentModel.updateOne({ id: st.id, year: st.year }, { $set: { year } });
    changed++;
  }
  return changed;
}
