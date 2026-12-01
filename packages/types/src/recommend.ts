// E2 (docs/modules/bids-and-allocation.md §Recommendations): ranks the bidders on one opportunity and explains why.
// It only *suggests*; staff still choose (the same "suggest, never decide" rule as tier suggestions). Blocked
// students (a hard or soft safeguard) are listed last with the reason, never recommended.

export interface RecommendationInput {
  studentId: string;
  studentName: string;
  /** From skillMatch(): 0–100. */
  skillPercent: number;
  skillLabel: string;
  /** Confirmed deliveries and how many were on time. */
  delivered: number;
  onTime: number;
  /** Projects in progress right now. */
  activeProjects: number;
  proposedAmount: number;
  budget: number;
  /** Safeguard blocks (allocation would be refused) and warnings. */
  blocks: string[];
  warnings: string[];
}

export interface Recommendation {
  studentId: string;
  studentName: string;
  /** 0–100; 0 when blocked. */
  score: number;
  eligible: boolean;
  /** The top eligible bidder. */
  recommended: boolean;
  /** Plain reasons, best first, e.g. "3 of 3 skills", "100% on time (4 deliveries)". */
  reasons: string[];
  /** Points per factor, so the score can be explained. */
  breakdown: { skills: number; record: number; load: number; price: number; warnings: number };
}

/** Weights (they add up to 100). */
export const RECOMMENDATION_WEIGHTS = { skills: 45, record: 25, load: 15, price: 15 } as const;

export function scoreBidder(input: RecommendationInput): Omit<Recommendation, "recommended"> {
  const w = RECOMMENDATION_WEIGHTS;
  const reasons: string[] = [];
  const skills = Math.round((Math.max(0, Math.min(100, input.skillPercent)) / 100) * w.skills);
  reasons.push(input.skillLabel);

  // A student with no deliveries yet gets a neutral 60% of the record points (new students aren't punished)
  const rate = input.delivered > 0 ? input.onTime / input.delivered : null;
  const record = Math.round((rate === null ? 0.6 : rate) * w.record);
  reasons.push(rate === null ? "No deliveries yet" : `${Math.round(rate * 100)}% on time (${input.delivered} ${input.delivered === 1 ? "delivery" : "deliveries"})`);

  const load = input.activeProjects === 0 ? w.load : input.activeProjects === 1 ? Math.round(w.load / 2) : 0;
  reasons.push(input.activeProjects === 0 ? "No other project right now" : `${input.activeProjects} project${input.activeProjects === 1 ? "" : "s"} in progress`);

  const ratio = input.budget > 0 ? input.proposedAmount / input.budget : 1;
  const price = ratio <= 1 ? w.price : ratio <= 1.1 ? Math.round(w.price / 3) : 0;
  reasons.push(ratio <= 1 ? "Within the client's budget" : `${Math.round((ratio - 1) * 100)}% above the budget`);

  const warnings = -Math.min(10, input.warnings.length * 5);
  if (input.warnings.length) reasons.push(`${input.warnings.length} safeguard warning${input.warnings.length === 1 ? "" : "s"}`);

  const eligible = input.blocks.length === 0;
  const score = eligible ? Math.max(0, Math.min(100, skills + record + load + price + warnings)) : 0;
  return {
    studentId: input.studentId,
    studentName: input.studentName,
    score,
    eligible,
    reasons: eligible ? reasons : [`Blocked: ${input.blocks.join(" ")}`, ...reasons],
    breakdown: { skills, record, load, price, warnings },
  };
}

/** Eligible bidders by score (ties: fewer active projects, then name), blocked ones last; the first eligible one is marked. */
export function rankBidders(inputs: RecommendationInput[]): Recommendation[] {
  const scored = inputs.map(scoreBidder);
  const byLoad = new Map(inputs.map((i) => [i.studentId, i.activeProjects]));
  scored.sort(
    (a, b) =>
      Number(b.eligible) - Number(a.eligible) ||
      b.score - a.score ||
      (byLoad.get(a.studentId) ?? 0) - (byLoad.get(b.studentId) ?? 0) ||
      a.studentName.localeCompare(b.studentName)
  );
  return scored.map((s, i) => ({ ...s, recommended: i === 0 && s.eligible }));
}
