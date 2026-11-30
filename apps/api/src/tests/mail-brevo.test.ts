import { afterEach, describe, it } from "node:test";
import assert from "node:assert";
import { mailConfigProblems, mailSender, mailTransportName } from "../config/runtime.js";
import { BREVO_API_URL, sendMail, signupCodeEmail } from "../services/mail.service.js";

// MAIL-05 / MAIL-06 (docs/modules/email-codes.md §6): Render's free plan blocks SMTP ports, so the live site
// sends through Brevo's HTTPS API. fetch is replaced in these tests: nothing is ever sent for real.

const ENV_KEYS = ["MAIL_TRANSPORT", "BREVO_API_KEY", "MAIL_FROM", "SMTP_USER", "SMTP_PASS"] as const;
const saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
const realFetch = globalThis.fetch;

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  globalThis.fetch = realFetch;
});

describe("Email sending through Brevo (MAIL-05 / MAIL-06)", () => {
  it("prefers Brevo when a key is set, and still allows forcing a transport", () => {
    assert.strictEqual(mailTransportName({ BREVO_API_KEY: "k" }), "brevo");
    assert.strictEqual(mailTransportName({ BREVO_API_KEY: "k", SMTP_USER: "a@gmail.com", SMTP_PASS: "p" }), "brevo");
    assert.strictEqual(mailTransportName({ NODE_ENV: "production", BREVO_API_KEY: "k" }), "brevo");
    assert.strictEqual(mailTransportName({ NODE_TEST_CONTEXT: "child-v8", BREVO_API_KEY: "k" }), "memory", "tests never send");
    assert.strictEqual(mailTransportName({ MAIL_TRANSPORT: "smtp", BREVO_API_KEY: "k" }), "smtp");
    assert.strictEqual(mailTransportName({ MAIL_TRANSPORT: "brevo" }), "brevo");
  });

  it("reads the sender from MAIL_FROM, or falls back to SMTP_USER", () => {
    assert.deepStrictEqual(mailSender({ MAIL_FROM: "REVALANCHE <team@example.com>" }), { name: "REVALANCHE", email: "team@example.com" });
    assert.deepStrictEqual(mailSender({ MAIL_FROM: '"EduRev Team" <team@example.com>' }), { name: "EduRev Team", email: "team@example.com" });
    assert.deepStrictEqual(mailSender({ MAIL_FROM: "team@example.com" }), { name: "REVALANCHE", email: "team@example.com" });
    assert.deepStrictEqual(mailSender({ SMTP_USER: "me@gmail.com" }), { name: "REVALANCHE", email: "me@gmail.com" });
    assert.strictEqual(mailSender({}), null);
    assert.strictEqual(mailSender({ MAIL_FROM: "not an email" }), null);
  });

  it("refuses to start in production without a usable Brevo or SMTP setup", () => {
    assert.deepStrictEqual(mailConfigProblems({ NODE_ENV: "production", BREVO_API_KEY: "k", MAIL_FROM: "REVALANCHE <team@example.com>" }), []);
    assert.deepStrictEqual(mailConfigProblems({ NODE_ENV: "production", BREVO_API_KEY: "k", SMTP_USER: "me@gmail.com" }), [], "sender from SMTP_USER");
    assert.strictEqual(mailConfigProblems({ NODE_ENV: "production", BREVO_API_KEY: "k" }).length, 1, "no sender");
    assert.strictEqual(mailConfigProblems({ NODE_ENV: "production", MAIL_TRANSPORT: "brevo" }).length, 2, "no key, no sender");
    assert.strictEqual(mailConfigProblems({ NODE_ENV: "production" }).length, 2, "SMTP still checked when no Brevo key");
  });

  it("sends the code email to Brevo's API with the key and the verified sender", async () => {
    process.env.MAIL_TRANSPORT = "brevo";
    process.env.BREVO_API_KEY = "xkeysib-test";
    process.env.MAIL_FROM = "REVALANCHE <team@example.com>";
    let seen: { url: string; init: RequestInit } | null = null;
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      seen = { url: String(url), init: init! };
      return new Response(JSON.stringify({ messageId: "<1@relay>" }), { status: 201, headers: { "content-type": "application/json" } });
    }) as typeof fetch;

    const ok = await sendMail(signupCodeEmail("student@lpu.in", "Asha", "482913"));
    assert.strictEqual(ok, true);
    const call = seen as { url: string; init: RequestInit } | null;
    assert.ok(call, "Brevo was called");
    const { url, init } = call;
    assert.strictEqual(url, BREVO_API_URL);
    assert.strictEqual(init.method, "POST");
    assert.strictEqual((init.headers as Record<string, string>)["api-key"], "xkeysib-test");
    const body = JSON.parse(String(init.body));
    assert.deepStrictEqual(body.sender, { name: "REVALANCHE", email: "team@example.com" });
    assert.deepStrictEqual(body.to, [{ email: "student@lpu.in" }]);
    assert.match(body.subject, /482913/);
    assert.match(body.htmlContent, /482913/);
    assert.strictEqual(body.textContent, undefined, "one body type per request");
  });

  it("returns false (and logs) when Brevo refuses, without throwing", async () => {
    process.env.MAIL_TRANSPORT = "brevo";
    process.env.BREVO_API_KEY = "xkeysib-wrong";
    process.env.MAIL_FROM = "team@example.com";
    globalThis.fetch = (async () => new Response(JSON.stringify({ code: "unauthorized", message: "Key not found" }), { status: 401 })) as unknown as typeof fetch;
    const warnings: string[] = [];
    const realWarn = console.warn;
    console.warn = (msg: string) => void warnings.push(String(msg));
    try {
      assert.strictEqual(await sendMail(signupCodeEmail("student@lpu.in", "Asha", "111111")), false);
    } finally {
      console.warn = realWarn;
    }
    assert.match(warnings.join("\n"), /could not send.*Brevo answered 401.*Key not found/);
  });
});
