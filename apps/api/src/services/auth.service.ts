import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { DEFAULT_USER_PREFERENCES, type AuthResponse, type User, type UserPreferences } from "@edurev/types";
import { isDbConnected } from "../config/db.js";
import { demoLoginsBlocked, DEV_JWT_SECRET } from "../config/runtime.js";
import { UserModel } from "../models/index.js";
import { DEV_DEFAULT_PASSWORD, seedUsersList } from "../utils/seed.js";
import { needsEmailVerification } from "./email-codes.service.js";

// S2: production refuses to start with the development secret (see config/runtime.ts)
const JWT_SECRET = process.env.JWT_SECRET || DEV_JWT_SECRET;
// S5: sessions last one day by default (was 7 days)
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "1d";

/** Signs a session token. `tv` (token version) lets us end every session of a user at once (S5). */
function signSessionToken(user: Pick<User, "id" | "name" | "email" | "role" | "studentId" | "tokenVersion">): string {
  const payload = { id: user.id, name: user.name, email: user.email, role: user.role, studentId: user.studentId, tv: user.tokenVersion ?? 0 };
  return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN as any });
}

// Demo data mode keeps preference changes in memory (they reset on restart, like all mock data)
const mockPreferences = new Map<string, Partial<UserPreferences>>();

function withPreferences<T extends { id: string; preferences?: Partial<UserPreferences> }>(user: T): T & { preferences: UserPreferences } {
  const stored = isDbConnected() ? user.preferences : mockPreferences.get(user.id);
  return { ...user, preferences: { ...DEFAULT_USER_PREFERENCES, ...(stored ?? {}) } };
}

// A9: a fixed hash to compare against when the email isn't found (same cost factor as real hashes)
let timingHashCache: string | null = null;
async function getTimingHash() {
  if (!timingHashCache) timingHashCache = await bcrypt.hash("timing-equaliser-not-a-real-password", 10);
  return timingHashCache;
}

// Pre-calculate hash for mock/fallback mode
let mockHashCache: string | null = null;
async function getMockHash() {
  if (!mockHashCache) {
    mockHashCache = await bcrypt.hash(DEV_DEFAULT_PASSWORD, 10);
  }
  return mockHashCache;
}

export async function loginService(rawEmail: string, password: string): Promise<AuthResponse> {
  let user: User | null = null;
  const email = rawEmail.trim().toLowerCase();

  if (isDbConnected()) {
    user = await UserModel.findOne({ email }).select("+tokenVersion").lean<User>();
  } else {
    const seedUser = seedUsersList.find((u) => u.email.toLowerCase() === email.toLowerCase());
    if (seedUser) {
      user = {
        ...seedUser,
        passwordHash: await getMockHash(),
      };
    }
  }

  if (!user || !user.passwordHash) {
    // A9: spend the same time as a real password check, so the reply time doesn't reveal which emails have accounts
    await bcrypt.compare(password, await getTimingHash());
    const err: any = new Error("Invalid email or password.");
    err.statusCode = 401;
    throw err;
  }

  const isValidPassword = await bcrypt.compare(password, user.passwordHash);
  if (!isValidPassword) {
    const err: any = new Error("Invalid email or password.");
    err.statusCode = 401;
    throw err;
  }

  // A1: the shared demo password is public, so a production server refuses it unless ALLOW_DEMO_LOGINS=true
  if (password === DEV_DEFAULT_PASSWORD && demoLoginsBlocked()) {
    const err: any = new Error("This account still uses the shared demo password, which is turned off on this server. Ask an Administrator to set a new password.");
    err.statusCode = 403;
    err.code = "DEMO_PASSWORD_BLOCKED";
    throw err;
  }

  // Email codes (VERIFY-01): a new sign-up types its email code first. Only revealed after a correct password.
  if (needsEmailVerification(user)) {
    const err: any = new Error(`Please verify your email first: enter the 6-digit code we sent to ${user.email}. You can ask for a new code.`);
    err.statusCode = 403;
    err.code = "EMAIL_NOT_VERIFIED";
    throw err;
  }

  // Self-signed-up accounts must be approved first. Only revealed after a correct password.
  if (user.status === "PENDING_APPROVAL") {
    const err: any = new Error("Your account is awaiting approval by your institution. You'll be able to sign in once it's approved.");
    err.statusCode = 403;
    err.code = "ACCOUNT_PENDING";
    throw err;
  }
  if (user.status === "REJECTED") {
    const reason = user.signup?.rejectionReason ? ` Reason: ${user.signup.rejectionReason}` : "";
    const err: any = new Error(`Your sign-up request was not approved.${reason} You can correct your details and apply again.`);
    err.statusCode = 403;
    err.code = "ACCOUNT_REJECTED";
    throw err;
  }

  const token = signSessionToken(user);

  const { passwordHash: _, tokenVersion: _tv, ...safeUser } = user;
  return {
    token,
    user: withPreferences(safeUser),
  };
}

/**
 * C7 (R-21): "Sign out of all devices". Increasing tokenVersion makes every token issued so far invalid (this device
 * included), the same way a password change does. Demo data mode keeps no token versions, so it answers 503.
 */
export async function endAllSessionsService(userId: string): Promise<void> {
  if (!isDbConnected()) {
    const err: any = new Error("Signing out everywhere needs the database (not available in demo data mode).");
    err.statusCode = 503;
    throw err;
  }
  const res = await UserModel.updateOne({ id: userId }, { $inc: { tokenVersion: 1 } });
  if (res.matchedCount === 0) {
    const err: any = new Error("Account not found.");
    err.statusCode = 404;
    throw err;
  }
}

export async function getMeService(userId: string): Promise<Omit<User, "passwordHash">> {
  let user: User | null = null;

  if (isDbConnected()) {
    user = await UserModel.findOne({ id: userId }).lean<User>();
  } else {
    const seedUser = seedUsersList.find((u) => u.id === userId);
    if (seedUser) {
      user = {
        ...seedUser,
        passwordHash: "",
      };
    }
  }

  if (!user) {
    const err: any = new Error("User not found.");
    err.statusCode = 404;
    throw err;
  }

  const { passwordHash: _, ...safeUser } = user;
  return withPreferences(safeUser);
}

/**
 * Changes the signed-in user's password after checking the current one. Not available on demo data.
 * S5: also ends every existing session (other devices, stolen tokens) and returns a fresh token for this one.
 */
export async function changePasswordService(userId: string, currentPassword: string, newPassword: string): Promise<{ token: string }> {
  if (!isDbConnected()) {
    const err: any = new Error("Passwords can't be changed in demo data mode (no database is connected).");
    err.statusCode = 503;
    throw err;
  }

  const user = await UserModel.findOne({ id: userId });
  if (!user) {
    const err: any = new Error("User not found.");
    err.statusCode = 404;
    throw err;
  }

  const matches = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!matches) {
    const err: any = new Error("Your current password is incorrect.");
    err.statusCode = 400;
    throw err;
  }

  const updated = await UserModel.findOneAndUpdate(
    { id: userId },
    { $set: { passwordHash: await bcrypt.hash(newPassword, 10) }, $inc: { tokenVersion: 1 } },
    { new: true }
  )
    .select("+tokenVersion")
    .lean<User>();
  return { token: signSessionToken(updated ?? user.toObject()) };
}

/** Saves the signed-in user's personal preferences (only known keys, validated by the controller). */
export async function updatePreferencesService(userId: string, update: Partial<UserPreferences>): Promise<UserPreferences> {
  if (isDbConnected()) {
    const user = await UserModel.findOne({ id: userId });
    if (!user) {
      const err: any = new Error("User not found.");
      err.statusCode = 404;
      throw err;
    }
    const current = user.preferences?.toObject?.() ?? user.preferences ?? {};
    user.set("preferences", { ...DEFAULT_USER_PREFERENCES, ...current, ...update });
    await user.save();
    return { ...DEFAULT_USER_PREFERENCES, ...user.preferences.toObject() };
  }

  if (!seedUsersList.some((u) => u.id === userId)) {
    const err: any = new Error("User not found.");
    err.statusCode = 404;
    throw err;
  }
  const merged = { ...DEFAULT_USER_PREFERENCES, ...(mockPreferences.get(userId) ?? {}), ...update };
  mockPreferences.set(userId, merged);
  return merged;
}

/**
 * S5: checks a valid token still belongs to a usable session. Returns a reason when it doesn't:
 * the account is no longer active, or its token version moved on (password changed elsewhere).
 * Tokens for ids with no user record are left alone (no account is ever deleted; only someone with the
 * secret could create such a token). Demo data mode has no stored sessions to check.
 */
export async function sessionProblem(decoded: { id?: string; tv?: number }): Promise<string | null> {
  if (!isDbConnected() || !decoded?.id) return null;
  const user = await UserModel.findOne({ id: decoded.id }).select("+tokenVersion status").lean<Pick<User, "status" | "tokenVersion">>();
  if (!user) return null;
  if (user.status === "PENDING_APPROVAL" || user.status === "REJECTED") return "Your account is not active. Please contact your cell coordinator.";
  if ((user.tokenVersion ?? 0) !== (decoded.tv ?? 0)) return "Your session has ended. Please sign in again.";
  return null;
}

export function verifyJwtToken(token: string): any {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch (error) {
    const err: any = new Error("Invalid or expired token.");
    err.statusCode = 401;
    throw err;
  }
}
