import { after, before, describe, it } from "node:test";
import assert from "node:assert";
import type { Server } from "node:http";
import { DEFAULT_EXCHANGE_RATES, exchangeRatesProblems } from "@edurev/types";
import { isDbConnected } from "../config/db.js";
import { EarningsEntryModel, SettingsModel, StudentModel } from "../models/index.js";
import { students as mockStudents } from "@edurev/mock-data";
import type { Student } from "@edurev/types";
import { createToken, makeClient, startTestServer, stopTestServer } from "./helpers.js";

// A dedicated student, so other test files verifying the demo students' earnings in parallel can't change totals here
const SID = "stu-integrity-test";
const TEST_STUDENT: Student = {
  id: SID, name: "Integrity Test Student", email: "integrity.test@example.com", avatarInitials: "IT", program: "Computer Science", course: "B.Tech", year: 2,
  tier: "TIER_1", status: "ACTIVE", skills: ["SQL"], trainingProgress: 0, progress: 0, cgpa: 8, joinedAt: "2026-01-10", projectsCompleted: 0, earnings: 0, mentor: "Elena Martin",
};
const studentToken = createToken({ id: "usr-integrity-test", name: TEST_STUDENT.name, email: "integrity.test@revalanche.local", role: "STUDENT", studentId: SID });

// A2, A6, C6, B2 (docs/modules/earnings.md): the institution sets exchange rates, text is limited, a rejected earning
// can be sent again, a decision can be reopened with a reason, and staff lists show names.

const PREFIX = "IntegrityTest";
let server: Server;
let baseUrl = "";
let savedRates: unknown;
const call = makeClient(() => baseUrl);

async function send(body: Record<string, unknown>) {
  const res = await fetch(`${baseUrl}/earnings`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${studentToken}` },
    body: JSON.stringify({ platformName: `${PREFIX} Upwork`, originalAmount: 10, originalCurrency: "USD", earningDate: "2026-11-02", evidence: "test", ...body }),
  });
  return { status: res.status, json: (await res.json().catch(() => null)) as any };
}

before(async () => {
  ({ server, baseUrl } = await startTestServer());
  if (isDbConnected()) {
    await StudentModel.deleteOne({ id: SID });
    await StudentModel.create(TEST_STUDENT);
  } else mockStudents.push({ ...TEST_STUDENT });
  if (isDbConnected()) {
    await EarningsEntryModel.deleteMany({ platformName: new RegExp(`^${PREFIX}`) });
    savedRates = (await SettingsModel.findOne({ id: "default" }).lean<{ exchangeRates?: unknown }>())?.exchangeRates;
  }
});
after(async () => {
  if (isDbConnected()) {
    await StudentModel.deleteOne({ id: SID });
  } else {
    const i = mockStudents.findIndex((st) => st.id === SID);
    if (i >= 0) mockStudents.splice(i, 1);
  }
  if (isDbConnected()) {
    await EarningsEntryModel.deleteMany({ platformName: new RegExp(`^${PREFIX}`) });
    await SettingsModel.updateOne({ id: "default" }, savedRates === undefined ? { $unset: { exchangeRates: 1 } } : { $set: { exchangeRates: savedRates } });
  }
  await stopTestServer(server);
});

describe("Earnings integrity (A2)", () => {
  it("ignores a rate sent by the student and uses the institution's rate", async () => {
    const res = await send({ exchangeRate: 100000, originalAmount: 11 });
    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.json.data.exchangeRate, DEFAULT_EXCHANGE_RATES.USD);
    assert.strictEqual(res.json.data.convertedAmount, Number((11 * DEFAULT_EXCHANGE_RATES.USD).toFixed(2)));
  });

  it("accepts only listed currencies", async () => {
    const res = await send({ originalCurrency: "XYZ", originalAmount: 12 });
    assert.strictEqual(res.status, 400);
    assert.match(res.json.message, /currency from the list/);
    const lower = await send({ originalCurrency: "eur", originalAmount: 13 });
    assert.strictEqual(lower.status, 201, "case doesn't matter");
    assert.strictEqual(lower.json.data.originalCurrency, "EUR");
  });

  it("limits text lengths and absurd amounts", async () => {
    assert.strictEqual((await send({ platformName: `${PREFIX} ${"x".repeat(80)}` })).status, 400);
    assert.strictEqual((await send({ projectTitle: "y".repeat(121), originalAmount: 14 })).status, 400);
    assert.strictEqual((await send({ evidence: "z".repeat(301), originalAmount: 15 })).status, 400);
    assert.strictEqual((await send({ originalAmount: 50_000_000 })).status, 400);
  });

  it("GET /earnings/rates needs a login and returns every currency", async () => {
    assert.strictEqual((await call("GET", "/earnings/rates")).status, 401);
    const res = await call("GET", "/earnings/rates", { as: "studentA" });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.json.data.INR, 1);
    assert.ok(res.json.data.USD > 0);
  });

  it("only an Administrator saves exchange rates, and they're checked", async (t) => {
    assert.strictEqual((await call("PUT", "/settings", { as: "coordinator", body: { exchangeRates: { USD: 80 } } })).status, 403);
    const bad = await call("PUT", "/settings", { as: "admin", body: { exchangeRates: { USD: -1, XYZ: 2 } } });
    assert.strictEqual(bad.status, 400);
    if (!isDbConnected()) return t.skip("settings are saved in MongoDB mode");
    const ok = await call("PUT", "/settings", { as: "admin", body: { exchangeRates: { USD: 80 } } });
    assert.strictEqual(ok.status, 200);
    const res = await send({ originalAmount: 16 });
    assert.strictEqual(res.json.data.exchangeRate, 80, "new earnings use the saved rate");
  });

  it("checks a rate table (pure rules)", () => {
    assert.deepStrictEqual(exchangeRatesProblems({ USD: 82 }).problems, []);
    assert.strictEqual(exchangeRatesProblems({ INR: 2 }).problems.length, 1);
    assert.strictEqual(exchangeRatesProblems({ USD: 5000 }).problems.length, 1);
    assert.strictEqual(exchangeRatesProblems("nope").problems.length, 1);
  });

  it("a verifier may correct the rate when verifying; the old rate is kept", async () => {
    const created = await send({ originalAmount: 17 });
    const res = await call("PATCH", `/earnings/${created.json.data.id}/verify`, { as: "faculty", body: { status: "VERIFIED", exchangeRate: 84 } });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.json.data.exchangeRate, 84);
    assert.strictEqual(res.json.data.convertedAmount, 17 * 84);
    assert.ok(res.json.data.rateCorrectedFrom > 0);
    const bad = await call("PATCH", `/earnings/${(await send({ originalAmount: 18 })).json.data.id}/verify`, { as: "faculty", body: { status: "REJECTED", rejectionReason: "x y z", exchangeRate: 84 } });
    assert.strictEqual(bad.status, 400, "a rate only goes with verifying");
  });

  it("staff lists show the student's name (B2)", async () => {
    const res = await call("GET", "/earnings", { as: "faculty" });
    const mine = res.json.data.find((e: any) => e.studentId === SID);
    assert.strictEqual(mine.studentName, TEST_STUDENT.name);
  });
});

describe("Resubmitting and reopening (A6, C6)", () => {
  it("a rejected earning can be sent again with the same details", async () => {
    const first = await send({ originalAmount: 21 });
    assert.strictEqual(first.status, 201);
    assert.strictEqual((await send({ originalAmount: 21 })).status, 409, "still a duplicate while pending");
    const rej = await call("PATCH", `/earnings/${first.json.data.id}/verify`, { as: "faculty", body: { status: "REJECTED", rejectionReason: "Blurry screenshot" } });
    assert.strictEqual(rej.status, 200);
    const again = await send({ originalAmount: 21 });
    assert.strictEqual(again.status, 201);
  });

  it("reopening needs EARNINGS_VERIFY and a reason, and puts the earning back to PENDING", async () => {
    const created = await send({ originalAmount: 22 });
    const id = created.json.data.id;
    await call("PATCH", `/earnings/${id}/verify`, { as: "faculty", body: { status: "VERIFIED" } });
    assert.strictEqual((await call("POST", `/earnings/${id}/reopen`, { body: { reason: "Verified by mistake" } })).status, 401);
    assert.strictEqual((await call("POST", `/earnings/${id}/reopen`, { as: "studentA", body: { reason: "Verified by mistake" } })).status, 403);
    assert.strictEqual((await call("POST", `/earnings/${id}/reopen`, { as: "faculty", body: { reason: "no" } })).status, 400);
    const res = await call("POST", `/earnings/${id}/reopen`, { as: "faculty", body: { reason: "Verified by mistake: refunded" } });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.json.data.verificationStatus, "PENDING");
    assert.strictEqual(res.json.data.reopenHistory.at(-1).from, "VERIFIED");
    assert.strictEqual((await call("POST", `/earnings/${id}/reopen`, { as: "faculty", body: { reason: "Again please" } })).status, 409, "already pending");
  });

  it("a rejected earning whose corrected copy exists can't be reopened as a second copy", async () => {
    const first = await send({ originalAmount: 23 });
    await call("PATCH", `/earnings/${first.json.data.id}/verify`, { as: "faculty", body: { status: "REJECTED", rejectionReason: "Wrong amount" } });
    assert.strictEqual((await send({ originalAmount: 23 })).status, 201);
    const res = await call("POST", `/earnings/${first.json.data.id}/reopen`, { as: "faculty", body: { reason: "Rejected by mistake" } });
    assert.strictEqual(res.status, 409);
  });

  it("reopening a verified earning takes it out of the student's verified total", async (t) => {
    if (!isDbConnected()) return t.skip("totals are checked against MongoDB");
    // Other test files may verify earnings for the same student at the same time, so compare the stored total with
    // the ledger at each step instead of with a before/after difference
    const ledger = async () => {
      const [row] = await EarningsEntryModel.aggregate<{ total: number }>([{ $match: { studentId: SID, verificationStatus: "VERIFIED" } }, { $group: { _id: null, total: { $sum: "$convertedAmount" } } }]);
      return Number((row?.total ?? 0).toFixed(2));
    };
    const stored = async () => Number(((await StudentModel.findOne({ id: SID }).lean<{ earnings: number }>())?.earnings ?? 0).toFixed(2));
    const created = await send({ originalAmount: 24, originalCurrency: "INR" });
    await call("PATCH", `/earnings/${created.json.data.id}/verify`, { as: "faculty", body: { status: "VERIFIED" } });
    assert.strictEqual(await stored(), await ledger(), "verified: stored total = ledger");
    await call("POST", `/earnings/${created.json.data.id}/reopen`, { as: "faculty", body: { reason: "Client refunded the payment" } });
    const entry = await EarningsEntryModel.findOne({ id: created.json.data.id }).lean<{ verificationStatus: string }>();
    assert.strictEqual(entry?.verificationStatus, "PENDING");
    assert.strictEqual(await stored(), await ledger(), "reopened: stored total = ledger (the entry no longer counts)");
  });
});
