/**
 * A1 (docs/modules/security.md §S11): account tools for a real deployment, run from a laptop against any database.
 *
 *   npm run create-admin --workspace @edurev/api     → creates the first real Administrator
 *   npm run set-password --workspace @edurev/api     → sets a new password for any account (ends its sessions)
 *
 * Point it at the live database with MONGODB_URI (for example in apps/api/.env or the shell).
 * For scripts/CI, the answers can come from ACCOUNT_NAME, ACCOUNT_EMAIL and ACCOUNT_PASSWORD instead of prompts.
 */
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { connectDB } from "../config/db.js";
import { UserModel } from "../models/index.js";
import { DEV_DEFAULT_PASSWORD } from "../utils/seed.js";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function accountPasswordProblem(password: string): string | null {
  if (password.length < 8 || password.length > 128 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return "The password must be 8 to 128 characters and include a letter and a number.";
  }
  if (password === DEV_DEFAULT_PASSWORD) return "That is the public demo password. Choose another one.";
  return null;
}

function ask(question: string, hidden = false): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (hidden) {
    // Don't echo the password while it's typed
    (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s: string) => {
      if (s.includes(question)) process.stdout.write(s);
    };
  }
  return new Promise((resolve) =>
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write("\n");
      resolve(answer.trim());
    })
  );
}

async function readEmail(): Promise<string> {
  const email = (process.env.ACCOUNT_EMAIL ?? (await ask("Email: "))).trim().toLowerCase();
  if (!EMAIL.test(email)) throw new Error("That doesn't look like an email address.");
  return email;
}

async function readPassword(): Promise<string> {
  const password = process.env.ACCOUNT_PASSWORD ?? (await ask("New password: ", true));
  const problem = accountPasswordProblem(password);
  if (problem) throw new Error(problem);
  if (!process.env.ACCOUNT_PASSWORD) {
    const again = await ask("Type it again: ", true);
    if (again !== password) throw new Error("The two passwords don't match.");
  }
  return password;
}

async function createAdmin() {
  const name = (process.env.ACCOUNT_NAME ?? (await ask("Full name: "))).trim();
  if (name.length < 2 || name.length > 60) throw new Error("The name must be 2 to 60 characters.");
  const email = await readEmail();
  if (await UserModel.exists({ email })) throw new Error(`An account with ${email} already exists. Use set-password to change its password.`);
  const password = await readPassword();
  const passwordHash = await bcrypt.hash(password, await bcrypt.genSalt(10));
  const id = `usr-admin-${randomUUID().slice(0, 8)}`;
  await UserModel.create({ id, name, email, passwordHash, role: "ADMINISTRATOR", status: "ACTIVE", tokenVersion: 0 });
  console.log(`✅ Administrator created: ${email} (${id}). You can sign in now.`);
}

async function setPassword() {
  const email = await readEmail();
  if (!(await UserModel.exists({ email }))) throw new Error(`No account uses ${email}.`);
  const password = await readPassword();
  const passwordHash = await bcrypt.hash(password, await bcrypt.genSalt(10));
  // Same as a normal password change: every existing session of this account ends
  await UserModel.updateOne({ email }, { $set: { passwordHash }, $inc: { tokenVersion: 1 } });
  console.log(`✅ Password changed for ${email}. Its existing sessions have ended.`);
}

async function main() {
  const command = process.argv[2];
  if (command !== "create-admin" && command !== "set-password") {
    console.log("Usage: tsx src/scripts/accounts.ts <create-admin|set-password>");
    process.exitCode = 1;
    return;
  }
  if (!(await connectDB())) throw new Error("Could not connect to MongoDB. Check MONGODB_URI.");
  try {
    if (command === "create-admin") await createAdmin();
    else await setPassword();
  } finally {
    await mongoose.disconnect();
  }
}

// Only run when called as a script (the tests import accountPasswordProblem)
if (process.argv[1] && /accounts\.(ts|js)$/.test(process.argv[1])) {
  main().catch((err) => {
    console.error(`❌ ${(err as Error).message}`);
    process.exitCode = 1;
    void mongoose.disconnect();
  });
}
