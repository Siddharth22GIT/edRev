"use client";

import { useEffect, useState } from "react";
import { can, type EarningsEntry } from "@edurev/types";
import { EarningDrawer, earningDateLabel } from "@/components/earnings/earning-drawer";
import { EarningForm, emptyDraft, type EarningDraft } from "@/components/earnings/earning-form";
import { Card } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { EmptyState } from "@/components/ui/empty-state";
import { IconEarnings } from "@/components/ui/icons";
import { PageHeader } from "@/components/ui/page-header";
import { SkeletonRows } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth-context";
import { formatCurrency, timeAgo } from "@/lib/format";
import { useQuickAction } from "@/lib/quick-actions";
import { useResource } from "@/lib/use-resource";
import { useWorkQueue } from "@/lib/work-queue";

// Earnings (docs/modules/earnings.md). Students log earnings and follow their status; verifiers work through the
// "To verify" queue; every staff role with EARNINGS_VIEW_ALL sees the history. Amounts stay private (no leaderboard).

type EarningsTab = "submit" | "records" | "verify" | "history";

export function EarningsScreen() {
  const { user } = useAuth();
  const role = user?.role || "STUDENT";
  const isStudent = role === "STUDENT";
  const isVerifier = can(role, "EARNINGS_VERIFY");
  const canViewLedger = isStudent || can(role, "EARNINGS_VIEW_ALL");
  const list = useResource<EarningsEntry[]>(canViewLedger ? "/earnings" : null);
  const workQueue = useWorkQueue();
  const [open, setOpen] = useState<EarningsEntry | null>(null);
  const [draft, setDraft] = useState<{ key: number; value: EarningDraft }>({ key: 0, value: emptyDraft() });

  const tabs: { id: EarningsTab; label: string }[] = isStudent
    ? [
        { id: "submit", label: "Log an earning" },
        { id: "records", label: "My records" },
      ]
    : isVerifier
      ? [
          { id: "verify", label: "To verify" },
          { id: "history", label: "History" },
        ]
      : [{ id: "history", label: "History" }];
  const [tab, setTab] = useState<EarningsTab>(tabs[0].id);
  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("tab");
    if (tabs.some((t) => t.id === requested)) setTab(requested as EarningsTab);
    // the tabs only depend on the role
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [role]);
  useQuickAction("new-earning", () => {
    if (isStudent) setTab("submit");
  });

  const entries = list.data ?? [];
  const pending = entries.filter((e) => e.verificationStatus === "PENDING");
  const total = (status: EarningsEntry["verificationStatus"]) => entries.filter((e) => e.verificationStatus === status).reduce((sum, e) => sum + (e.convertedAmount || 0), 0);
  const refresh = () => {
    setOpen(null);
    list.retry();
    workQueue.refresh();
  };
  const resubmit = (e: EarningsEntry) => {
    setOpen(null);
    setDraft((d) => ({
      key: d.key + 1,
      value: { platformName: e.platformName, projectTitle: e.projectTitle ?? "", amount: String(e.originalAmount), currency: e.originalCurrency as EarningDraft["currency"], earningDate: e.earningDate, evidence: "" },
    }));
    setTab("submit");
  };

  return (
    <div className="space-y-7">
      <PageHeader
        description={isStudent ? "Record money you earned from freelance or client work. Staff verify it against your proof." : "Check students' freelance earnings against their proof. Amounts stay private: only totals appear in analytics."}
        eyebrow="Earnings"
        title={isStudent ? "My earnings" : "Earnings verification"}
      />

      {!canViewLedger ? (
        <EmptyState
          description="Students record earnings and faculty, coordinators and deans verify them. Nothing here needs your role."
          icon={<IconEarnings size={22} />}
          title="Earnings aren't part of your role"
        />
      ) : (
        <>
          <Card className="grid grid-cols-3 divide-x divide-brand-border">
            {[
              { label: "Verified", value: total("VERIFIED"), cls: "text-emerald-700" },
              { label: "Waiting", value: total("PENDING"), cls: "text-brand-orange-dark" },
              { label: "Not verified", value: total("REJECTED"), cls: "text-rose-700" },
            ].map((s) => (
              <div className="min-w-0 p-4" key={s.label}>
                <p className="text-xs font-semibold text-brand-text-muted">{s.label}</p>
                <p className={`num mt-0.5 truncate text-lg font-extrabold sm:text-xl ${s.cls}`}>{list.loading ? "…" : formatCurrency(Number(s.value.toFixed(2)))}</p>
              </div>
            ))}
          </Card>

          {tabs.length > 1 && (
            <div className="inline-flex rounded-xl border border-brand-border bg-white p-1 shadow-card" role="tablist">
              {tabs.map((t) => {
                const count = t.id === "verify" ? pending.length : t.id === "records" ? entries.length : 0;
                return (
                  <button
                    aria-selected={tab === t.id}
                    className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-bold transition ${tab === t.id ? "bg-[#FEF6EE] text-brand-text ring-1 ring-[#FBD7B3]" : "text-brand-text-muted hover:text-brand-text"}`}
                    key={t.id}
                    onClick={() => setTab(t.id)}
                    role="tab"
                    type="button"
                  >
                    {t.label}
                    {count > 0 && <span className={`rounded-full px-1.5 text-[11px] ${t.id === "verify" ? "bg-brand-orange text-brand-text" : "bg-[#F7F7F6] text-brand-text-muted"}`}>{count}</span>}
                  </button>
                );
              })}
            </div>
          )}

          {isStudent && tab === "submit" && (
            <EarningForm
              initial={draft.value}
              key={draft.key}
              onSubmitted={() => {
                list.retry();
                setTab("records");
              }}
            />
          )}

          {isVerifier && tab === "verify" && (
            <Card className="overflow-hidden">
              <div className="border-b border-brand-border px-5 py-4">
                <h2 className="font-bold text-brand-text">Waiting for a decision</h2>
                <p className="text-xs text-brand-text-muted">Oldest first. Open one to see the proof, verify it or give a reason for rejecting it.</p>
              </div>
              {list.loading ? (
                <SkeletonRows rows={3} />
              ) : list.error ? (
                <ErrorRow message={list.error} onRetry={list.retry} />
              ) : pending.length === 0 ? (
                <p className="p-6 text-center text-sm text-brand-text-muted">All clear: nothing is waiting. Past decisions are under History.</p>
              ) : (
                <ul className="divide-y divide-brand-border">
                  {[...pending].reverse().map((e) => (
                    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between" key={e.id}>
                      <div className="min-w-0">
                        <p className="flex min-w-0 items-center gap-2 font-semibold text-brand-text">
                          <span className="truncate">
                            {e.studentName ?? e.studentId} <span className="font-normal text-brand-text-muted">· {e.platformName}</span>
                          </span>
                          {/* E4: things to look at before deciding */}
                          {e.flags?.map((f) => (
                            <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800 ring-1 ring-amber-200" key={f.type} title={f.detail}>
                              {f.type === "SAME_SCREENSHOT" ? "Same screenshot as another" : "Unusual amount"}
                            </span>
                          ))}
                        </p>
                        <p className="truncate text-xs text-brand-text-muted">
                          {e.projectTitle ? `${e.projectTitle} · ` : ""}
                          <span className="num">
                            {e.originalAmount.toLocaleString("en-IN")} {e.originalCurrency}
                          </span>{" "}
                          → <strong className="num text-brand-text">{formatCurrency(e.convertedAmount)}</strong> · paid {earningDateLabel(e.earningDate)} · sent {timeAgo(e.createdAt)}
                          {e.screenshotUrl ? " · screenshot attached" : " · no screenshot"}
                        </p>
                      </div>
                      <Button className="shrink-0" onClick={() => setOpen(e)}>
                        Review
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}

          {(tab === "records" || tab === "history") && (
            <Card className="p-0">
              <div className="flex items-center justify-between border-b border-brand-border px-5 py-4">
                <h2 className="font-bold text-brand-text">{isStudent ? "My records" : "All decisions and submissions"}</h2>
                <span className="text-xs text-brand-text-muted">{entries.length} records</span>
              </div>
              {list.loading ? (
                <SkeletonRows rows={3} />
              ) : list.error ? (
                <ErrorRow message={list.error} onRetry={list.retry} />
              ) : entries.length === 0 ? (
                <p className="p-6 text-center text-sm text-brand-text-muted">{isStudent ? "Nothing logged yet. Use “Log an earning” when you get paid." : "No earnings recorded yet."}</p>
              ) : (
                <DataTable columns={[...(isStudent ? [] : ["Student"]), "Platform", "Amount", "In rupees", "Paid on", "Status", ""]}>
                  {entries.map((e) => (
                    <tr className="hover:bg-[#F7F7F6]" key={e.id}>
                      {!isStudent && <td className="max-w-[10rem] truncate px-5 py-3 font-semibold text-brand-text">{e.studentName ?? e.studentId}</td>}
                      <td className="max-w-[14rem] px-5 py-3">
                        <p className="truncate font-semibold text-brand-text" title={e.platformName}>
                          {e.platformName}
                        </p>
                        {e.projectTitle && (
                          <p className="truncate text-xs text-brand-text-muted" title={e.projectTitle}>
                            {e.projectTitle}
                          </p>
                        )}
                        {e.verificationStatus === "REJECTED" && e.rejectionReason && (
                          <p className="truncate text-xs text-rose-700" title={e.rejectionReason}>
                            {e.rejectionReason}
                          </p>
                        )}
                      </td>
                      <td className="num whitespace-nowrap px-5 py-3 text-brand-text">
                        {e.originalAmount.toLocaleString("en-IN")} {e.originalCurrency}
                      </td>
                      <td className="num whitespace-nowrap px-5 py-3 font-bold text-brand-text">{formatCurrency(e.convertedAmount)}</td>
                      <td className="whitespace-nowrap px-5 py-3 text-xs text-brand-text-muted">{earningDateLabel(e.earningDate)}</td>
                      <td className="whitespace-nowrap px-5 py-3">
                        <StatusBadge status={e.verificationStatus} />
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-right">
                        <button className="text-xs font-bold text-brand-blue hover:underline" onClick={() => setOpen(e)} type="button">
                          Details
                        </button>
                      </td>
                    </tr>
                  ))}
                </DataTable>
              )}
            </Card>
          )}
        </>
      )}

      {open && <EarningDrawer entry={open} isVerifier={isVerifier} onChanged={refresh} onClose={() => setOpen(null)} onResubmit={isStudent ? resubmit : undefined} />}
    </div>
  );
}

function ErrorRow({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 p-5 text-sm text-rose-700">
      <span>{message}</span>
      <Button onClick={onRetry} variant="secondary">
        Retry
      </Button>
    </div>
  );
}
