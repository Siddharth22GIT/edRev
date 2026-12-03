import { after, before, describe, it } from "node:test";
import assert from "node:assert";
import type { Server } from "node:http";
import { BADGE_RULES, computeBadges, type BadgeInput } from "@edurev/types";
import { makeClient, startTestServer, stopTestServer } from "./helpers.js";

const base: BadgeInput = {
  tier: "TIER_1",
  skillCount: 0,
  hasBio: false,
  hasPhoto: false,
  portfolioLinkCount: 0,
  trainingConfirmed: 0,
  deliveriesConfirmed: 0,
  deliveriesOnTime: 0,
  verifiedEarnings: 0,
};
const earned = (input: BadgeInput) => computeBadges(input).filter((b) => b.earned).map((b) => b.id);

describe("Achievements and portfolio", () => {
  describe("badge rules (pure)", () => {
    it("a brand-new student has no badges, and every unearned badge shows progress", () => {
      const badges = computeBadges(base);
      assert.strictEqual(badges.length, BADGE_RULES.length);
      assert.deepStrictEqual(earned(base), []);
      for (const b of badges) assert.ok(b.progress && b.progress.current < b.progress.target, b.id);
    });

    it("awards badges from facts only", () => {
      assert.deepStrictEqual(earned({ ...base, hasBio: true, hasPhoto: true }), ["PROFILE_READY"]);
      assert.ok(earned({ ...base, trainingConfirmed: 3 }).includes("QUICK_LEARNER"));
      assert.ok(earned({ ...base, deliveriesConfirmed: 5, deliveriesOnTime: 5 }).includes("FIVE_DELIVERIES"));
      assert.ok(earned({ ...base, tier: "TIER_2" }).includes("CLIMBER"));
      assert.ok(!earned({ ...base, tier: "TIER_3" }).includes("SUMMITEER"));
      assert.ok(earned({ ...base, tier: "TIER_4" }).includes("SUMMITEER"));
    });

    it("Clockwork needs 3 on-time deliveries AND at least 90% on time", () => {
      assert.ok(earned({ ...base, deliveriesConfirmed: 3, deliveriesOnTime: 3 }).includes("ON_TIME"));
      assert.ok(!earned({ ...base, deliveriesConfirmed: 5, deliveriesOnTime: 3 }).includes("ON_TIME"), "60% on time");
    });

    it("progress never goes past the target", () => {
      const b = computeBadges({ ...base, skillCount: 4 }).find((x) => x.id === "SKILL_BUILDER");
      assert.deepStrictEqual(b?.progress, { current: 4, target: 5 });
    });
  });

  describe("endpoints", () => {
    let server: Server;
    let baseUrl = "";
    const call = makeClient(() => baseUrl);

    before(async () => {
      ({ server, baseUrl } = await startTestServer());
    });
    after(async () => {
      await stopTestServer(server);
    });

    for (const path of ["achievements", "portfolio"]) {
      it(`GET /students/:id/${path}: 401 without a token`, async () => {
        assert.strictEqual((await call("GET", `/students/stu-202/${path}`)).status, 401);
      });

      it(`GET /students/:id/${path}: a student reads their own but not another student's`, async () => {
        assert.strictEqual((await call("GET", `/students/stu-202/${path}`, { as: "studentA" })).status, 200);
        assert.strictEqual((await call("GET", `/students/stu-202/${path}`, { as: "studentB" })).status, 403);
      });

      it(`GET /students/:id/${path}: staff with record access can read any student`, async () => {
        assert.strictEqual((await call("GET", `/students/stu-202/${path}`, { as: "coordinator" })).status, 200);
        assert.strictEqual((await call("GET", `/students/stu-202/${path}`, { as: "faculty" })).status, 200);
      });

      it(`GET /students/:id/${path}: unknown student is 404`, async () => {
        assert.strictEqual((await call("GET", `/students/stu-does-not-exist/${path}`, { as: "coordinator" })).status, 404);
      });
    }

    it("achievements returns the full badge list", async () => {
      const res = await call("GET", "/students/stu-202/achievements", { as: "studentA" });
      assert.strictEqual(res.json.data.length, BADGE_RULES.length);
      assert.ok(res.json.data.every((b: any) => typeof b.earned === "boolean" && b.name && b.group));
    });

    it("portfolio shows work and skills but never money, CGPA or contact details", async () => {
      const res = await call("GET", "/students/stu-202/portfolio", { as: "studentA" });
      assert.strictEqual(res.status, 200);
      const { student, stats, deliveries, badges } = res.json.data;
      assert.strictEqual(student.id, "stu-202");
      assert.ok(Array.isArray(student.skills) && Array.isArray(deliveries) && Array.isArray(badges));
      assert.strictEqual(typeof stats.deliveriesConfirmed, "number");
      const text = JSON.stringify(res.json.data);
      for (const secret of ["cgpa", "earnings", "email", "phone", "amount", "budget"]) {
        assert.ok(!text.toLowerCase().includes(`"${secret}"`), `portfolio must not expose ${secret}`);
      }
    });
  });
});
