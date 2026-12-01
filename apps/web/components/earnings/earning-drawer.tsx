"use client";

import { useEffect, useState } from "react";
import { EARNING_TEXT_LIMITS, MAX_EXCHANGE_RATE, convertToInr, type EarningsEntry } from "@edurev/types";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { celebrate } from "@/lib/celebrate";
import { formatCurrency, formatDate } from "@/lib/format";
import { useAction } from "@/lib/use-action";

// Earnings details (docs/modules/earnings.md). Verifiers decide PENDING earnings (optionally correcting the rate, A2)
// and may reopen a decided one with a reason (C6). Students see the outcome and can send a corrected copy.

const QUICK_REMARKS = [
  "The screenshot is blurry. Please upload a clear one.",
  "The amount on the screenshot doesn't match the amount entered.",
  "The platform or client name doesn't match the proof.",
  "The payout reference or transaction ID is missing.",
  "This earning was already recorded.",
];

export const earningDateLabel = (value: string) => (/^\d{4}-\d{2}-\d{2}/.test(value) && !Number.isNaN(Date.parse(value)) ? formatDate(value) : value.slice(0, 20));

export function EarningDrawer({
  entry,
  isVerifier,
  onClose,
  onChanged,
  onResubmit,
}: {
  entry: EarningsEntry;
  isVerifier: boolean;
  onClose: () => void;
  onChanged: () => void;
  onResubmit?: (entry: EarningsEntry) => void;
}) {
  const { run, busy } = useAction();
  const [reason, setReason] = useState("");
  const [correcting, setCorrecting] = useState(false);
  const [rate, setRate] = useState(String(entry.exchangeRate));
  const [reopening, setReopening] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const pending = entry.verificationStatus === "PENDING";
  const rateNumber = Number(rate);
  const rateValid = Number.isFinite(rateNumber) && rateNumber > 0 && rateNumber <= MAX_EXCHANGE_RATE;
  const decide = async (status: "VERIFIED" | "REJECTED") => {
    const body: Record<string, unknown> = { status };
    if (status === "REJECTED") body.rejectionReason = reason.trim();
    if (status === "VERIFIED" && correcting && rateValid && rateNumber !== entry.exchangeRate) body.exchangeRate = rateNumber;
    const json = await run(status, `/earnings/${entry.id}/verify`, { method: "PATCH", body, success: status === "VERIFIED" ? "Earning verified." : "Earning rejected. The student sees your reason." });
    if (json) {
      if (status === "VERIFIED") celebrate();
      onChanged();
    }
  };
  const reopen = async () => {
    const json = await run("reopen", `/earnings/${entry.id}/reopen`, { body: { reason: reason.trim() } });
    if (json) onChanged();
  };

  return (
    <div className="fixed inset-0 z-50 !mt-0 flex justify-end bg-slate-950/50 backdrop-blur-sm" onMouseDown={onClose}>
      <aside
        aria-label="Earning details"
        aria-modal="true"
        className="drawer-in relative h-full w-full max-w-xl space-y-5 overflow-y-auto border-l border-brand-border bg-white p-6 shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
      >
        <header className="flex items-start justify-between gap-3 border-b border-brand-border pb-4">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wider text-brand-blue">{entry.studentName ?? "Your earning"}</p>
            <h3 className="mt-1 break-words text-xl font-bold text-brand-text">{entry.platformName}</h3>
            {entry.projectTitle && <p className="break-words text-sm text-brand-text-muted">{entry.projectTitle}</p>}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <StatusBadge status={entry.verificationStatus} />
            <button aria-label="Close" className="rounded-lg p-1.5 text-brand-text-muted hover:bg-[#F7F7F6] hover:text-brand-text" onClick={onClose} type="button">
              ✕
            </button>
          </div>
        </header>

        {isVerifier && entry.flags && entry.flags.length > 0 && (
          <div className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" role="note">
            <p className="font-bold">Check before deciding</p>
            {entry.flags.map((f) => (
              <p key={f.type}>
                {f.type === "SAME_SCREENSHOT" ? "Same screenshot: " : "Unusual amount: "}
                {f.detail}
              </p>
            ))}
            <p className="text-xs text-amber-800">These are hints from automatic checks, not a decision.</p>
          </div>
        )}

        <dl className="grid gap-3 rounded-xl border border-brand-border bg-[#F7F7F6] p-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-brand-text-muted">Amount paid</dt>
            <dd className="num font-bold text-brand-text">
              {entry.originalAmount.toLocaleString("en-IN")} {entry.originalCurrency}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-brand-text-muted">In rupees</dt>
            <dd className="num font-bold text-brand-blue-dark">
              {formatCurrency(entry.convertedAmount)}
              {entry.originalCurrency !== "INR" && <span className="ml-1 text-xs font-semibold text-brand-text-muted">at ₹{entry.exchangeRate}</span>}
            </dd>
            {entry.rateCorrectedFrom !== undefined && <dd className="text-xs text-brand-text-muted">Rate corrected by the verifier (was ₹{entry.rateCorrectedFrom})</dd>}
          </div>
          <div>
            <dt className="text-xs text-brand-text-muted">Paid on</dt>
            <dd className="font-semibold text-brand-text">{earningDateLabel(entry.earningDate)}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs text-brand-text-muted">Payment reference</dt>
            <dd className="break-words font-semibold text-brand-text">{entry.evidence}</dd>
          </div>
        </dl>

        <section>
          <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-brand-text-muted">Payment screenshot</h4>
          {entry.screenshotUrl ? (
            <a className="block rounded-xl border border-brand-border bg-[#F7F7F6] p-2" href={entry.screenshotUrl} rel="noopener noreferrer" target="_blank">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img alt="Payment screenshot" className="mx-auto max-h-72 w-auto rounded-lg object-contain" src={entry.screenshotUrl} />
              <span className="mt-1 block text-right text-xs font-semibold text-brand-blue">Open full size ↗</span>
            </a>
          ) : (
            <p className="rounded-xl border border-dashed border-brand-border p-5 text-center text-xs text-brand-text-muted">No screenshot was attached.</p>
          )}
        </section>

        {entry.verificationStatus === "VERIFIED" && (
          <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
            ✓ Verified by <strong>{entry.verifiedBy}</strong>
            {entry.verifiedAt ? ` on ${formatDate(entry.verifiedAt)}` : ""}. It counts toward the verified total.
          </p>
        )}
        {entry.verificationStatus === "REJECTED" && (
          <div className="space-y-2 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            <p>
              <strong>Not verified:</strong> <span className="break-words">{entry.rejectionReason || "The proof wasn't enough."}</span>
            </p>
            <p className="text-xs text-brand-text-muted">
              Decided by {entry.verifiedBy}
              {entry.verifiedAt ? ` on ${formatDate(entry.verifiedAt)}` : ""}.
            </p>
            {onResubmit && (
              <Button onClick={() => onResubmit(entry)} variant="secondary">
                Submit a corrected one
              </Button>
            )}
          </div>
        )}

        {entry.reopenHistory && entry.reopenHistory.length > 0 && (
          <section>
            <h4 className="mb-2 text-xs font-bold uppercase tracking-wider text-brand-text-muted">Reopened</h4>
            <ul className="space-y-1 text-xs text-brand-text-muted">
              {entry.reopenHistory.map((h) => (
                <li key={h.at}>
                  {formatDate(h.at)} · {h.by} reopened a {h.from.toLowerCase()} decision: <span className="text-brand-text">{h.reason}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {isVerifier && pending && (
          <section className="space-y-3 border-t border-brand-border pt-4">
            <label className="flex cursor-pointer items-center gap-2 text-xs text-brand-text-muted">
              <input checked={correcting} className="h-4 w-4 accent-[#F2A65A]" onChange={(e) => setCorrecting(e.target.checked)} type="checkbox" />
              The exchange rate on the proof is different
            </label>
            {correcting && (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <label className="text-xs text-brand-text-muted" htmlFor="rate-fix">
                  ₹ per 1 {entry.originalCurrency}
                </label>
                <input className="w-28 rounded-lg border border-brand-border px-3 py-1.5 text-sm" id="rate-fix" inputMode="decimal" onChange={(e) => setRate(e.target.value)} value={rate} />
                {rateValid && <span className="text-xs text-brand-text-muted">= {formatCurrency(convertToInr(entry.originalAmount, rateNumber))}</span>}
              </div>
            )}
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-brand-text-muted" htmlFor="reject-reason">
                Reason (needed to reject; the student sees it)
              </label>
              <textarea
                className="mt-1.5 w-full rounded-xl border border-brand-border p-3 text-sm outline-none focus:border-brand-blue focus:ring-2 focus:ring-brand-blue-border"
                id="reject-reason"
                maxLength={EARNING_TEXT_LIMITS.reason}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
                value={reason}
              />
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {QUICK_REMARKS.map((q) => (
                  <button className="rounded-full bg-[#F7F7F6] px-2.5 py-1 text-[11px] font-medium text-brand-text-muted ring-1 ring-brand-border hover:text-brand-text" key={q} onClick={() => setReason(q)} type="button">
                    {q}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button disabled={busy !== null || reason.trim().length < 3} onClick={() => decide("REJECTED")} variant="destructive">
                Reject
              </Button>
              <Button disabled={busy !== null || (correcting && !rateValid)} onClick={() => decide("VERIFIED")}>
                Verify
              </Button>
            </div>
          </section>
        )}

        {isVerifier && !pending && (
          <section className="space-y-2 border-t border-brand-border pt-4">
            {reopening ? (
              <>
                <label className="block text-xs font-bold uppercase tracking-wider text-brand-text-muted" htmlFor="reopen-reason">
                  Why reopen this decision?
                </label>
                <textarea
                  className="w-full rounded-xl border border-brand-border p-3 text-sm outline-none focus:border-brand-blue focus:ring-2 focus:ring-brand-blue-border"
                  id="reopen-reason"
                  maxLength={EARNING_TEXT_LIMITS.reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Verified by mistake: the client refunded the payment"
                  rows={2}
                  value={reason}
                />
                <div className="flex justify-end gap-2">
                  <Button onClick={() => setReopening(false)} variant="ghost">
                    Cancel
                  </Button>
                  <Button disabled={busy !== null || reason.trim().length < 5} onClick={reopen} variant="secondary">
                    Reopen for a new decision
                  </Button>
                </div>
              </>
            ) : (
              <div className="flex justify-end">
                <Button onClick={() => { setReason(""); setReopening(true); }} variant="ghost">
                  Reopen this decision…
                </Button>
              </div>
            )}
          </section>
        )}
      </aside>
    </div>
  );
}
