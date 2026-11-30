// Runtime safety switches (Phase 1 security, see docs/modules/security.md).

/** The development fallback secret. Fine on a laptop, never acceptable in production. */
export const DEV_JWT_SECRET = "revalanche_dev_jwt_secret_key_change_in_production";

export function isProduction(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.NODE_ENV === "production";
}

/**
 * S1: demo data mode (in-memory mock data, shared dev password) is only allowed outside production,
 * unless explicitly re-enabled with ALLOW_DEMO_MODE=true (e.g. a classroom demo without MongoDB).
 */
export function demoModeAllowed(env: NodeJS.ProcessEnv = process.env): boolean {
  return !isProduction(env) || env.ALLOW_DEMO_MODE === "true";
}

/**
 * A1 (docs/modules/security.md §S11): demo accounts and demo records are created on an empty database only outside
 * production, or when SEED_DEMO_DATA=true is set on purpose (a classroom demo server).
 */
export function shouldSeedDemoData(env: NodeJS.ProcessEnv = process.env): boolean {
  return !isProduction(env) || env.SEED_DEMO_DATA === "true";
}

/**
 * A1: in production, signing in with the shared demo password is refused unless ALLOW_DEMO_LOGINS=true.
 * The password is public (README), so a live site must not accept it by default.
 */
export function demoLoginsBlocked(env: NodeJS.ProcessEnv = process.env): boolean {
  return isProduction(env) && env.ALLOW_DEMO_LOGINS !== "true";
}

/** S2: problems that must stop a production server from starting. Empty list = safe to start. */
export function productionConfigProblems(env: NodeJS.ProcessEnv = process.env): string[] {
  if (!isProduction(env)) return [];
  const problems: string[] = [];
  const secret = env.JWT_SECRET ?? "";
  if (!secret) problems.push("JWT_SECRET is not set.");
  else if (secret === DEV_JWT_SECRET) problems.push("JWT_SECRET is still the development default.");
  else if (secret.length < 32) problems.push("JWT_SECRET must be at least 32 characters.");
  return problems;
}

export type MailTransportName = "memory" | "console" | "smtp" | "brevo";

/**
 * Email codes (docs/modules/email-codes.md §6): where emails go. MAIL_TRANSPORT forces one; the Node test runner
 * gets the in-memory outbox; a BREVO_API_KEY sends through Brevo's HTTPS API (the live site: Render's free plan
 * blocks SMTP ports, MAIL-05); otherwise production and any server with SMTP_USER + SMTP_PASS uses SMTP, and
 * development prints emails (and their codes) in the API terminal.
 */
export function mailTransportName(env: NodeJS.ProcessEnv = process.env): MailTransportName {
  const forced = env.MAIL_TRANSPORT;
  if (forced === "memory" || forced === "console" || forced === "smtp" || forced === "brevo") return forced;
  if (env.NODE_TEST_CONTEXT) return "memory";
  if (env.BREVO_API_KEY) return "brevo";
  if (isProduction(env) || (env.SMTP_USER && env.SMTP_PASS)) return "smtp";
  return "console";
}

/** The sender of real emails: MAIL_FROM ("Name <email>" or a bare email), else SMTP_USER. Brevo needs it verified. */
export function mailSender(env: NodeJS.ProcessEnv = process.env): { name: string; email: string } | null {
  const raw = (env.MAIL_FROM ?? "").trim();
  const named = raw.match(/^"?([^"<]*?)"?\s*<([^<>\s]+@[^<>\s]+)>$/);
  if (named) return { name: named[1].trim() || "REVALANCHE", email: named[2] };
  if (/^[^\s@<>]+@[^\s@<>]+$/.test(raw)) return { name: "REVALANCHE", email: raw };
  if (env.SMTP_USER) return { name: "REVALANCHE", email: env.SMTP_USER.trim() };
  return null;
}

/** MAIL-02: problems that must stop a production server from starting (kept apart from the S2 secret check). */
export function mailConfigProblems(env: NodeJS.ProcessEnv = process.env): string[] {
  if (!isProduction(env)) return [];
  const transport = mailTransportName(env);
  const problems: string[] = [];
  if (transport === "brevo") {
    if (!env.BREVO_API_KEY) problems.push("BREVO_API_KEY is not set (email codes can't be sent).");
    if (!mailSender(env)) problems.push("MAIL_FROM is not set (the sender verified in Brevo).");
    return problems;
  }
  if (transport !== "smtp") return ["MAIL_TRANSPORT must be brevo or smtp in production (students need their email codes)."];
  if (!env.SMTP_USER) problems.push("SMTP_USER is not set (email codes can't be sent).");
  if (!env.SMTP_PASS) problems.push("SMTP_PASS is not set (email codes can't be sent).");
  return problems;
}

/** S14: development only. The web app opened through any loopback address and port (localhost, 127.0.0.1, [::1]). */
const LOOPBACK_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/;

/** The web origins named in WEB_ORIGIN (comma-separated). Defaults to the dev web app. */
export function configuredWebOrigins(env: NodeJS.ProcessEnv = process.env): string[] {
  return (env.WEB_ORIGIN ?? "http://localhost:3000")
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

/**
 * S14: which browser origins may call the API (CORS). Always the WEB_ORIGIN list. Outside production also any
 * loopback origin, so opening the app as http://127.0.0.1:3000, or on port 3001 when 3000 is busy, still works.
 * Production stays exact: only WEB_ORIGIN.
 */
export function isAllowedWebOrigin(origin: string, env: NodeJS.ProcessEnv = process.env): boolean {
  if (configuredWebOrigins(env).includes(origin)) return true;
  return !isProduction(env) && LOOPBACK_ORIGIN.test(origin);
}
