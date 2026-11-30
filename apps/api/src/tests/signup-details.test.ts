import { after, before, describe, it } from "node:test";
import assert from "node:assert";
import type { Server } from "node:http";
import {
  academicYearOf,
  admissionYearOptions,
  admissionYearProblem,
  catalogProblems,
  DEFAULT_SIGNUP_CATALOG,
  matchCourse,
  matchProgram,
  yearOfStudy,
  type SettingsSummary,
  type User,
} from "@edurev/types";
import { isDbConnected } from "../config/db.js";
import { SettingsModel, StudentModel, UserModel } from "../models/index.js";
import { mailOutbox } from "../services/mail.service.js";
import { deleteSignupAccount, refreshYearsOfStudyService } from "../services/signup.service.js";
import { currentAcademicYear } from "../utils/time.js";
import { resetRateLimits } from "../utils/rate-limit.js";
import { makeClient, startTestServer, stopTestServer } from "./helpers.js";

// Sign-up details: course, program and year of study (docs/modules/signup-details.md, SD-01..SD-17)
process.env.MAIL_TRANSPORT = "memory";
process.env.SIGNUP_RATE_LIMIT = "1000";
process.env.OTP_SEND_RATE_LIMIT = "1000";
process.env.OTP_CHECK_RATE_LIMIT = "1000";

const PASSWORD = "Campus2026";
const person = (n: number) => ({ name: `Detail Student ${String.fromCharCode(64 + n)}`, email: `test.sd.${n}@lpu.in`, registrationNumber: `TESTSD${String(n).padStart(4, "0")}` });
const EMAILS = Array.from({ length: 17 }, (_, i) => person(i + 1).email);

describe("Sign-up details: rules (pure)", () => {
  it("academic year starts on 1 July", () => {
    assert.strictEqual(academicYearOf("2026-06-30"), 2025);
    assert.strictEqual(academicYearOf("2026-07-01"), 2026);
    assert.strictEqual(academicYearOf("2027-03-15"), 2026);
  });

  it("year of study: counted from admission, +1 for lateral entry, between 1 and the course length (SD-08 / SD-09)", () => {
    assert.strictEqual(yearOfStudy({ admissionYear: 2024, durationYears: 4 }, 2026), 3);
    assert.strictEqual(yearOfStudy({ admissionYear: 2024, durationYears: 4, lateralEntry: true }, 2026), 4);
    assert.strictEqual(yearOfStudy({ admissionYear: 2021, durationYears: 4 }, 2026), 4, "capped at the course length");
    assert.strictEqual(yearOfStudy({ admissionYear: 2026, durationYears: 3 }, 2026), 1);
  });

  it("admission year limits (SD-06 / SD-07)", () => {
    assert.match(admissionYearProblem({ admissionYear: 2027, durationYears: 4 }, 2026)!, /future/);
    assert.strictEqual(admissionYearProblem({ admissionYear: 2021, durationYears: 4 }, 2026), null, "6th year still allowed (grace)");
    assert.match(admissionYearProblem({ admissionYear: 2019, durationYears: 4 }, 2026)!, /finished/);
    assert.ok(admissionYearProblem({ admissionYear: 1800, durationYears: 4 }, 2026));
    const options = admissionYearOptions(DEFAULT_SIGNUP_CATALOG, 2026);
    assert.strictEqual(options[0], 2026);
    assert.ok(options.includes(2019));
  });

  it("matches names regardless of case and spaces, preferring the chosen course (SD-03 / SD-04)", () => {
    const btech = matchCourse(DEFAULT_SIGNUP_CATALOG, "  b.TECH ");
    assert.strictEqual(btech?.name, "B.Tech");
    assert.deepStrictEqual(matchProgram(DEFAULT_SIGNUP_CATALOG, "computer  science and ENGINEERING", btech), { name: "Computer Science and Engineering", underCourse: true });
    assert.deepStrictEqual(matchProgram(DEFAULT_SIGNUP_CATALOG, "product design", btech), { name: "Product Design", underCourse: false });
    assert.strictEqual(matchProgram(DEFAULT_SIGNUP_CATALOG, "Astrology", btech), null);
  });

  it("validates a list before it is saved (SD-15)", () => {
    assert.ok(catalogProblems({ courses: [] }).problems.length);
    assert.ok(catalogProblems({ courses: [{ name: "B.Tech", durationYears: 4, programs: ["A1"] }, { name: "b.tech", durationYears: 4, programs: ["B1"] }] }).problems.length, "duplicate course");
    assert.ok(catalogProblems({ courses: [{ name: "B.Tech", durationYears: 9, programs: ["Design"] }] }).problems.length, "length");
    assert.ok(catalogProblems({ courses: [{ name: "B.Tech", durationYears: 4, programs: [] }] }).problems.length, "no programs");
    assert.ok(catalogProblems({ courses: [{ name: "<b>", durationYears: 4, programs: ["Design"] }] }).problems.length, "bad name");
    const ok = catalogProblems({ courses: [{ name: "  B.Tech ", durationYears: 4, programs: ["Design", "design", " AI  and ML "] }] });
    assert.deepStrictEqual(ok.catalog, { courses: [{ name: "B.Tech", durationYears: 4, programs: ["Design", "AI and ML"] }] }, "tidied, duplicates dropped");
  });
});

describe("Sign-up details: API", () => {
  let server: Server;
  let baseUrl = "";
  let academicYear = 0;
  const call = makeClient(() => baseUrl);
  let savedCatalog: SettingsSummary["signupCatalog"] | undefined;
  let hadCatalog = false;

  const form = (n: number, extra: Record<string, unknown> = {}) => ({
    ...person(n),
    password: PASSWORD,
    course: "B.Tech",
    program: "Computer Science and Engineering",
    admissionYear: academicYear - 1,
    acceptSafeguards: true,
    ...extra,
  });
  const signup = (body: unknown) => call("POST", "/auth/signup", { body });
  const stored = async (n: number) => (await UserModel.findOne({ email: person(n).email }).lean<User>())?.signup;
  const verify = async (n: number) => {
    const email = person(n).email;
    const code = [...mailOutbox()].reverse().find((m) => m.to === email)?.subject.match(/(\d{6})/)?.[1];
    assert.ok(code, `code for ${email}`);
    assert.strictEqual((await call("POST", "/auth/signup/verify", { body: { email, password: PASSWORD, code } })).status, 200);
  };
  const requestOf = async (n: number) => (await call("GET", "/signup-requests", { as: "admin" })).json.data.find((r: { email: string }) => r.email === person(n).email);

  before(async () => {
    ({ server, baseUrl } = await startTestServer());
    resetRateLimits();
    academicYear = await currentAcademicYear();
    if (isDbConnected()) {
      for (const email of EMAILS) await deleteSignupAccount(email);
      await StudentModel.deleteMany({ email: { $in: EMAILS } }); // A10 tests create records before approving
      const s = await SettingsModel.findOne({ id: "default" }).lean<SettingsSummary>();
      hadCatalog = Boolean(s?.signupCatalog);
      savedCatalog = s?.signupCatalog;
      await SettingsModel.updateOne({ id: "default" }, { $unset: { signupCatalog: "" } });
    }
  });

  after(async () => {
    if (isDbConnected()) {
      for (const email of EMAILS) await deleteSignupAccount(email);
      await StudentModel.deleteMany({ email: { $in: EMAILS } }); // A10 tests create records before approving
      if (hadCatalog) await SettingsModel.updateOne({ id: "default" }, { $set: { signupCatalog: savedCatalog } });
      else await SettingsModel.updateOne({ id: "default" }, { $unset: { signupCatalog: "" } });
    }
    resetRateLimits();
    await stopTestServer(server);
  });

  it("publishes the course list and the academic year for the form", async () => {
    const res = await call("GET", "/auth/signup-config");
    assert.strictEqual(res.status, 200);
    assert.ok(res.json.data.catalog.courses.some((c: { name: string }) => c.name === "B.Tech"));
    assert.strictEqual(res.json.data.academicYear, academicYear);
  });

  it("stores listed values in the list's spelling and calculates the year (SD-04)", async (t) => {
    if (!isDbConnected()) return t.skip("demo data mode");
    assert.strictEqual((await signup(form(1, { course: "  b.tech ", program: "computer science  and engineering" }))).status, 202);
    const s = await stored(1);
    assert.strictEqual(s?.course, "B.Tech");
    assert.strictEqual(s?.program, "Computer Science and Engineering");
    assert.strictEqual(s?.admissionYear, academicYear - 1);
    assert.strictEqual(s?.year, 2);
    assert.strictEqual(s?.durationYears, 4);
    assert.strictEqual(s?.needsReview?.length ?? 0, 0);
  });

  it("tags a listed program under the wrong course (SD-03)", async (t) => {
    if (!isDbConnected()) return t.skip("demo data mode");
    assert.strictEqual((await signup(form(2, { program: "Product Design" }))).status, 202);
    assert.deepStrictEqual([...((await stored(2))?.needsReview ?? [])], ["program"]);
  });

  it("accepts a typed-in program only when marked “not listed” (SD-01 / SD-05)", async (t) => {
    if (!isDbConnected()) return t.skip("demo data mode");
    assert.strictEqual((await signup(form(3, { program: "CSE (AI and ML)" }))).status, 400, "unlisted without the flag");
    assert.strictEqual((await signup(form(3, { program: "<script>", programIsOther: true }))).status, 400, "odd characters");
    assert.strictEqual((await signup(form(3, { program: "CSE (AI and ML)", programIsOther: true }))).status, 202);
    const s = await stored(3);
    assert.strictEqual(s?.program, "CSE (AI and ML)");
    assert.deepStrictEqual([...(s?.needsReview ?? [])], ["program"]);
  });

  it("accepts a typed-in course with its length (SD-02)", async (t) => {
    if (!isDbConnected()) return t.skip("demo data mode");
    assert.strictEqual((await signup(form(4, { course: "B.Arch", program: "Architecture", courseIsOther: true, programIsOther: true }))).status, 400, "length missing");
    assert.strictEqual((await signup(form(4, { course: "B.Arch", program: "Architecture", courseIsOther: true, programIsOther: true, durationYears: 9 }))).status, 400, "length out of range");
    assert.strictEqual((await signup(form(4, { course: "B.Arch", program: "Architecture", courseIsOther: true, programIsOther: true, durationYears: 5 }))).status, 202);
    const s = await stored(4);
    assert.strictEqual(s?.course, "B.Arch");
    assert.strictEqual(s?.durationYears, 5);
    assert.deepStrictEqual([...(s?.needsReview ?? [])].sort(), ["course", "program"]);
  });

  it("checks the admission year and applies lateral entry (SD-06 / SD-07 / SD-08)", async (t) => {
    if (!isDbConnected()) return t.skip("demo data mode");
    assert.match((await signup(form(5, { admissionYear: academicYear + 1 }))).json.message, /future/);
    assert.match((await signup(form(5, { admissionYear: academicYear - 9 }))).json.message, /finished/);
    assert.strictEqual((await signup(form(5, { admissionYear: academicYear - 1, lateralEntry: true }))).status, 202);
    const s = await stored(5);
    assert.strictEqual(s?.year, 3);
    assert.strictEqual(s?.lateralEntry, true);
  });

  it("still accepts an older form that sends only the year (SD-11)", async (t) => {
    if (!isDbConnected()) return t.skip("demo data mode");
    const { admissionYear: _drop, ...legacy } = form(6, { year: 2 });
    assert.strictEqual((await signup(legacy)).status, 202);
    const s = await stored(6);
    assert.strictEqual(s?.year, 2);
    assert.strictEqual(s?.admissionYear, undefined);
  });

  it("lists review tags for the coordinator and lets them correct the details (SD-12)", async (t) => {
    if (!isDbConnected()) return t.skip("demo data mode");
    await verify(3);
    const request = await requestOf(3);
    assert.deepStrictEqual(request.needsReview, ["program"]);
    assert.strictEqual(request.admissionYear, academicYear - 1);
    const bad = await call("POST", `/signup-requests/${request.userId}/approve`, { as: "coordinator", body: { details: { admissionYear: academicYear + 3 } } });
    assert.strictEqual(bad.status, 400, "same validation as sign-up");
    const ok = await call("POST", `/signup-requests/${request.userId}/approve`, { as: "coordinator", body: { details: { program: "computer science and engineering" } } });
    assert.strictEqual(ok.status, 200, ok.json.message);
    const student = await StudentModel.findOne({ id: request.studentId ?? ok.json.data.studentId }).lean<{ program: string; year: number; admissionYear: number; durationYears: number }>();
    assert.strictEqual(student?.program, "Computer Science and Engineering");
    assert.strictEqual(student?.year, 2);
    assert.strictEqual(student?.admissionYear, academicYear - 1);
    assert.strictEqual(student?.durationYears, 4);
    assert.strictEqual((await stored(3))?.needsReview?.length ?? 0, 0, "review cleared");
  });

  it("only an Administrator adds a typed-in value to the list (SD-13)", async (t) => {
    if (!isDbConnected()) return t.skip("demo data mode");
    await verify(4);
    const request = await requestOf(4);
    const coordinator = await call("POST", `/signup-requests/${request.userId}/approve`, { as: "coordinator", body: { addToCatalog: true } });
    assert.strictEqual(coordinator.status, 403);
    assert.strictEqual((await requestOf(4)).status, "PENDING_APPROVAL", "nothing changed");
    const admin = await call("POST", `/signup-requests/${request.userId}/approve`, { as: "admin", body: { addToCatalog: true } });
    assert.strictEqual(admin.status, 200, admin.json.message);
    const catalog = (await call("GET", "/auth/signup-config")).json.data.catalog;
    const arch = catalog.courses.find((c: { name: string }) => c.name === "B.Arch");
    assert.deepStrictEqual(arch, { name: "B.Arch", durationYears: 5, programs: ["Architecture"] });
  });

  it("lets only an Administrator save a valid list (SD-14 / SD-15)", async (t) => {
    if (!isDbConnected()) return t.skip("demo data mode");
    const catalog = { courses: [{ name: "B.Tech", durationYears: 4, programs: ["Computer Science and Engineering", "Robotics"] }] };
    assert.strictEqual((await call("PUT", "/settings", { as: "coordinator", body: { signupCatalog: catalog } })).status, 403);
    assert.strictEqual((await call("PUT", "/settings", { as: "admin", body: { signupCatalog: { courses: [] } } })).status, 400);
    assert.strictEqual((await call("PUT", "/settings", { as: "admin", body: { signupCatalog: { courses: [{ name: "B.Tech", durationYears: 0, programs: ["X1"] }] } } })).status, 400);
    const saved = await call("PUT", "/settings", { as: "admin", body: { signupCatalog: catalog } });
    assert.strictEqual(saved.status, 200);
    assert.deepStrictEqual((await call("GET", "/auth/signup-config")).json.data.catalog, catalog);
    // SD-14: a removed program now has to be typed in as "not listed"
    assert.strictEqual((await signup(form(7, { program: "Data Analytics" }))).status, 400);
    assert.strictEqual((await signup(form(7, { program: "Data Analytics", programIsOther: true }))).status, 202);
  });

  it("moves students to their current year of study (SD-10)", async (t) => {
    if (!isDbConnected()) return t.skip("demo data mode");
    const studentId = `stu-${person(3).registrationNumber.toLowerCase()}`;
    await StudentModel.updateOne({ id: studentId }, { $set: { year: 1, admissionYear: academicYear - 2 } });
    assert.strictEqual(await refreshYearsOfStudyService(new Date(), [studentId]), 1);
    assert.strictEqual((await StudentModel.findOne({ id: studentId }).lean<{ year: number }>())?.year, 3);
    assert.strictEqual(await refreshYearsOfStudyService(new Date(), [studentId]), 0, "idempotent");
  });

  // A10 (R-06): decisions claim the request first (docs/modules/signup-details.md §A10)
  it("approve and reject at the same moment: exactly one wins and the records agree (A10)", async (t) => {
    if (!isDbConnected()) return t.skip("demo data mode");
    assert.strictEqual((await signup(form(15))).status, 202);
    await verify(15);
    const { userId } = await requestOf(15);
    const [a, r] = await Promise.all([
      call("POST", `/signup-requests/${userId}/approve`, { as: "admin" }),
      call("POST", `/signup-requests/${userId}/reject`, { as: "coordinator", body: { reason: "Registration number not found" } }),
    ]);
    assert.deepStrictEqual([a.status, r.status].sort(), [200, 409]);
    const user = await UserModel.findOne({ email: person(15).email }).lean<User & { signup?: { decidingAt?: string } }>();
    const student = await StudentModel.exists({ id: `stu-${person(15).registrationNumber.toLowerCase()}` });
    if (a.status === 200) {
      assert.strictEqual(user?.status, "ACTIVE");
      assert.ok(student, "an approved request has its student record");
    } else {
      assert.strictEqual(user?.status, "REJECTED");
      assert.ok(!student, "a rejected request never has a student record");
    }
    assert.strictEqual(user?.signup?.decidingAt, undefined, "the claim is released");
  });

  it("a request stuck half-way (student record created, account still pending) can be approved again (A10)", async (t) => {
    if (!isDbConnected()) return t.skip("demo data mode");
    assert.strictEqual((await signup(form(16))).status, 202);
    await verify(16);
    const p = person(16);
    // What an approval that stopped half-way leaves behind
    await StudentModel.create({ id: `stu-${p.registrationNumber.toLowerCase()}`, registrationNumber: p.registrationNumber, name: p.name, email: p.email, avatarInitials: "DS", program: "Computer Science and Engineering", course: "B.Tech", year: 2, tier: "TIER_1", status: "ACTIVE", skills: [], trainingProgress: 0, progress: 0, cgpa: 0, joinedAt: "2026-11-30", projectsCompleted: 0, earnings: 0, mentor: "Unassigned" });
    const { userId } = await requestOf(16);
    const res = await call("POST", `/signup-requests/${userId}/approve`, { as: "admin" });
    assert.strictEqual(res.status, 200);
    assert.strictEqual((await UserModel.findOne({ email: p.email }).lean<User>())?.status, "ACTIVE");
    assert.strictEqual(await StudentModel.countDocuments({ registrationNumber: p.registrationNumber }), 1, "linked, not duplicated");
  });

  it("someone else's student record with the same registration number is still a conflict, and the claim is released (A10)", async (t) => {
    if (!isDbConnected()) return t.skip("demo data mode");
    assert.strictEqual((await signup(form(17))).status, 202);
    await verify(17);
    const p = person(17);
    await StudentModel.create({ id: `stu-${p.registrationNumber.toLowerCase()}`, registrationNumber: p.registrationNumber, name: "Someone Else", email: "someone.else@lpu.in", avatarInitials: "SE", program: "X", course: "B.Tech", year: 2, tier: "TIER_1", status: "ACTIVE", skills: [], trainingProgress: 0, progress: 0, cgpa: 0, joinedAt: "2026-11-30", projectsCompleted: 0, earnings: 0, mentor: "Unassigned" });
    const { userId } = await requestOf(17);
    assert.strictEqual((await call("POST", `/signup-requests/${userId}/approve`, { as: "admin" })).status, 409);
    const after = await UserModel.findOne({ email: p.email }).lean<User & { signup?: { decidingAt?: string } }>();
    assert.strictEqual(after?.status, "PENDING_APPROVAL");
    assert.strictEqual(after?.signup?.decidingAt, undefined, "claim released, so a reject still works");
    assert.strictEqual((await call("POST", `/signup-requests/${userId}/reject`, { as: "coordinator", body: { reason: "Duplicate registration number" } })).status, 200);
    await StudentModel.deleteOne({ id: `stu-${p.registrationNumber.toLowerCase()}`, email: "someone.else@lpu.in" });
  });

  it("is unavailable in demo data mode as before (SD-16)", async (t) => {
    if (isDbConnected()) return t.skip("database connected");
    assert.strictEqual((await signup(form(8))).status, 503);
    assert.ok((await call("GET", "/auth/signup-config")).json.data.catalog.courses.length > 0, "default list shown");
  });
});
