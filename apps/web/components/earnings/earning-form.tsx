"use client";

import { useState } from "react";
import { CURRENCY_SYMBOLS, DEFAULT_EXCHANGE_RATES, EARNING_CURRENCIES, EARNING_TEXT_LIMITS, convertToInr, type EarningCurrency } from "@edurev/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FileDrop, type PickedFile } from "@/components/ui/file-drop";
import { useApi } from "@/lib/api";
import { formatCurrency } from "@/lib/format";
import { useResource } from "@/lib/use-resource";
import { useToast } from "@/lib/toast";

// Earnings (docs/modules/earnings.md): a student records money earned outside the institution. A2: the rupee value
// uses the institution's rate (shown before sending), never one the student types. C4: the date it was earned.

const PLATFORMS = ["Upwork", "Fiverr", "Freelancer", "Toptal", "Direct client"];
const field =
  "mt-1.5 w-full rounded-xl border border-brand-border bg-[#F7F7F6] px-3.5 py-2.5 text-sm text-brand-text outline-none transition focus:border-brand-blue focus:bg-white focus:ring-2 focus:ring-brand-blue-border";
const labelCls = "block text-xs font-bold uppercase tracking-wider text-brand-text-muted";
const todayLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export interface EarningDraft {
  platformName: string;
  projectTitle: string;
  amount: string;
  currency: EarningCurrency;
  earningDate: string;
  evidence: string;
}

export const emptyDraft = (): EarningDraft => ({ platformName: "Upwork", projectTitle: "", amount: "", currency: "USD", earningDate: todayLocal(), evidence: "" });

export function EarningForm({ initial, onSubmitted }: { initial?: EarningDraft; onSubmitted: () => void }) {
  const { apiFetch } = useApi();
  const { toast } = useToast();
  const rates = useResource<Record<EarningCurrency, number>>("/earnings/rates");
  const start = initial ?? emptyDraft();
  const [draft, setDraft] = useState<EarningDraft>(start);
  const [otherPlatform, setOtherPlatform] = useState(PLATFORMS.includes(start.platformName) ? "" : start.platformName);
  const [screenshot, setScreenshot] = useState<PickedFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const set = (patch: Partial<EarningDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const isOther = !PLATFORMS.includes(draft.platformName);
  const platform = (isOther ? otherPlatform : draft.platformName).trim();
  const amount = Number(draft.amount);
  const rate = (rates.data ?? DEFAULT_EXCHANGE_RATES)[draft.currency];
  const preview = amount > 0 ? convertToInr(amount, rate) : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!platform) return setProblem("Name the platform or client.");
    if (!(amount > 0)) return setProblem("Enter the amount you were paid.");
    if (!draft.earningDate || draft.earningDate > todayLocal()) return setProblem("Choose the date you were paid (not in the future).");
    setBusy(true);
    setProblem(null);
    try {
      const res = await apiFetch("/earnings", {
        method: "POST",
        body: JSON.stringify({
          platformName: platform,
          projectTitle: draft.projectTitle.trim() || undefined,
          originalAmount: amount,
          originalCurrency: draft.currency,
          earningDate: draft.earningDate,
          evidence: draft.evidence.trim() || (screenshot ? "Payment screenshot attached" : "Payment proof described by the student"),
          screenshotUrl: screenshot?.dataUrl,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.message || "Couldn't save the earning.");
      toast("Earning sent for verification.");
      setDraft(emptyDraft());
      setOtherPlatform("");
      setScreenshot(null);
      onSubmitted();
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Couldn't save the earning.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="space-y-5 p-6">
      <div>
        <h2 className="text-lg font-bold text-brand-text">Log an earning</h2>
        <p className="mt-1 text-xs text-brand-text-muted">
          Money you were paid for freelance or client work. A faculty member checks it against your proof before it counts. Only you and verifying staff
          see amounts.
        </p>
      </div>

      <form className="grid gap-4 sm:grid-cols-2" noValidate onSubmit={submit}>
        <div>
          <label className={labelCls} htmlFor="earn-platform">
            Platform or client
          </label>
          <select className={field} id="earn-platform" onChange={(e) => set({ platformName: e.target.value })} value={isOther ? "__other" : draft.platformName}>
            {PLATFORMS.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
            <option value="__other">Other…</option>
          </select>
          {isOther && (
            <input
              aria-label="Platform or client name"
              className={field}
              maxLength={EARNING_TEXT_LIMITS.platformName}
              onChange={(e) => setOtherPlatform(e.target.value)}
              placeholder="e.g. Contra, a local business"
              value={otherPlatform}
            />
          )}
        </div>

        <div>
          <label className={labelCls} htmlFor="earn-title">
            Project <span className="font-semibold normal-case tracking-normal text-[#8C93A0]">(optional)</span>
          </label>
          <input
            className={field}
            id="earn-title"
            maxLength={EARNING_TEXT_LIMITS.projectTitle}
            onChange={(e) => set({ projectTitle: e.target.value })}
            placeholder="e.g. Landing page redesign"
            value={draft.projectTitle}
          />
        </div>

        <div className="grid grid-cols-[1fr_7.5rem] gap-2">
          <div>
            <label className={labelCls} htmlFor="earn-amount">
              Amount paid
            </label>
            <input
              className={field}
              id="earn-amount"
              inputMode="decimal"
              min="0"
              onChange={(e) => set({ amount: e.target.value })}
              placeholder="e.g. 250"
              step="0.01"
              type="number"
              value={draft.amount}
            />
          </div>
          <div>
            <label className={labelCls} htmlFor="earn-currency">
              Currency
            </label>
            <select className={field} id="earn-currency" onChange={(e) => set({ currency: e.target.value as EarningCurrency })} value={draft.currency}>
              {EARNING_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c} ({CURRENCY_SYMBOLS[c]})
                </option>
              ))}
            </select>
          </div>
          <p className="col-span-2 text-xs text-brand-text-muted">
            {preview !== null ? (
              <>
                ≈ <strong className="num text-brand-text">{formatCurrency(preview)}</strong>
                {draft.currency !== "INR" && (
                  <>
                    {" "}
                    at the institution&apos;s rate (1 {draft.currency} = ₹{rate})
                  </>
                )}
              </>
            ) : (
              "The rupee value uses the institution's exchange rate."
            )}
          </p>
        </div>

        <div>
          <label className={labelCls} htmlFor="earn-date">
            Paid on
          </label>
          <input className={field} id="earn-date" max={todayLocal()} onChange={(e) => set({ earningDate: e.target.value })} type="date" value={draft.earningDate} />
        </div>

        <div className="sm:col-span-2">
          <FileDrop hint="Payout notification, invoice or bank transfer · PNG, JPG or WEBP up to 10 MB" kind="image" label="Payment screenshot" onChange={setScreenshot} value={screenshot} />
        </div>

        <div className="sm:col-span-2">
          <label className={labelCls} htmlFor="earn-proof">
            Payment reference <span className="font-semibold normal-case tracking-normal text-[#8C93A0]">(optional)</span>
          </label>
          <input
            className={field}
            id="earn-proof"
            maxLength={EARNING_TEXT_LIMITS.evidence}
            onChange={(e) => set({ evidence: e.target.value })}
            placeholder="e.g. Upwork transaction #928194"
            value={draft.evidence}
          />
        </div>

        {problem && <p className="text-sm font-semibold text-rose-600 sm:col-span-2">{problem}</p>}

        <div className="sm:col-span-2">
          <Button disabled={busy} type="submit">
            {busy ? "Sending…" : "Send for verification"}
          </Button>
        </div>
      </form>
    </Card>
  );
}
