import { after, before, describe, it } from "node:test";
import assert from "node:assert";
import type { Server } from "node:http";
import { DEFAULT_EXCHANGE_RATES, exchangeRatesProblems } from "@edurev/types";
import { isDbConnected } from "../config/db.js";
import { EarningsEntryModel, SettingsModel } from "../models/index.js";
import { makeClient, startTestServer, stopTestServer } from "./helpers.js";

// A2, A6, C6, B2 (docs/modules/earnings.md): the institution sets exchange rates, text is limited, a rejected earning
// can be sent again, a decision can be reopened with a reason, and staff lists show names.

const PREFIX = "IntegrityTest";
let server: Server;
let baseUrl = "";
let savedRates: unknown;
const call = makeClient(() => baseUrl);

const send = (body: Record<string, unknown>) =>
  call("POST", "/earnings", { as: "studentA", body: { platformName: `${PREFIX} Upwork`, originalAmount: 10, originalCurrency: "USD", earningDate: "2026-11-02", evidence: "test", ...body } });

before(async () => {
  ({ server, baseUrl } = await startTestServer());
  if (isDbConnected()) {
    await EarningsEntryModel.deleteMany({ platformName: new RegExp(`^${PREFIX}`) });
    savedRates = (await SettingsModel.findOne({ id: "default" }).lean<{ exchangeRates?: unknown }>())?.exchangeRates;
  }
});
after(async () => {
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
    const mine = res.json.data.find((e: any) => e.studentId === "stu-202");
    assert.strictEqual(mine.studentName, "Rohan Patel");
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
    const { StudentModel } = await import("../models/index.js");
    // The ledger is the truth (the stored total may be stale from before C6); start from the ledger sum
    const [row] = await EarningsEntryModel.aggregate<{ total: number }>([{ $match: { studentId: "stu-202", verificationStatus: "VERIFIED" } }, { $group: { _id: null, total: { $sum: "$convertedAmount" } } }]);
    const before = row?.total ?? 0;
    const created = await send({ originalAmount: 24, originalCurrency: "INR" });
    await call("PATCH", `/earnings/${created.json.data.id}/verify`, { as: "faculty", body: { status: "VERIFIED" } });
    const after1 = (await StudentModel.findOne({ id: "stu-202" }).lean<{ earnings: number }>())!.earnings;
    assert.strictEqual(Number((after1 - before).toFixed(2)), 24);
    await call("POST", `/earnings/${created.json.data.id}/reopen`, { as: "faculty", body: { reason: "Client refunded the payment" } });
    const after2 = (await StudentModel.findOne({ id: "stu-202" }).lean<{ earnings: number }>())!.earnings;
    assert.strictEqual(Number(after2.toFixed(2)), Number(before.toFixed(2)));
  });
});
