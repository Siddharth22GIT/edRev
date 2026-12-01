import { after, before, describe, it } from "node:test";
import assert from "node:assert";
import type { Server } from "node:http";
import bcrypt from "bcryptjs";
import type { Student, TierSuggestion } from "@edurev/types";
import { students as mockStudents } from "@edurev/mock-data";
import { isDbConnected } from "../config/db.js";
import { StudentModel, TierSuggestionModel, UserModel } from "../models/index.js";
import { deleteTierSuggestionsForStudent } from "../services/onboarding.service.js";
import { createToken, makeClient, startTestServer, stopTestServer } from "./helpers.js";

// Phase 3 + E1 (docs/modules/activity-log.md, onboarding-and-tiers.md §C3): tier changes need a reason, are
// conditional and logged; suggestions are claimed; the activity log is for Dean / Administrator; students hear about
// decisions; "sign out everywhere"; settings privacy.

const SID = "stu-trust-test";
const TEST_STUDENT: Student = {
  id: SID, name: "Trust Test Student", email: "trust.test@example.com", avatarInitials: "TT", program: "Computer Science", course: "B.Tech", year: 2,
  tier: "TIER_1", status: "ACTIVE", skills: ["SQL"], trainingProgress: 40, progress: 40, cgpa: 8.1, joinedAt: "2026-01-10", projectsCompleted: 0, earnings: 0, mentor: "Elena Martin",
};
const studentToken = createToken({ id: "usr-trust-test", name: "Trust Test Student", email: "trust.test@revalanche.local", role: "STUDENT", studentId: SID });

let server: Server;
let baseUrl = "";
const call = makeClient(() => baseUrl);
const raw = async (method: string, path: string, token?: string, body?: unknown) => {
  const res = await fetch(`${baseUrl}${path}`, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, type: res.headers.get("content-type") ?? "", text: await res.text() };
};

async function cleanup() {
  await deleteTierSuggestionsForStudent(SID);
  if (isDbConnected()) {
    await StudentModel.deleteOne({ id: SID });
    await UserModel.deleteOne({ id: "usr-trust-sessions" });
  } else {
    const i = mockStudents.findIndex((s) => s.id === SID);
    if (i >= 0) mockStudents.splice(i, 1);
  }
}

before(async () => {
  ({ server, baseUrl } = await startTestServer());
  await cleanup();
  if (isDbConnected()) await StudentModel.create(TEST_STUDENT);
  else mockStudents.push({ ...TEST_STUDENT });
});
after(async () => {
  await cleanup();
  await stopTestServer(server);
});

describe("Official tier changes (C3, C2)", () => {
  it("need a reason, change the tier, tell the student and land in the activity log", async () => {
    assert.strictEqual((await call("PATCH", `/students/${SID}/tier`, { as: "admin", body: { tier: "TIER_2" } })).status, 400, "no reason");
    assert.strictEqual((await call("PATCH", `/students/${SID}/tier`, { as: "admin", body: { tier: "TIER_1", reason: "Same tier again" } })).status, 400, "same tier");
    const res = await call("PATCH", `/students/${SID}/tier`, { as: "admin", body: { tier: "TIER_2", reason: "Strong first semester and mentor review" } });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.json.data.tier, "TIER_2");

    const log = await call("GET", `/activity?studentId=${SID}&action=TIER_CHANGED`, { as: "admin" });
    const entry = log.json.data.entries[0];
    assert.strictEqual(entry.before, "TIER_1");
    assert.strictEqual(entry.after, "TIER_2");
    assert.strictEqual(entry.reason, "Strong first semester and mentor review");
    assert.strictEqual(entry.actorName, "System Administrator");

    const inbox = await raw("GET", "/messages", studentToken);
    assert.ok(inbox.text.includes("TIER 2"), "the student was told");
  });

  it("approving a suggestion claims it once, changes the tier and logs both", async () => {
    const suggestion: TierSuggestion = { id: "sug-trust-test", studentId: SID, studentName: TEST_STUDENT.name, currentTier: "TIER_2", suggestedTier: "TIER_3", reasons: ["CGPA 9.1", "Training 60%"], notes: [], status: "PENDING", createdAt: new Date().toISOString() };
    if (isDbConnected()) await TierSuggestionModel.create(suggestion);
    else return; // the demo data suggestion list isn't exported; MongoDB mode covers this
    const [a, b] = await Promise.all([
      call("POST", `/tier-suggestions/${suggestion.id}/approve`, { as: "admin" }),
      call("POST", `/tier-suggestions/${suggestion.id}/dismiss`, { as: "admin" }),
    ]);
    assert.deepStrictEqual([a.status, b.status].sort(), [200, 409], "exactly one decision applies");
    const st = await StudentModel.findOne({ id: SID }).lean<Student>();
    if (a.status === 200) assert.strictEqual(st?.tier, "TIER_3");
    else assert.strictEqual(st?.tier, "TIER_2");
    const log = await call("GET", `/activity?studentId=${SID}`, { as: "admin" });
    assert.ok(log.json.data.entries.some((e: { action: string }) => e.action === (a.status === 200 ? "TIER_SUGGESTION_APPROVED" : "TIER_SUGGESTION_DISMISSED")));
  });
});

describe("Activity log access (E1)", () => {
  it("is for the Dean and Administrators; a student's history is for mentors", async () => {
    assert.strictEqual((await call("GET", "/activity")).status, 401);
    for (const as of ["studentA", "coordinator", "faculty", "analyst"] as const) assert.strictEqual((await call("GET", "/activity", { as })).status, 403, as);
    for (const as of ["dean", "admin"] as const) assert.strictEqual((await call("GET", "/activity", { as })).status, 200, as);
    assert.strictEqual((await call("GET", `/students/${SID}/activity`, { as: "analyst" })).status, 403);
    assert.strictEqual((await call("GET", `/students/${SID}/activity`, { as: "studentA" })).status, 403);
    const mine = await call("GET", `/students/${SID}/activity`, { as: "guild" });
    assert.strictEqual(mine.status, 200);
    assert.ok(mine.json.data.entries.every((e: { studentId: string }) => e.studentId === SID));
  });

  it("filters are checked, pages have a cursor, and CSV export is spreadsheet-safe", async () => {
    assert.strictEqual((await call("GET", "/activity?action=NOPE", { as: "admin" })).status, 400);
    // A second entry for this student, so there is an older page (TIER_4 differs from whatever it is now)
    assert.strictEqual((await call("PATCH", `/students/${SID}/tier`, { as: "admin", body: { tier: "TIER_4", reason: "Paging test: second change" } })).status, 200);
    const page = await call("GET", `/activity?studentId=${SID}&limit=1`, { as: "admin" });
    assert.strictEqual(page.json.data.entries.length, 1);
    assert.ok(page.json.data.nextBefore, "there is an older entry");
    const older = await call("GET", `/activity?studentId=${SID}&limit=1&before=${encodeURIComponent(page.json.data.nextBefore)}`, { as: "admin" });
    assert.notStrictEqual(older.json.data.entries[0].id, page.json.data.entries[0].id);
    const adminToken = createToken({ id: "usr-admin", name: "System Administrator", email: "admin@revalanche.local", role: "ADMINISTRATOR" });
    const csv = await raw("GET", `/activity?studentId=${SID}&format=csv`, adminToken);
    assert.match(csv.type, /text\/csv/);
    assert.match(csv.text, /"When","Action","By"/);
  });

  it("a refused request is never logged", async () => {
    const before = (await call("GET", `/activity?studentId=${SID}`, { as: "admin" })).json.data.entries.length;
    await call("PATCH", `/students/${SID}/tier`, { as: "admin", body: { tier: "TIER_4" } }); // no reason → 400
    const afterCount = (await call("GET", `/activity?studentId=${SID}`, { as: "admin" })).json.data.entries.length;
    assert.strictEqual(afterCount, before);
  });
});

describe("Sign out everywhere (C7) and settings privacy (C9)", () => {
  it("ends every session of the account, this one included", async (t) => {
    if (!isDbConnected()) return t.skip("token versions live in MongoDB");
    await UserModel.create({ id: "usr-trust-sessions", name: "Trust Sessions", email: "trust.sessions@revalanche.local", passwordHash: await bcrypt.hash("Sessions-2026", 10), role: "FACULTY_DIRECTOR", tokenVersion: 0 });
    const login = await call("POST", "/auth/login", { body: { email: "trust.sessions@revalanche.local", password: "Sessions-2026" } });
    const token = login.json.token as string;
    assert.strictEqual((await raw("GET", "/auth/me", token)).status, 200);
    assert.strictEqual((await raw("POST", "/auth/sessions/end-all")).status, 401);
    assert.strictEqual((await raw("POST", "/auth/sessions/end-all", token)).status, 200);
    assert.strictEqual((await raw("GET", "/auth/me", token)).status, 401, "the old token no longer works");
    const again = await call("POST", "/auth/login", { body: { email: "trust.sessions@revalanche.local", password: "Sessions-2026" } });
    assert.strictEqual((await raw("GET", "/auth/me", again.json.token)).status, 200, "a new sign-in works");
  });

  it("only an Administrator reads the full settings", async () => {
    const student = await call("GET", "/settings", { as: "studentA" });
    assert.strictEqual(student.status, 200);
    assert.deepStrictEqual(Object.keys(student.json.data).sort(), ["organizationName", "timezone"]);
    const admin = await call("GET", "/settings", { as: "admin" });
    assert.ok("notificationEmail" in admin.json.data);
  });
});
