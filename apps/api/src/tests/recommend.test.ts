import { after, before, describe, it } from "node:test";
import assert from "node:assert";
import type { Server } from "node:http";
import { rankBidders, scoreBidder, type RecommendationInput } from "@edurev/types";
import { makeClient, startTestServer, stopTestServer } from "./helpers.js";

// E2 (docs/modules/bids-and-allocation.md §Recommendations): ranking rules and who may see them.

const bidder = (extra: Partial<RecommendationInput> = {}): RecommendationInput => ({
  studentId: "s",
  studentName: "Student",
  skillPercent: 100,
  skillLabel: "3 of 3 skills",
  delivered: 4,
  onTime: 4,
  activeProjects: 0,
  proposedAmount: 900,
  budget: 1000,
  blocks: [],
  warnings: [],
  ...extra,
});

describe("Recommendation rules (E2)", () => {
  it("a perfect fit scores 100, with a reason per factor", () => {
    const r = scoreBidder(bidder());
    assert.strictEqual(r.score, 100);
    assert.deepStrictEqual(r.reasons, ["3 of 3 skills", "100% on time (4 deliveries)", "No other project right now", "Within the client's budget"]);
  });

  it("a new student isn't punished for having no deliveries (neutral record points)", () => {
    const r = scoreBidder(bidder({ delivered: 0, onTime: 0 }));
    assert.ok(r.breakdown.record > 0 && r.breakdown.record < 25);
    assert.ok(r.reasons.includes("No deliveries yet"));
  });

  it("load, price and warnings lower the score; a blocked student scores 0 and is never recommended", () => {
    assert.ok(scoreBidder(bidder({ activeProjects: 2 })).score < 100);
    assert.ok(scoreBidder(bidder({ proposedAmount: 1500 })).score < scoreBidder(bidder({ proposedAmount: 1050 })).score);
    assert.strictEqual(scoreBidder(bidder({ warnings: ["Attendance not recorded"] })).score, 95);
    const blocked = scoreBidder(bidder({ blocks: ["Weekly hours are full."] }));
    assert.strictEqual(blocked.score, 0);
    assert.strictEqual(blocked.eligible, false);
    assert.match(blocked.reasons[0], /^Blocked: Weekly hours/);
  });

  it("ranks eligible bidders first, by score, and marks only the top eligible one", () => {
    const ranked = rankBidders([
      bidder({ studentId: "a", studentName: "Blocked Top", blocks: ["Exam blackout."] }),
      bidder({ studentId: "b", studentName: "Half Skills", skillPercent: 50 }),
      bidder({ studentId: "c", studentName: "Full Skills" }),
    ]);
    assert.deepStrictEqual(ranked.map((r) => r.studentId), ["c", "b", "a"]);
    assert.deepStrictEqual(ranked.map((r) => r.recommended), [true, false, false]);
    assert.strictEqual(rankBidders([bidder({ blocks: ["x"] })])[0].recommended, false, "nobody recommended when all are blocked");
  });
});

describe("GET /opportunities/:id/recommendations (E2)", () => {
  let server: Server;
  let baseUrl = "";
  const call = makeClient(() => baseUrl);
  before(async () => {
    ({ server, baseUrl } = await startTestServer());
  });
  after(async () => {
    await stopTestServer(server);
  });

  it("needs a login and OPPORTUNITY_ALLOCATE; a missing opportunity is a 404", async () => {
    assert.strictEqual((await call("GET", "/opportunities/opp-1025/recommendations")).status, 401);
    for (const as of ["studentA", "faculty", "editor"] as const) assert.strictEqual((await call("GET", "/opportunities/opp-1025/recommendations", { as })).status, 403, as);
    assert.strictEqual((await call("GET", "/opportunities/does-not-exist/recommendations", { as: "analyst" })).status, 404);
  });

  it("ranks the live bids of an opportunity with reasons", async () => {
    const res = await call("GET", "/opportunities/opp-1025/recommendations", { as: "coordinator" });
    assert.strictEqual(res.status, 200);
    assert.ok(Array.isArray(res.json.data));
    for (const r of res.json.data) {
      assert.ok(r.reasons.length >= 4);
      assert.ok(r.score >= 0 && r.score <= 100);
    }
  });
});
