"use client";

import { useState } from "react";
import Link from "next/link";
import { can, type Opportunity, type Tier } from "@edurev/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { TierBadge } from "@/components/ui/tier-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatCurrency, formatDate } from "@/lib/format";
import { BidDesk } from "@/components/opportunities/bid-desk";
import { EligibilityCard } from "@/components/opportunities/eligibility-card";
import { OpportunityForm } from "@/components/opportunities/opportunity-form";
import { ProjectPanel } from "@/components/opportunities/project-panel";
import { useAuth } from "@/lib/auth-context";
import { useAction } from "@/lib/use-action";
import { useQuickAction } from "@/lib/quick-actions";
import { useResource } from "@/lib/use-resource";
import { IconBriefcase, IconPlus, IconArrowRight, IconBuilding } from "@/components/ui/icons";

// Opportunities (docs/modules/bids-and-allocation.md). A5: only real records from the API, with loading, error + Retry
// and empty states (never demo data mixed in). B7: the facts a student needs before bidding are on the card and page.

type OpportunityFilter = "ALL" | "OPEN" | "UNDER_REVIEW" | "ALLOCATED" | "CLOSED" | "MY_TIER";

const tierRank = (tier: Tier) => Number(tier.split("_")[1]);
const takesBids = (o: Opportunity) => o.status === "OPEN" || o.status === "UNDER_REVIEW";
const safeDate = (value?: string) => (value && !Number.isNaN(Date.parse(value)) ? formatDate(value) : "date not set");

/** "Bids close in 3 days" / "Bids close today" / null, from bidsCloseAt or else the client's deadline. */
function closingLabel(o: Opportunity): { text: string; urgent: boolean } | null {
  if (!takesBids(o)) return null;
  const until = o.bidsCloseAt ?? o.deadline;
  const end = Date.parse(until.length === 10 ? `${until}T23:59:59` : until);
  if (Number.isNaN(end)) return null;
  const days = Math.ceil((end - Date.now()) / 86400000);
  if (days < 0) return { text: "No longer takes bids", urgent: true };
  const what = o.bidsCloseAt ? "Bids close" : "Client deadline";
  return { text: days === 0 ? `${what} today` : `${what} in ${days} day${days === 1 ? "" : "s"}`, urgent: days <= 3 };
}

export function OpportunitiesScreen() {
  const { user } = useAuth();
  const isStudent = user?.role === "STUDENT";
  const canCreate = can(user?.role, "OPPORTUNITY_CREATE");
  const list = useResource<Opportunity[]>("/opportunities");
  const me = useResource<{ tier: Tier }[]>(isStudent ? "/students" : null);
  const myTier = me.data?.[0]?.tier ?? null;
  const [creating, setCreating] = useState(false);
  const [filter, setFilter] = useState<OpportunityFilter>("ALL");

  useQuickAction("new-opportunity", () => {
    if (canCreate) setCreating(true);
  });

  const all = list.data ?? [];
  const matches = (o: Opportunity, f: OpportunityFilter) =>
    f === "ALL" ? true : f === "MY_TIER" ? Boolean(myTier) && takesBids(o) && tierRank(myTier!) >= tierRank(o.requiredTier) : o.status === f;
  const filters: { id: OpportunityFilter; label: string }[] = [
    { id: "ALL", label: "All" },
    { id: "OPEN", label: "Open" },
    { id: "UNDER_REVIEW", label: "Under review" },
    { id: "ALLOCATED", label: "Allocated" },
    { id: "CLOSED", label: "Closed" },
    ...(isStudent && myTier ? [{ id: "MY_TIER" as const, label: "Matches my tier" }] : []),
  ];
  const visible = all.filter((o) => matches(o, filter));

  return (
    <div className="space-y-7">
      <PageHeader
        action={
          canCreate ? (
            <Button onClick={() => setCreating(true)}>
              <IconPlus size={16} />
              <span>Add an opportunity</span>
            </Button>
          ) : undefined
        }
        description={isStudent ? "Client work curated by the institution. Bid on work that fits your tier and skills." : "Client work curated by the institution, from publishing to allocation."}
        eyebrow="Opportunities"
        title={isStudent ? "Find work" : "Opportunities"}
      />

      <div className="flex flex-wrap gap-2">
        {filters.map((f) => (
          <button
            aria-pressed={filter === f.id}
            className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${filter === f.id ? "bg-brand-text text-white" : "bg-white text-brand-text-muted ring-1 ring-brand-border hover:text-brand-text"}`}
            key={f.id}
            onClick={() => setFilter(f.id)}
            type="button"
          >
            {f.label}
            {!list.loading && <span className="ml-1.5 opacity-60">{all.filter((o) => matches(o, f.id)).length}</span>}
          </button>
        ))}
      </div>

      {list.loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Card className="space-y-3 p-5" key={i}>
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/3" />
              <Skeleton className="h-10 w-full" />
            </Card>
          ))}
        </div>
      ) : list.error ? (
        <Card className="flex flex-col items-center gap-3 p-8 text-center">
          <p className="font-bold text-brand-text">Couldn&apos;t load opportunities</p>
          <p className="text-sm text-brand-text-muted">{list.error}</p>
          <Button onClick={list.retry} variant="secondary">
            Try again
          </Button>
        </Card>
      ) : visible.length === 0 ? (
        <EmptyState
          description={filter === "ALL" ? (canCreate ? "Publish the first one with “Add an opportunity”." : "New client work will appear here when staff publish it.") : "Nothing matches this filter right now."}
          icon={<IconBriefcase size={22} />}
          title={filter === "ALL" ? "No opportunities yet" : "No matches"}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visible.map((o) => {
            const closing = closingLabel(o);
            return (
              <Link
                className="group flex min-w-0 flex-col rounded-xl border border-brand-border bg-white p-5 shadow-card transition hover:-translate-y-0.5 hover:border-[#FBD7B3] hover:shadow-cardHover"
                href={`/opportunities/${o.id}`}
                key={o.id}
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#FEF6EE] text-brand-orange-dark ring-1 ring-[#FBD7B3]">
                    <IconBriefcase size={18} />
                  </span>
                  <StatusBadge status={o.status} />
                </div>
                <h3 className="mt-4 line-clamp-2 break-words font-bold leading-snug text-brand-text group-hover:text-brand-blue">{o.project}</h3>
                <p className="mt-1 flex min-w-0 items-center gap-1 text-xs text-brand-text-muted">
                  <IconBuilding size={12} />
                  <span className="truncate">
                    {o.company} · {o.category}
                  </span>
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-1.5 text-xs">
                  <TierBadge showName={false} suffix="+" tier={o.requiredTier} />
                  {o.skills.slice(0, 3).map((s) => (
                    <span className="rounded-full bg-[#F7F7F6] px-2 py-0.5 text-[11px] font-semibold text-brand-text-muted ring-1 ring-brand-border" key={s}>
                      {s}
                    </span>
                  ))}
                  {o.skills.length > 3 && <span className="text-[11px] text-brand-text-muted">+{o.skills.length - 3}</span>}
                </div>
                <div className="mt-5 flex items-end justify-between border-t border-brand-border pt-4 [margin-top:auto]">
                  <div className="min-w-0">
                    <p className="num text-lg font-extrabold text-brand-text">{formatCurrency(o.budget)}</p>
                    <p className={`text-[11px] ${closing?.urgent ? "font-bold text-rose-700" : "text-brand-text-muted"}`}>{closing?.text ?? `Due ${safeDate(o.deadline)}`}</p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-brand-blue group-hover:text-brand-orange-dark">
                    {isStudent && takesBids(o) ? "View and bid" : "View"}
                    <IconArrowRight size={14} />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {creating && (
        <OpportunityForm
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            list.retry();
          }}
        />
      )}
    </div>
  );
}

export function OpportunityDetailScreen({ id }: { id: string }) {
  const { user } = useAuth();
  const resource = useResource<Opportunity>(`/opportunities/${id}`);
  const [local, setLocal] = useState<Opportunity | null>(null);
  const [editing, setEditing] = useState(false);
  const [closing, setClosing] = useState(false);
  const [reason, setReason] = useState("");
  const { run, busy } = useAction();
  const opp = local ?? resource.data;
  const isStudent = user?.role === "STUDENT";
  const canManage = can(user?.role, "OPPORTUNITY_CREATE");

  const back = (
    <Link className="inline-flex items-center gap-1.5 text-xs font-bold text-brand-text-muted transition hover:text-brand-blue" href="/opportunities">
      ← All opportunities
    </Link>
  );

  if (resource.loading && !opp) {
    return (
      <div className="space-y-5">
        {back}
        <Card className="space-y-3 p-6">
          <Skeleton className="h-6 w-1/2" />
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-24 w-full" />
        </Card>
      </div>
    );
  }
  if (!opp) {
    return (
      <div className="space-y-5">
        {back}
        <EmptyState
          action={
            resource.error && !/not found/i.test(resource.error) ? (
              <Button onClick={resource.retry} variant="secondary">
                Try again
              </Button>
            ) : undefined
          }
          description={resource.error && !/not found/i.test(resource.error) ? resource.error : "It may have been removed, or the link is wrong."}
          icon={<IconBriefcase size={22} />}
          title="Opportunity not found"
        />
      </div>
    );
  }

  const open = takesBids(opp);
  const closesLabel = closingLabel(opp);
  const close = async () => {
    const json = await run<{ data: Opportunity }>("close", `/opportunities/${opp.id}/close`, { body: { reason: reason.trim() } });
    if (json?.data) {
      setLocal(json.data);
      setClosing(false);
    }
  };

  return (
    <div className="space-y-7">
      {back}
      <PageHeader
        action={
          canManage && open ? (
            <div className="flex gap-2">
              <Button onClick={() => setEditing(true)} variant="secondary">
                Edit
              </Button>
              <Button onClick={() => { setReason(""); setClosing(true); }} variant="destructive">
                Close…
              </Button>
            </div>
          ) : isStudent && open ? (
            <Button onClick={() => document.getElementById("bid-desk-section")?.scrollIntoView({ behavior: "smooth" })}>
              <IconBriefcase size={16} />
              <span>Bid on this work</span>
            </Button>
          ) : undefined
        }
        description={opp.description}
        eyebrow={opp.company}
        title={opp.project}
      />

      {opp.status === "CLOSED" && opp.closedReason && (
        <Card className="border-[#E6E6E6] p-4 text-sm text-brand-text">
          <strong>Closed before allocation</strong>
          {opp.closedBy ? ` by ${opp.closedBy}` : ""}
          {opp.closedAt ? ` on ${formatDate(opp.closedAt)}` : ""}: {opp.closedReason}
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="p-6 lg:col-span-2">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={opp.status} />
            <Badge tone="blue">{opp.category}</Badge>
          </div>
          <h2 className="mt-6 text-base font-bold text-brand-text">Deliverables</h2>
          <p className="text-xs text-brand-text-muted">Each one becomes a milestone once the work is allocated.</p>
          <ul className="mt-3 space-y-2.5">
            {opp.deliverables.map((d) => (
              <li className="flex items-center gap-2.5 text-sm text-brand-text" key={d}>
                <span className="font-bold text-brand-blue">✓</span>
                <span className="break-words">{d}</span>
              </li>
            ))}
          </ul>
          <h2 className="mt-6 text-base font-bold text-brand-text">Skills needed</h2>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {opp.skills.map((s) => (
              <span className="rounded-full bg-[#EFF6FC] px-2.5 py-0.5 text-xs font-semibold text-brand-blue-dark ring-1 ring-[#C2DCF2]" key={s}>
                {s}
              </span>
            ))}
          </div>
          <p className="mt-6 border-t border-brand-border pt-4 text-xs leading-5 text-brand-text-muted">
            {isStudent
              ? "Bid with your price, timing and a short note (a PDF proposal helps). Staff compare bids and allocate the work to one student; everyone else hears back."
              : "Bid desk analysts and cell coordinators review the bids below and allocate the work to one student. Academic safeguards are checked again at allocation."}
          </p>
        </Card>

        <Card className="h-fit p-6">
          <h2 className="border-b border-brand-border pb-3 text-base font-bold text-brand-text">At a glance</h2>
          <dl className="mt-4 space-y-3.5 text-xs">
            {[
              ["Budget", <span className="num text-sm font-bold" key="b">{formatCurrency(opp.budget)}</span>],
              ["Minimum tier", <TierBadge key="t" showName suffix="+" tier={opp.requiredTier} />],
              ["Client deadline", safeDate(opp.deadline)],
              ...(opp.bidsCloseAt ? [["Bids close", safeDate(opp.bidsCloseAt)] as const] : []),
              ["Estimated work", `${opp.estimatedHours} hours`],
              ...(!isStudent ? [["Bids so far", String(opp.numberOfBids)] as const] : []),
              ["Last updated", safeDate(opp.updatedAt)],
            ].map(([k, v]) => (
              <div className="flex items-center justify-between gap-3" key={String(k)}>
                <dt className="text-brand-text-muted">{k}</dt>
                <dd className="text-right font-semibold text-brand-text">{v}</dd>
              </div>
            ))}
          </dl>
          {closesLabel && <p className={`mt-4 rounded-lg px-3 py-2 text-xs font-bold ${closesLabel.urgent ? "bg-rose-50 text-rose-700" : "bg-[#FEF6EE] text-brand-orange-dark"}`}>{closesLabel.text}</p>}
        </Card>
      </div>

      {/* Phase 4: allocated (or cancelled) work shows its delivery panel; students see their eligibility before bidding */}
      {(opp.status === "ALLOCATED" || (opp.status === "CLOSED" && !opp.closedReason)) && <ProjectPanel opportunity={opp} />}
      {isStudent && open && <EligibilityCard opportunity={opp} />}
      <BidDesk opportunity={opp} />

      {editing && (
        <OpportunityForm
          existing={opp}
          onClose={() => setEditing(false)}
          onSaved={(saved) => {
            setLocal(saved);
            setEditing(false);
          }}
        />
      )}
      {closing && (
        <div className="fixed inset-0 z-50 !mt-0 flex items-center justify-center bg-[#30343B]/60 p-4 backdrop-blur-sm" onMouseDown={() => setClosing(false)}>
          <div aria-label="Close opportunity" aria-modal="true" className="w-full max-w-md space-y-3 rounded-2xl bg-white p-6 shadow-2xl" onMouseDown={(e) => e.stopPropagation()} role="dialog">
            <h2 className="text-lg font-bold text-brand-text">Close this opportunity?</h2>
            <p className="text-sm text-brand-text-muted">
              It stops taking bids. {opp.numberOfBids > 0 ? `The ${opp.numberOfBids} student${opp.numberOfBids === 1 ? "" : "s"} who bid get a message with your reason.` : "Nobody has bid yet."}
            </p>
            <textarea
              aria-label="Reason"
              className="w-full rounded-xl border border-brand-border p-3 text-sm outline-none focus:border-brand-blue focus:ring-2 focus:ring-brand-blue-border"
              maxLength={300}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. The client withdrew the project"
              rows={3}
              value={reason}
            />
            <div className="flex justify-end gap-2">
              <Button onClick={() => setClosing(false)} variant="ghost">
                Keep it open
              </Button>
              <Button disabled={busy === "close" || reason.trim().length < 5} onClick={close} variant="destructive">
                Close opportunity
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
