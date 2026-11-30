import { after, afterEach, before, describe, it } from "node:test";
import assert from "node:assert";
import type { Server } from "node:http";
import { demoLoginsBlocked, shouldSeedDemoData } from "../config/runtime.js";
import { accountPasswordProblem } from "../scripts/accounts.js";
import { makeClient, startTestServer, stopTestServer } from "./helpers.js";

// A1 + A9 (docs/modules/security.md §S11–S12): demo accounts never appear on a production database by accident,
// the public demo password is refused on a live server, and login time doesn't reveal which emails have accounts.

let server: Server;
let baseUrl = "";
let connected = false;
const call = makeClient(() => baseUrl);
const savedEnv = { NODE_ENV: process.env.NODE_ENV, ALLOW_DEMO_LOGINS: process.env.ALLOW_DEMO_LOGINS };

before(async () => {
  ({ server, baseUrl, connected } = await startTestServer());
});
after(async () => {
  await stopTestServer(server);
});
afterEach(() => {
  for (const [k, v] of Object.entries(savedEnv)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});

describe("Demo accounts on a live server (A1)", () => {
  it("seeds demo data only outside production, or when SEED_DEMO_DATA=true", () => {
    assert.strictEqual(shouldSeedDemoData({}), true);
    assert.strictEqual(shouldSeedDemoData({ NODE_ENV: "development" }), true);
    assert.strictEqual(shouldSeedDemoData({ NODE_ENV: "production" }), false);
    assert.strictEqual(shouldSeedDemoData({ NODE_ENV: "production", SEED_DEMO_DATA: "true" }), true);
    assert.strictEqual(shouldSeedDemoData({ NODE_ENV: "production", SEED_DEMO_DATA: "yes" }), false, "only the exact value turns it on");
  });

  it("blocks the shared demo password only in production, unless ALLOW_DEMO_LOGINS=true", () => {
    assert.strictEqual(demoLoginsBlocked({}), false);
    assert.strictEqual(demoLoginsBlocked({ NODE_ENV: "production" }), true);
    assert.strictEqual(demoLoginsBlocked({ NODE_ENV: "production", ALLOW_DEMO_LOGINS: "true" }), false);
  });

  // In demo data mode a production server answers 503 to everything (S1), so these two need MongoDB
  it("refuses a demo login with the shared password on a production server, with a clear code", async (t) => {
    if (!connected) return t.skip("production never runs in demo data mode");
    process.env.NODE_ENV = "production";
    const blocked = await call("POST", "/auth/login", { body: { email: "student@revalanche.local", password: "Password123!" } });
    assert.strictEqual(blocked.status, 403);
    assert.strictEqual(blocked.json.code, "DEMO_PASSWORD_BLOCKED");
    assert.ok(!blocked.json.token);

    process.env.ALLOW_DEMO_LOGINS = "true";
    const allowed = await call("POST", "/auth/login", { body: { email: "student@revalanche.local", password: "Password123!" } });
    assert.strictEqual(allowed.status, 200);
    assert.ok(allowed.json.token);
  });

  it("a wrong password still says 'Invalid email or password' (the block never reveals anything first)", async (t) => {
    if (!connected) return t.skip("production never runs in demo data mode");
    process.env.NODE_ENV = "production";
    const res = await call("POST", "/auth/login", { body: { email: "student@revalanche.local", password: "NotTheRightOne9" } });
    assert.strictEqual(res.status, 401);
    assert.strictEqual(res.json.message, "Invalid email or password.");
  });

  it("the account scripts refuse weak passwords and the public demo password", () => {
    assert.match(accountPasswordProblem("short1") ?? "", /8 to 128/);
    assert.match(accountPasswordProblem("onlyletters") ?? "", /letter and a number/);
    assert.match(accountPasswordProblem("Password123!") ?? "", /public demo password/);
    assert.strictEqual(accountPasswordProblem("A-much-better-pass-2026"), null);
  });
});

describe("Login timing (A9)", () => {
  // One attempt per email, so the login lock-out (failures per email) never kicks in and skews the timing
  async function medianMs(emails: string[]) {
    const times: number[] = [];
    for (const email of emails) {
      const t0 = performance.now();
      await call("POST", "/auth/login", { body: { email, password: "Wrong-pass-19" } });
      times.push(performance.now() - t0);
    }
    return times.sort((a, b) => a - b)[Math.floor(times.length / 2)];
  }

  it("an unknown email takes about as long as a wrong password for a real account", async () => {
    const unknown = await medianMs(["nobody.1@revalanche.local", "nobody.2@revalanche.local", "nobody.3@revalanche.local"]);
    const known = await medianMs(["dean@revalanche.local", "placement@revalanche.local", "guild@revalanche.local"]);
    // Before A9 this was ~4 ms vs ~88 ms. A password hash now runs in both cases.
    assert.ok(unknown > known * 0.4, `unknown ${unknown.toFixed(0)} ms vs known ${known.toFixed(0)} ms`);
  });
});
