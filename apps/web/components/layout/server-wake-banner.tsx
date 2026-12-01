"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { API_BASE } from "@/lib/api";

// B10 (docs/modules/ui-shell.md): the free hosting plan puts the API to sleep after a quiet spell, and the first
// request then takes up to a minute. Instead of silent skeletons, say what's happening. Uses the public /health check
// (the one place a bare fetch is allowed).

const SLOW_AFTER_MS = 3000;
const GIVE_UP_AFTER_MS = 90000;

export function ServerWakeBanner() {
  const [state, setState] = useState<"ok" | "waking" | "down">("ok");
  const [seconds, setSeconds] = useState(0);
  const attempt = useRef(0);

  const check = useCallback(() => {
    const mine = ++attempt.current;
    const started = Date.now();
    setState("ok");
    setSeconds(0);
    const slow = window.setTimeout(() => mine === attempt.current && setState("waking"), SLOW_AFTER_MS);
    const tick = window.setInterval(() => mine === attempt.current && setSeconds(Math.round((Date.now() - started) / 1000)), 1000);
    const controller = new AbortController();
    const giveUp = window.setTimeout(() => controller.abort(), GIVE_UP_AFTER_MS);
    fetch(`${API_BASE}/health`, { signal: controller.signal, cache: "no-store" })
      .then((res) => {
        if (mine === attempt.current) setState(res.ok || res.status === 503 ? "ok" : "down");
      })
      .catch(() => mine === attempt.current && setState("down"))
      .finally(() => {
        window.clearTimeout(slow);
        window.clearTimeout(giveUp);
        window.clearInterval(tick);
      });
  }, []);

  useEffect(() => {
    check();
    return () => {
      attempt.current++;
    };
  }, [check]);

  if (state === "ok") return null;
  return (
    <div aria-live="polite" className="!mt-0 border-b border-[#FBD7B3] bg-[#FEF6EE] px-4 py-2.5 text-center text-sm text-brand-text" role="status">
      {state === "waking" ? (
        <>
          <span aria-hidden className="mr-2 inline-block h-2 w-2 animate-pulse rounded-full bg-brand-orange align-middle" />
          <strong>Waking up the server…</strong> It sleeps when nobody has used it for a while; this can take up to a minute.{" "}
          <span className="num text-brand-text-muted">{seconds}s</span>
        </>
      ) : (
        <>
          <strong>The server isn&apos;t answering.</strong> Check your connection and{" "}
          <button className="font-bold text-brand-blue underline" onClick={check} type="button">
            try again
          </button>
          .
        </>
      )}
    </div>
  );
}
