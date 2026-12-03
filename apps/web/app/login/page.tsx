"use client";

import { useEffect, useState } from "react";
import { ServerWakeBanner } from "@/components/layout/server-wake-banner";
import { useRouter } from "next/navigation";
import { AvalancheCanvas } from "@/components/login/avalanche-canvas";
import { HeroCarousel, PasswordInput, softField, type HeroSlide } from "@/components/login/auth-ui";
import { CountUp } from "@/components/login/count-up";
import { VerifiedDone, VerifyEmailStep } from "@/components/login/email-code";
import { ForgotPasswordForm } from "@/components/login/forgot-password";
import { SignupForm } from "@/components/login/signup-form";
import { LogoMark } from "@/components/ui/logo";
import { useAuth } from "@/lib/auth-context";

// Hero slides (aggregate facts only: no rankings of students, no earnings figures)
const slides: HeroSlide[] = [
  {
    kicker: "Train → Bid → Earn → Grow",
    title: (
      <>
        Where student skills <span className="bg-gradient-to-r from-[#FBD7B3] via-[#F2A65A] to-[#E59443] bg-clip-text text-transparent">snowball</span> into real earnings.
      </>
    ),
    body: "One workspace for training, curated client work, academic safeguards and verified earnings. Built for the institution, owned by the student.",
    stats: [
      { value: <CountUp delay={500} value={0} suffix="%" />, label: "commission taken" },
      { value: <CountUp delay={500} value={4} />, label: "progression tiers" },
      { value: <CountUp delay={500} value={10} suffix="h" />, label: "weekly cap in term protects study" },
    ],
  },
  {
    kicker: "The climb",
    title: (
      <>
        Four tiers, one <span className="bg-gradient-to-r from-[#FBD7B3] via-[#F2A65A] to-[#E59443] bg-clip-text text-transparent">summit</span>.
      </>
    ),
    body: "Everyone starts at Starter. Skilled, Advanced and Elite open up as your training, CGPA and confirmed deliveries grow. Only an administrator ever changes your official tier.",
  },
  {
    kicker: "Study comes first",
    title: <>Work that never costs you your semester.</>,
    body: "Weekly hour caps, attendance and CGPA checks, and no new work in exam blackouts. The platform protects your academics before it offers you a project.",
  },
  {
    kicker: "Fair by design",
    title: <>No commission. No payment gateway.</>,
    body: "You keep what you earn. Staff verify your freelance earnings, and the institution only ever sees aggregate numbers: there is no public leaderboard.",
  },
];

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();

  // Demo logins are no longer pre-filled or offered as buttons (anyone could use them on a live site).
  // The 9 demo accounts are listed in docs/demo-accounts.md.
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [accountStatus, setAccountStatus] = useState<{ code: string; message: string } | null>(null);
  // Email codes (docs/modules/email-codes.md): "forgot" = forgot password, "verify" = a sign-up still typing its code
  const [mode, setMode] = useState<"signin" | "signup" | "forgot" | "verify" | "verified">("signin");
  const [info, setInfo] = useState("");

  // Deep link: /login?mode=signup opens the sign-up form
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("mode") === "signup") setMode("signup");
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      setError("Please fill in both email and password.");
      return;
    }

    setLoading(true);
    setError("");
    setInfo("");
    setAccountStatus(null);

    try {
      await login(email, password);
      router.push("/dashboard");
    } catch (err: any) {
      if (err?.code === "EMAIL_NOT_VERIFIED") {
        setMode("verify"); // VERIFY-01: the code screen again, with the email and password just typed
      } else if (err?.code === "ACCOUNT_PENDING" || err?.code === "ACCOUNT_REJECTED") {
        setAccountStatus({ code: err.code, message: err.message });
      } else {
        setError(err.message || "Invalid credentials. Please check your email and password.");
      }
    } finally {
      setLoading(false);
    }
  };

  const switchMode = (next: "signin" | "signup" | "forgot", prefillEmail?: string) => {
    setMode(next);
    setError("");
    setInfo("");
    setAccountStatus(null);
    if (prefillEmail) {
      setEmail(prefillEmail);
      setPassword("");
    }
  };

  return (
    <>
    {/* B10: the first visit often wakes the sleeping API; say so instead of a long silent wait */}
    <div className="fixed inset-x-0 top-0 z-50">
      <ServerWakeBanner />
    </div>
    <div className="min-h-screen bg-[#F7F7F6] lg:grid lg:grid-cols-[1.05fr_1fr]">
      {/* STORY PANEL */}
      <section className="relative hidden overflow-hidden bg-gradient-to-br from-[#30343B] via-[#2B3F58] to-[#204D7D] lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
        <div aria-hidden="true" className="login-blob absolute -left-24 top-10 h-80 w-80 rounded-full bg-[#F2A65A]/25 blur-3xl" />
        <div aria-hidden="true" className="login-blob absolute -right-16 top-1/3 h-96 w-96 rounded-full bg-[#3978B8]/35 blur-3xl [animation-delay:-5s]" />
        <div aria-hidden="true" className="login-blob absolute bottom-1/3 left-1/3 h-56 w-56 rounded-full bg-[#FBD7B3]/15 blur-3xl [animation-delay:-9s]" />

        <div className="relative z-10 flex flex-col p-12 pb-6 xl:p-16 xl:pb-8 [@media(max-height:800px)]:pt-8">
          <div className="rise-in flex items-center gap-3">
            <LogoMark className="rounded-xl shadow-lg ring-2 ring-white/20" size={44} />
            <div>
              <span className="block text-lg font-extrabold tracking-tight text-white">REVALANCHE</span>
              <span className="block text-xs font-semibold text-[#C2DCF2]">Institutional Earning OS</span>
            </div>
          </div>

          <div className="mt-14 max-w-xl xl:mt-20 [@media(max-height:800px)]:mt-8">
            <HeroCarousel slides={slides} />
          </div>
        </div>

        {/* The mountains take whatever height is left, so they never run into the text on short screens */}
        <div className="relative min-h-[140px] flex-1">
          <AvalancheCanvas className="absolute inset-0 h-full w-full" />
        </div>
      </section>

      {/* SIGN-IN PANEL */}
      <main className="flex min-h-screen min-w-0 flex-col items-center justify-center overflow-x-hidden bg-[#FDF3EA] px-4 py-10 sm:px-8">
        {/* Logo lockup above the card */}
        <div className="rise-in mb-6 flex items-center gap-3">
          <LogoMark className="logo-pop rounded-xl shadow-sm ring-2 ring-[#FBD7B3]" size={48} />
          <div>
            <span className="block text-xl font-extrabold leading-none tracking-tight text-[#30343B]">REVALANCHE</span>
            <span className="mt-1 block text-[10px] font-semibold uppercase tracking-[0.18em] text-[#C27803] sm:tracking-[0.3em]">Student operations workspace</span>
          </div>
        </div>
        <div className="rise-in w-full max-w-lg space-y-6 rounded-3xl bg-white p-7 shadow-[0_20px_50px_-20px_rgba(194,120,3,0.25)] ring-1 ring-[#F6E3D0] sm:p-9">
          <div className="text-center">
            <h2 className="mt-4 text-2xl font-extrabold tracking-tight text-[#30343B]">{mode === "signup" ? "Create your account" : mode === "forgot" ? "Forgot password" : "Welcome back"}</h2>
            <p className="mt-1 text-xs font-semibold text-[#3978B8]">
              {mode === "signup" ? "For students with an @lpu.in email" : mode === "forgot" ? "We'll help you back into your workspace" : "Sign in to your REVALANCHE workspace"}
            </p>
          </div>

          <div className="grid grid-cols-2 rounded-full bg-[#FEF1E4] p-1" role="tablist">
            {(["signin", "signup"] as const).map((m) => (
              <button
                aria-selected={mode === m || (m === "signin" && mode !== "signup")}
                className={`rounded-full py-2 text-sm font-bold transition ${mode === m || (m === "signin" && mode !== "signup") ? "bg-white text-[#30343B] shadow-sm ring-1 ring-[#FBD7B3]" : "text-[#666D7A] hover:text-[#30343B]"}`}
                key={m}
                onClick={() => switchMode(m)}
                role="tab"
                type="button"
              >
                {m === "signin" ? "Sign in" : "Create account"}
              </button>
            ))}
          </div>

          {mode === "signup" ? (
            <SignupForm onBackToSignIn={(prefill) => switchMode("signin", prefill)} />
          ) : mode === "forgot" ? (
            <ForgotPasswordForm
              initialEmail={email.includes("@revalanche.local") ? "" : email}
              onCancel={() => switchMode("signin")}
              onDone={(resetEmail) => {
                switchMode("signin", resetEmail);
                setInfo("Password changed. Sign in with your new password.");
              }}
            />
          ) : mode === "verify" ? (
            <VerifyEmailStep email={email.trim().toLowerCase()} justSent={false} onBack={() => switchMode("signin")} onVerified={() => setMode("verified")} password={password} />
          ) : mode === "verified" ? (
            <VerifiedDone email={email.trim().toLowerCase()} onBackToSignIn={() => switchMode("signin", email.trim().toLowerCase())} />
          ) : (
          <>
          {info && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-center text-sm font-semibold text-emerald-700" role="status">
              {info}
            </div>
          )}
          {accountStatus && (
            <div
              className={`rounded-xl border p-4 text-sm ${
                accountStatus.code === "ACCOUNT_PENDING" ? "border-[#FBD7B3] bg-[#FEF6EE] text-[#30343B]" : "border-rose-200 bg-rose-50 text-rose-800"
              }`}
              role="status"
            >
              <p className={`font-bold ${accountStatus.code === "ACCOUNT_PENDING" ? "text-[#C27803]" : "text-rose-700"}`}>
                {accountStatus.code === "ACCOUNT_PENDING" ? "⏳ Awaiting approval" : "Request not approved"}
              </p>
              <p className="mt-1 text-xs leading-relaxed">{accountStatus.message}</p>
              {accountStatus.code === "ACCOUNT_REJECTED" && (
                <button className="mt-2 text-xs font-bold text-[#3978B8] hover:underline" onClick={() => switchMode("signup")} type="button">
                  Update my details and apply again →
                </button>
              )}
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-center text-sm font-semibold text-rose-700">
              {error}
            </div>
          )}

          <form className="space-y-4" onSubmit={handleSubmit}>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#666D7A]" htmlFor="email">
                Email Address
              </label>
              <input
                id="email"
                className={`mt-1.5 ${softField}`}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="yourname@lpu.in"
                required
                type="email"
                value={email}
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label className="block text-xs font-bold uppercase tracking-wider text-[#666D7A]" htmlFor="password">
                  Password
                </label>
                <button className="text-xs font-bold text-[#C27803] hover:underline" onClick={() => switchMode("forgot")} type="button">
                  Forgot password?
                </button>
              </div>
              <PasswordInput autoComplete="current-password" id="password" onChange={setPassword} placeholder="Your password" value={password} />
            </div>

            <button
              className="w-full rounded-xl bg-[#F2A65A] py-3.5 text-sm font-bold text-[#30343B] shadow-sm ring-1 ring-[#FBD7B3] transition hover:bg-[#E59443] hover:shadow-[0_8px_20px_-6px_rgba(242,166,90,0.7)] active:scale-[0.99] disabled:opacity-50"
              disabled={loading}
              type="submit"
            >
              {loading ? "Authenticating…" : "Sign In to REVALANCHE"}
            </button>
          </form>

          </>
          )}
        </div>
      </main>
    </div>
    </>
  );
}
