"use client";

import { useEffect, useRef, useState } from "react";
import { IconEye } from "@/components/ui/icons";

// Shared pieces of the sign-in / sign-up screens (docs/modules/login-redesign.md): soft filled inputs,
// a password box with a show/hide eye, six code boxes, a step bar and the rotating hero slides.

/** Soft filled input: peach tint, no border until focus. */
export const softField =
  "w-full rounded-xl border border-transparent bg-[#FEF1E4] px-4 py-3 text-sm text-[#30343B] placeholder-[#A59C93] outline-none transition focus:border-[#F2A65A] focus:bg-white focus:ring-2 focus:ring-[#FBD7B3]";

export function PasswordInput({
  id,
  value,
  onChange,
  autoComplete,
  placeholder,
  invalid,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete?: string;
  placeholder?: string;
  invalid?: boolean;
}) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative mt-1.5">
      <input
        autoComplete={autoComplete}
        className={`${softField} pr-11 ${invalid ? "!border-rose-300" : ""}`}
        id={id}
        maxLength={128}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        required
        type={shown ? "text" : "password"}
        value={value}
      />
      <button
        aria-label={shown ? "Hide password" : "Show password"}
        aria-pressed={shown}
        className={`absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 transition hover:text-[#30343B] ${shown ? "text-[#C27803]" : "text-[#8C93A0]"}`}
        onClick={() => setShown((s) => !s)}
        type="button"
      >
        <IconEye size={18} />
      </button>
    </div>
  );
}

/** Six boxes for the 6-digit email code. Paste and phone autofill both work. */
export function CodeBoxes({ value, onChange, id = "email-code" }: { value: string; onChange: (code: string) => void; id?: string }) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: 6 }, (_, i) => value[i] ?? "");

  const setAt = (index: number, raw: string) => {
    const clean = raw.replace(/\D/g, "");
    if (!clean) {
      onChange(value.slice(0, index) + value.slice(index + 1));
      return;
    }
    // Typing or pasting several digits fills the following boxes
    const next = (value.slice(0, index) + clean).slice(0, 6);
    onChange(next);
    refs.current[Math.min(next.length, 5)]?.focus();
  };

  return (
    <div className="mt-1.5 flex justify-between gap-2" role="group" aria-label="6-digit code">
      {digits.map((digit, i) => (
        <input
          aria-label={`Digit ${i + 1}`}
          autoComplete={i === 0 ? "one-time-code" : "off"}
          className={`${softField} !px-0 h-14 w-full min-w-0 text-center font-mono text-2xl font-bold ${digit ? "!bg-white !border-[#F2A65A]" : ""}`}
          id={i === 0 ? id : undefined}
          inputMode="numeric"
          key={i}
          onChange={(e) => setAt(i, e.target.value)}
          onFocus={(e) => e.target.select()}
          onKeyDown={(e) => {
            if (e.key === "Backspace" && !digit && i > 0) {
              onChange(value.slice(0, i - 1));
              refs.current[i - 1]?.focus();
            }
            if (e.key === "ArrowLeft" && i > 0) refs.current[i - 1]?.focus();
            if (e.key === "ArrowRight" && i < 5) refs.current[i + 1]?.focus();
          }}
          ref={(el) => {
            refs.current[i] = el;
          }}
          value={digit}
        />
      ))}
    </div>
  );
}

/** "1 Account — 2 Academic — 3 Verify" bar for the sign-up card. `current` is 0-based. */
export function StepBar({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="flex items-center gap-2" aria-label="Sign-up progress">
      {steps.map((label, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li aria-current={active ? "step" : undefined} className="flex flex-1 flex-col gap-1.5" key={label}>
            <span className={`h-1.5 rounded-full transition-all ${done || active ? "bg-[#F2A65A]" : "bg-[#F1E4D6]"} ${active ? "opacity-100" : done ? "opacity-70" : ""}`} />
            <span className={`text-[11px] font-bold ${active ? "text-[#30343B]" : done ? "text-[#C27803]" : "text-[#A59C93]"}`}>
              {done ? "✓" : i + 1} {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export type HeroSlide = { kicker: string; title: React.ReactNode; body: string; stats?: Array<{ value: React.ReactNode; label: string }> };

/** Rotating story slides for the left panel. Pauses on hover/focus; dots are real buttons. */
export function HeroCarousel({ slides, intervalMs = 6000 }: { slides: HeroSlide[]; intervalMs?: number }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused || slides.length < 2) return;
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setTimeout(() => setIndex((i) => (i + 1) % slides.length), intervalMs);
    return () => window.clearTimeout(timer);
  }, [index, paused, slides.length, intervalMs]);

  const slide = slides[index];
  return (
    <div onBlur={() => setPaused(false)} onFocus={() => setPaused(true)} onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
      <div aria-live="polite" className="min-h-[300px] xl:min-h-[320px]" key={index}>
        <p className="rise-in inline-flex rounded-full bg-white/10 px-3.5 py-1.5 text-xs font-bold text-[#FBD7B3] ring-1 ring-white/15 backdrop-blur">{slide.kicker}</p>
        <h1 className="rise-in mt-6 text-4xl font-extrabold leading-[1.1] tracking-tight text-white [animation-delay:80ms] xl:text-5xl">{slide.title}</h1>
        <p className="rise-in mt-5 max-w-md text-sm leading-relaxed text-[#C2DCF2] [animation-delay:160ms]">{slide.body}</p>
        {slide.stats && (
          <dl className="rise-in mt-8 grid max-w-md grid-cols-3 gap-3 [animation-delay:240ms]">
            {slide.stats.map((s) => (
              <div className="rounded-2xl bg-white/10 px-4 py-3 ring-1 ring-white/15 backdrop-blur" key={s.label}>
                <dd className="text-2xl font-extrabold text-white">{s.value}</dd>
                <dt className="mt-0.5 text-[11px] font-semibold text-[#C2DCF2]">{s.label}</dt>
              </div>
            ))}
          </dl>
        )}
      </div>
      <div className="mt-6 flex items-center gap-2">
        {slides.map((s, i) => (
          <button
            aria-label={`Show slide ${i + 1}: ${s.kicker}`}
            aria-current={i === index}
            className={`h-2 rounded-full transition-all ${i === index ? "w-8 bg-[#F2A65A]" : "w-2 bg-white/35 hover:bg-white/60"}`}
            key={s.kicker}
            onClick={() => setIndex(i)}
            type="button"
          />
        ))}
      </div>
    </div>
  );
}
