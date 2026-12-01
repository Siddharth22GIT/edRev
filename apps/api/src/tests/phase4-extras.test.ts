import { after, before, describe, it } from "node:test";
import assert from "node:assert";
import type { Server } from "node:http";
import type { Student } from "@edurev/types";
import { earnings as mockEarnings, students as mockStudents } from "@edurev/mock-data";
import { isDbConnected } from "../config/db.js";
import { EarningsEntryModel, StudentModel } from "../models/index.js";
import { createToken, makeClient, startTestServer, stopTestServer } from "./helpers.js";

// E3 notifications, E4 earnings fraud checks, E5 programme report, E6 system status.

const SID = "stu-extras-test";
const STUDENT: Student = {
  id: SID, name: "Extras Test Student", email: "extras.test@example.com", avatarInitials: "ET", program: "Computer Science", course: "B.Tech", year: 2,
  tier: "TIER_1", status: "ACTIVE", skills: [], trainingProgress: 0, progress: 0, cgpa: 8, joinedAt: "2026-01-10", projectsCompleted: 0, earnings: 0, mentor: "Elena Martin",
};
const token = createToken({ id: "usr-extras-test", name: STUDENT.name, email: "extras.test@revalanche.local", role: "STUDENT", studentId: SID });
// A real 1×1 PNG (the server checks the bytes)
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

let server: Server;
let baseUrl = "";
const call = makeClient(() => baseUrl);
async function raw(method: string, path: string, auth?: string, body?: unknown) {
  const res = await fetch(`${baseUrl}${path}`, { method, headers: { "Content-Type": "application/json", ...(auth ? { Authorization: `Bearer ${auth}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json: any = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, type: res.headers.get("content-type") ?? "", text, json };
}
const earn = (extra: Record<string, unknown>) => raw("POST", "/earnings", token, { platformName: "Extras Upwork", originalAmount: 100, originalCurrency: "INR", earningDate: "2026-11-03", evidence: "test", ...extra });

async function cleanup() {
  if (isDbConnected()) {
    await EarningsEntryModel.deleteMany({ studentId: SID });
    await StudentModel.deleteOne({ id: SID });
  } else {
    for (let i = mockEarnings.length - 1; i >= 0; i--) if (mockEarnings[i].studentId === SID) mockEarnings.splice(i, 1);
    const i = mockStudents.findIndex((s) => s.id === SID);
    if (i >= 0) mockStudents.splice(i, 1);
  }
}

before(async () => {
  ({ server, baseUrl } = await startTestServer());
  await cleanup();
  if (isDbConnected()) await StudentModel.create(STUDENT);
  else mockStudents.push({ ...STUDENT });
});
after(async () => {
  await cleanup();
  await stopTestServer(server);
});

describe("Notification centre (E3)", () => {
  it("needs a login and only shows what the role may act on", async () => {
    assert.strictEqual((await call("GET", "/notifications")).status, 401);
    await earn({ originalAmount: 101 }); // something for verifiers
    const faculty = await call("GET", "/notifications", { as: "faculty" });
    assert.strictEqual(faculty.status, 200);
    assert.ok(faculty.json.data.items.some((i: { key: string }) => i.key === "earnings"));
    assert.strictEqual(faculty.json.data.total, faculty.json.data.items.reduce((n: number, i: { count: number }) => n + i.count, 0));
    const analyst = await call("GET", "/notifications", { as: "analyst" });
    assert.ok(!analyst.json.data.items.some((i: { key: string }) => i.key === "earnings"), "analysts don't verify earnings");
    const student = await raw("GET", "/notifications", token);
    assert.strictEqual(student.status, 200);
    assert.ok(student.json.data.items.every((i: { key: string }) => i.key.startsWith("my-")));
  });
});

describe("Earnings fraud checks (E4)", () => {
  it("flags the same screenshot sent twice, for verifiers only", async () => {
    const first = await earn({ originalAmount: 102, screenshotUrl: PNG });
    assert.strictEqual(first.status, 201);
    const second = await earn({ originalAmount: 103, screenshotUrl: PNG });
    assert.strictEqual(second.status, 201);
    assert.strictEqual(second.json.data.flags, undefined, "the student never sees flags");
    assert.strictEqual(second.json.data.screenshotHash, undefined);
    const staff = (await call("GET", "/earnings", { as: "faculty" })).json.data.find((e: { id: string }) => e.id === second.json.data.id);
    assert.strictEqual(staff.flags?.[0]?.type, "SAME_SCREENSHOT");
    assert.ok(staff.flags[0].relatedIds.includes(first.json.data.id));
    const mine = (await raw("GET", "/earnings", token)).json.data.find((e: { id: string }) => e.id === second.json.data.id);
    assert.strictEqual(mine.flags, undefined);
  });

  it("flags an amount far above the student's usual verified earnings", async () => {
    for (const amount of [104, 105, 106]) {
      const created = await earn({ originalAmount: amount });
      assert.strictEqual((await call("PATCH", `/earnings/${created.json.data.id}/verify`, { as: "faculty", body: { status: "VERIFIED" } })).status, 200);
    }
    const big = await earn({ originalAmount: 5000 });
    const staff = (await call("GET", "/earnings", { as: "faculty" })).json.data.find((e: { id: string }) => e.id === big.json.data.id);
    assert.ok(staff.flags?.some((f: { type: string }) => f.type === "UNUSUAL_AMOUNT"));
    const normal = await earn({ originalAmount: 107 });
    const normalStaff = (await call("GET", "/earnings", { as: "faculty" })).json.data.find((e: { id: string }) => e.id === normal.json.data.id);
    assert.ok(!normalStaff.flags, "a usual amount isn't flagged");
  });
});

describe("Programme report (E5) and system status (E6)", () => {
  it("the report is CSV for analytics roles, aggregate only, with small groups hidden", async () => {
    assert.strictEqual((await call("GET", "/analytics/report")).status, 401);
    assert.strictEqual((await call("GET", "/analytics/report", { as: "studentA" })).status, 403);
    const dean = createToken({ id: "usr-dean", name: "Dean", email: "dean@revalanche.local", role: "DEAN" });
    const res = await raw("GET", "/analytics/report", dean);
    assert.strictEqual(res.status, 200);
    assert.match(res.type, /text\/csv/);
    assert.match(res.text, /Aggregate only/);
    assert.match(res.text, /fewer than 5/, "the demo cohort is small, so groups are hidden");
    assert.ok(!res.text.includes("Rohan Patel") && !res.text.includes(STUDENT.name), "no names");
  });

  it("system status is for the Administrator and never contains secrets", async () => {
    assert.strictEqual((await call("GET", "/system/status")).status, 401);
    assert.strictEqual((await call("GET", "/system/status", { as: "coordinator" })).status, 403);
    const res = await call("GET", "/system/status", { as: "admin" });
    assert.strictEqual(res.status, 200);
    assert.ok(["connected", "demo data mode"].includes(res.json.data.database));
    const text = JSON.stringify(res.json.data);
    for (const secret of [process.env.JWT_SECRET, process.env.SMTP_PASS, process.env.BREVO_API_KEY, process.env.MONGODB_URI].filter(Boolean) as string[]) {
      assert.ok(!text.includes(secret), "no secret values");
    }
  });
});
