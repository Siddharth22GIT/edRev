import { after, before, describe, it } from "node:test";
import assert from "node:assert";
import type { Server } from "node:http";
import { opportunities as mockOpportunities } from "@edurev/mock-data";
import { isDbConnected } from "../config/db.js";
import { BidModel, OpportunityModel } from "../models/index.js";
import { deleteConversationsBySubjectPrefix } from "../services/messages.service.js";
import { makeClient, startTestServer, stopTestServer } from "./helpers.js";

// A3, A8, C1, C8 (docs/modules/bids-and-allocation.md §Lifecycle): opportunity checks, no bids after the client's
// deadline, allocation privacy, edit and close before allocation, 404 for bids of a missing opportunity.

const PREFIX = "LifecycleTest";
let server: Server;
let baseUrl = "";
const call = makeClient(() => baseUrl);
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const newOpp = (extra: Record<string, unknown> = {}) =>
  call("POST", "/opportunities", { as: "coordinator", body: { title: `${PREFIX} ${Math.random().toString(36).slice(2, 7)}`, budget: 5000, deadline: inDays(20), requiredTier: "TIER_1", skills: ["SQL"], ...extra } });
const bid = { proposedAmount: 4000, estimatedCompletionTime: "5 days", message: "Lifecycle test bid", relevantSkills: "SQL" };

/** Changes a stored opportunity directly (both modes), for states the API won't create on purpose. */
async function force(id: string, changes: Record<string, unknown>) {
  if (isDbConnected()) await OpportunityModel.updateOne({ id }, { $set: changes });
  else Object.assign(mockOpportunities.find((o) => o.id === id)!, changes);
}

before(async () => {
  ({ server, baseUrl } = await startTestServer());
});
after(async () => {
  await deleteConversationsBySubjectPrefix(`Opportunity closed: ${PREFIX}`);
  await deleteConversationsBySubjectPrefix(`Opportunity updated: ${PREFIX}`);
  if (isDbConnected()) {
    const ids = (await OpportunityModel.find({ title: new RegExp(`^${PREFIX}`) }, { id: 1 }).lean<{ id: string }[]>()).map((o) => o.id);
    await BidModel.deleteMany({ opportunityId: { $in: ids } });
    await OpportunityModel.deleteMany({ id: { $in: ids } });
  }
  await stopTestServer(server);
});

describe("Opportunity checks (A3)", () => {
  it("refuses a past or unreadable deadline, a non-positive budget, an unknown tier, and bids closing after the deadline", async () => {
    for (const [extra, pattern] of [
      [{ deadline: "2020-01-01" }, /past/],
      [{ deadline: "not-a-date" }, /date like/],
      [{ budget: -500 }, /budget/],
      [{ budget: 0 }, /budget/],
      [{ requiredTier: "GOD_TIER" }, /requiredTier must be one of/],
      [{ deadline: inDays(10), bidsCloseAt: inDays(15) }, /on or before/],
      [{ title: "x".repeat(130) }, /title/],
    ] as const) {
      const res = await newOpp(extra);
      assert.strictEqual(res.status, 400, JSON.stringify(extra));
      assert.match(res.json.message, pattern);
    }
    assert.strictEqual((await newOpp()).status, 201);
  });

  it("no bids once the client's deadline has passed", async () => {
    const created = (await newOpp()).json.data;
    await force(created.id, { deadline: "2020-01-01" });
    const res = await call("POST", `/opportunities/${created.id}/bids`, { as: "studentA", body: bid });
    assert.strictEqual(res.status, 409);
    assert.match(res.json.message, /deadline for this work has passed/);
  });
});

describe("Allocation privacy (A8)", () => {
  it("students see who got the work only when it's them; staff always see it", async () => {
    const created = (await newOpp()).json.data;
    await force(created.id, { status: "ALLOCATED", allocatedStudentId: "stu-201" });
    const other = await call("GET", `/opportunities/${created.id}`, { as: "studentA" });
    assert.strictEqual(other.json.data.status, "ALLOCATED");
    assert.strictEqual(other.json.data.allocatedStudentId, undefined);
    const listed = (await call("GET", "/opportunities", { as: "studentA" })).json.data.find((o: any) => o.id === created.id);
    assert.strictEqual(listed.allocatedStudentId, undefined);
    assert.strictEqual((await call("GET", `/opportunities/${created.id}`, { as: "studentB" })).json.data.allocatedStudentId, "stu-201");
    assert.strictEqual((await call("GET", `/opportunities/${created.id}`, { as: "coordinator" })).json.data.allocatedStudentId, "stu-201");
  });
});

describe("Edit and close before allocation (C1) and missing opportunities (C8)", () => {
  it("PATCH needs OPPORTUNITY_CREATE; changes are checked; an allocated one can't be edited", async () => {
    const created = (await newOpp()).json.data;
    assert.strictEqual((await call("PATCH", `/opportunities/${created.id}`, { body: { budget: 6000 } })).status, 401);
    assert.strictEqual((await call("PATCH", `/opportunities/${created.id}`, { as: "studentA", body: { budget: 6000 } })).status, 403);
    assert.strictEqual((await call("PATCH", `/opportunities/${created.id}`, { as: "coordinator", body: {} })).status, 400);
    assert.strictEqual((await call("PATCH", `/opportunities/${created.id}`, { as: "coordinator", body: { deadline: "2020-02-02" } })).status, 400);
    const ok = await call("PATCH", `/opportunities/${created.id}`, { as: "coordinator", body: { budget: 6000, estimatedHours: 30, description: "Updated scope" } });
    assert.strictEqual(ok.status, 200);
    assert.strictEqual(ok.json.data.budget, 6000);
    assert.strictEqual(ok.json.data.estimatedHours, 30);
    await force(created.id, { status: "ALLOCATED" });
    assert.strictEqual((await call("PATCH", `/opportunities/${created.id}`, { as: "coordinator", body: { budget: 7000 } })).status, 409);
    assert.strictEqual((await call("PATCH", "/opportunities/does-not-exist", { as: "coordinator", body: { budget: 7000 } })).status, 404);
  });

  it("closing needs a reason, rejects live bids, tells bidders, and blocks new bids", async () => {
    const created = (await newOpp()).json.data;
    assert.strictEqual((await call("POST", `/opportunities/${created.id}/bids`, { as: "studentA", body: bid })).status, 201);
    assert.strictEqual((await call("POST", `/opportunities/${created.id}/close`, { as: "studentA", body: { reason: "Client withdrew" } })).status, 403);
    assert.strictEqual((await call("POST", `/opportunities/${created.id}/close`, { as: "coordinator", body: { reason: "no" } })).status, 400);
    const res = await call("POST", `/opportunities/${created.id}/close`, { as: "coordinator", body: { reason: "The client withdrew the project" } });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.json.data.status, "CLOSED");
    assert.strictEqual(res.json.data.closedReason, "The client withdrew the project");
    const myBids = (await call("GET", `/opportunities/${created.id}/bids`, { as: "studentA" })).json.data;
    assert.strictEqual(myBids[0].status, "REJECTED");
    const inbox = await call("GET", "/messages", { as: "studentA" });
    assert.ok(inbox.json.data.some((item: any) => item.conversation.subject === `Opportunity closed: ${created.title}`));
    assert.strictEqual((await call("POST", `/opportunities/${created.id}/close`, { as: "coordinator", body: { reason: "Second time" } })).status, 409);
    assert.strictEqual((await call("POST", `/opportunities/${created.id}/bids`, { as: "studentB", body: bid })).status, 409);
  });

  it("C8: bids of an opportunity that doesn't exist are a 404", async () => {
    assert.strictEqual((await call("GET", "/opportunities/does-not-exist/bids", { as: "coordinator" })).status, 404);
  });
});
