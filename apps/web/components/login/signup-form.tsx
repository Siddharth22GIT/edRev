"use client";

import { useEffect, useState } from "react";
import { academicYearOf, DEFAULT_SIGNUP_CATALOG, type SignupCatalog } from "@edurev/types";
import { CourseFields, courseState, type CourseValue } from "@/components/login/course-fields";
import { PasswordInput, softField, StepBar } from "@/components/login/auth-ui";
import { VerifiedDone, VerifyEmailStep } from "@/components/login/email-code";
import { IconCheckCircle, IconShield } from "@/components/ui/icons";
import { API_BASE } from "@/lib/api";

const field = `mt-1.5 ${softField}`;
const STEPS = ["Account", "Academic", "Security", "Verify"];
const labelCls = "block text-xs font-bold uppercase tracking-wider text-[#666D7A]";

/**
 * Student self sign-up. Creates a request that a Cell Coordinator or Administrator approves, after the student
 * verifies their college email with a 6-digit code (docs/modules/email-codes.md).
 */
export function SignupForm({ onBackToSignIn }: { onBackToSignIn: (email?: string) => void }) {
  const [config, setConfig] = useState<{ enabled: boolean; domains: string[]; catalog?: SignupCatalog; academicYear?: number } | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");
  // Sign-up details (docs/modules/signup-details.md): course, program and the year they joined
  const [details, setDetails] = useState<CourseValue>({ course: "", program: "", admissionYear: "", lateralEntry: false, durationYears: 4 });
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [accepted, setAccepted] = useState(false);
  const [website, setWebsite] = useState(""); // honeypot: hidden from people, bots fill it in
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stage, setStage] = useState<"form" | "code" | "verified">("form");
  const [step, setStep] = useState(0); // 0 account, 1 academic, 2 security (then the code screen)

  useEffect(() => {
    fetch(`${API_BASE}/auth/signup-config`)
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => setConfig(json?.data ?? { enabled: false, domains: ["lpu.in"] }))
      .catch(() => setConfig({ enabled: false, domains: ["lpu.in"] }));
  }, []);

  const domains = config?.domains ?? ["lpu.in"];
  const catalog = config?.catalog ?? DEFAULT_SIGNUP_CATALOG;
  const academicYear = config?.academicYear ?? academicYearOf(new Date().toISOString().slice(0, 10));
  const courseInfo = courseState(details, catalog, academicYear);
  const emailDomain = email.trim().toLowerCase().split("@")[1] ?? "";
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && domains.includes(emailDomain);
  const rules = [
    { ok: password.length >= 8, label: "8+ characters" },
    { ok: /[A-Za-z]/.test(password) && /\d/.test(password), label: "A letter and a number" },
    { ok: password.length > 0 && password === confirm, label: "Passwords match" },
  ];
  const accountOk = /^[A-Za-z][A-Za-z .'-]{1,59}$/.test(name.trim()) && emailOk && /^[A-Za-z0-9]{4,20}$/.test(registrationNumber.trim());
  const securityOk = rules.every((r) => r.ok) && accepted;
  const valid = accountOk && courseInfo.valid && securityOk;
  const stepOk = [accountOk, courseInfo.valid, securityOk][step];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Enter on the first two steps goes to the next step instead of sending
    if (step < 2) {
      if (stepOk) setStep(step + 1);
      return;
    }
    if (!valid) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/auth/signup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), email: email.trim(), registrationNumber: registrationNumber.trim(), ...courseInfo.payload, password, acceptSafeguards: accepted, website }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.message || "Sign-up failed. Please try again.");
      setStage("code");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sign-up failed. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const cleanEmail = email.trim().toLowerCase();
  if (stage === "code") {
    return (
      <div className="space-y-5">
        <StepBar current={3} steps={STEPS} />
        <VerifyEmailStep email={cleanEmail} onBack={() => setStage("form")} onVerified={() => setStage("verified")} password={password} />
      </div>
    );
  }
  if (stage === "verified") {
    return <VerifiedDone email={cleanEmail} onBackToSignIn={() => onBackToSignIn(cleanEmail)} />;
  }

  if (config && !config.enabled) {
    return (
      <div className="rounded-xl border border-[#E6E6E6] bg-[#F7F7F6] p-5 text-center text-sm text-[#666D7A]">
        <IconShield className="mx-auto mb-2 text-[#3978B8]" size={22} />
        <p className="font-bold text-[#30343B]">Sign-ups are currently closed</p>
        <p className="mt-1">Please contact your cell coordinator to get an account.</p>
      </div>
    );
  }

  return (
    <form className="space-y-5" onSubmit={submit}>
      <StepBar current={step} steps={STEPS} />
      {error && <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-center text-sm font-semibold text-rose-700">{error}</div>}

      {step === 0 && (
        <div className="rise-in space-y-4" key="s0">
          <div>
            <label className={labelCls} htmlFor="su-name">
              Full name
            </label>
            <input autoComplete="name" className={field} id="su-name" maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="As on your college ID" required value={name} />
          </div>

          <div>
            <label className={labelCls} htmlFor="su-email">
              College email
            </label>
            <input
              autoComplete="email"
              className={`${field} ${email && !emailOk ? "!border-rose-300" : ""}`}
              id="su-email"
              onChange={(e) => setEmail(e.target.value)}
              placeholder={`yourname@${domains[0]}`}
              required
              type="email"
              value={email}
            />
            <p className={`mt-1 text-[11px] ${email && !emailOk ? "font-semibold text-rose-600" : "text-[#8C93A0]"}`}>
              Only {domains.map((d) => `@${d}`).join(" / ")} addresses can register.
            </p>
          </div>

          <div>
            <label className={labelCls} htmlFor="su-reg">
              Registration no.
            </label>
            <input className={field} id="su-reg" maxLength={20} onChange={(e) => setRegistrationNumber(e.target.value)} placeholder="e.g. 12345678" required value={registrationNumber} />
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="rise-in" key="s1">
          <CourseFields academicYear={academicYear} catalog={catalog} onChange={setDetails} value={details} />
        </div>
      )}

      {step === 2 && (
        <div className="rise-in space-y-4" key="s2">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={labelCls} htmlFor="su-password">
                Password
              </label>
              <PasswordInput autoComplete="new-password" id="su-password" onChange={setPassword} value={password} />
            </div>
            <div>
              <label className={labelCls} htmlFor="su-confirm">
                Confirm password
              </label>
              <PasswordInput autoComplete="new-password" id="su-confirm" invalid={confirm.length > 0 && confirm !== password} onChange={setConfirm} value={confirm} />
            </div>
          </div>

          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
            {rules.map((r) => (
              <li className={r.ok ? "font-semibold text-emerald-700" : "text-[#8C93A0]"} key={r.label}>
                {r.ok ? "✓" : "○"} {r.label}
              </li>
            ))}
          </ul>

          {/* Honeypot: visually hidden and skipped by keyboard and screen readers */}
          <input aria-hidden="true" autoComplete="off" className="hidden" name="website" onChange={(e) => setWebsite(e.target.value)} tabIndex={-1} value={website} />

          <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-[#FEF1E4] p-3 text-xs leading-relaxed text-[#666D7A]">
            <input checked={accepted} className="mt-0.5 h-4 w-4 accent-[#F2A65A]" onChange={(e) => setAccepted(e.target.checked)} type="checkbox" />
            <span>
              I agree to the <strong className="text-[#30343B]">academic safeguards</strong>: a weekly work cap (10 hours in term, 20 in breaks), minimum CGPA rules and no new work
              during exam blackouts.
            </span>
          </label>
        </div>
      )}

      <div className="flex gap-3">
        {step > 0 && (
          <button className="rounded-xl px-5 py-3.5 text-sm font-bold text-[#666D7A] ring-1 ring-[#F1E4D6] transition hover:bg-[#FEF1E4] hover:text-[#30343B]" onClick={() => setStep(step - 1)} type="button">
            Back
          </button>
        )}
        {step < 2 ? (
          <button
            className="flex-1 rounded-xl bg-[#F2A65A] py-3.5 text-sm font-bold text-[#30343B] shadow-sm ring-1 ring-[#FBD7B3] transition hover:bg-[#E59443] active:scale-[0.99] disabled:opacity-50"
            disabled={!stepOk || !config}
            onClick={() => setStep(step + 1)}
            type="button"
          >
            Continue
          </button>
        ) : (
          <button
            className="flex-1 rounded-xl bg-[#F2A65A] py-3.5 text-sm font-bold text-[#30343B] shadow-sm ring-1 ring-[#FBD7B3] transition hover:bg-[#E59443] hover:shadow-[0_8px_20px_-6px_rgba(242,166,90,0.7)] active:scale-[0.99] disabled:opacity-50"
            disabled={!valid || submitting || !config}
            type="submit"
          >
            {submitting ? "Sending request…" : "Create my student account"}
          </button>
        )}
      </div>
      <p className="flex items-center justify-center gap-1.5 text-[11px] text-[#8C93A0]">
        <IconCheckCircle size={12} /> We&apos;ll email you a code to verify your address. New accounts start at TIER 1.
      </p>
    </form>
  );
}
