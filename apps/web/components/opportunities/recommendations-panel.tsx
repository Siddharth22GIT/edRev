"use client";

import { RECOMMENDATION_WEIGHTS, type Recommendation } from "@edurev/types";
import { Badge } from "@/components/ui/badge";
import { useResource } from "@/lib/use-resource";

// E2 (docs/modules/bids-and-allocation.md §Recommendations): the bidders ranked with their reasons. A suggestion only:
// staff still pick the student in the bid list below, and every safeguard is checked again at allocation.

export function RecommendationsPanel({ opportunityId, bidCount }: { opportunityId: string; bidCount: number }) {
  const ranked = useResource<Recommendation[]>(bidCount > 0 ? `/opportunities/${opportunityId}/recommendations?n=${bidCount}` : null);
  if (bidCount === 0 || ranked.loading || ranked.error || !ranked.data || ranked.data.length === 0) return null;
  const w = RECOMMENDATION_WEIGHTS;

  return (
    <section aria-label="Suggested order" className="mt-6 rounded-xl border border-[#C2DCF2] bg-[#EFF6FC]/60 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-bold text-brand-text">Suggested order</h3>
        <p className="text-[11px] text-brand-text-muted">
          Skills {w.skills} · on-time record {w.record} · current load {w.load} · price {w.price} points. A suggestion only: you decide.
        </p>
      </div>
      <ol className="mt-3 space-y-2">
        {ranked.data.map((r, i) => (
          <li className={`rounded-lg border bg-white p-3 ${r.recommended ? "border-[#FBD7B3]" : "border-brand-border"}`} key={r.studentId}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="num w-5 text-xs font-bold text-brand-text-muted">{i + 1}.</span>
              <span className="font-semibold text-brand-text">{r.studentName}</span>
              {r.recommended && <Badge tone="orange">Best fit</Badge>}
              {!r.eligible && <Badge tone="red">Can&apos;t be allocated now</Badge>}
              <span className="ml-auto flex items-center gap-2">
                <span aria-hidden className="h-1.5 w-24 overflow-hidden rounded-full bg-[#E6E6E6]">
                  <span className={`block h-full rounded-full ${r.eligible ? "bg-brand-blue" : "bg-rose-300"}`} style={{ width: `${r.score}%` }} />
                </span>
                <span className="num w-10 text-right text-sm font-bold text-brand-text">{r.score}</span>
              </span>
            </div>
            <p className="mt-1 pl-7 text-xs text-brand-text-muted">{r.reasons.join(" · ")}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
