import type { Tier } from "./index";
import { tierRankOf } from "./tiers";

/**
 * Achievement badges (docs/modules/achievements-and-portfolio.md). Computed on read from facts the platform
 * already holds, never stored, so they can't drift and can't be given out by hand. Private to the student and
 * the staff who supervise them: there is no ranking and no leaderboard. Money is never an input.
 */
export interface BadgeInput {
  tier: Tier;
  skillCount: number;
  hasBio: boolean;
  hasPhoto: boolean;
  portfolioLinkCount: number;
  /** Training modules a mentor has confirmed (only confirmed ones count). */
  trainingConfirmed: number;
  deliveriesConfirmed: number;
  deliveriesOnTime: number;
  verifiedEarnings: number;
}

export type BadgeGroup = "Profile" | "Learning" | "Delivery" | "Progress";

export interface Badge {
  id: string;
  name: string;
  description: string;
  group: BadgeGroup;
  earned: boolean;
  /** For badges still being worked on: how far along (current is capped at target). */
  progress?: { current: number; target: number };
}

interface BadgeRule {
  id: string;
  name: string;
  description: string;
  group: BadgeGroup;
  /** Returns `[current, target]`; earned when current >= target. */
  measure: (i: BadgeInput) => [number, number];
}

const onTimeRate = (i: BadgeInput) => (i.deliveriesConfirmed ? Math.round((i.deliveriesOnTime / i.deliveriesConfirmed) * 100) : 0);

export const BADGE_RULES: readonly BadgeRule[] = [
  { id: "PROFILE_READY", name: "Profile ready", description: "Add a bio and a profile photo.", group: "Profile", measure: (i) => [Number(i.hasBio) + Number(i.hasPhoto), 2] },
  { id: "SKILL_BUILDER", name: "Skill builder", description: "List 5 skills on your profile.", group: "Profile", measure: (i) => [i.skillCount, 5] },
  { id: "SHOWCASE", name: "Showcase", description: "Link your portfolio (GitHub, Behance, a site).", group: "Profile", measure: (i) => [i.portfolioLinkCount, 1] },
  { id: "FIRST_STEPS", name: "First steps", description: "Get your first training module confirmed by a mentor.", group: "Learning", measure: (i) => [i.trainingConfirmed, 1] },
  { id: "QUICK_LEARNER", name: "Quick learner", description: "Get 3 training modules confirmed.", group: "Learning", measure: (i) => [i.trainingConfirmed, 3] },
  { id: "FIRST_DELIVERY", name: "First delivery", description: "Have your first client delivery confirmed.", group: "Delivery", measure: (i) => [i.deliveriesConfirmed, 1] },
  { id: "FIVE_DELIVERIES", name: "High five", description: "Have 5 deliveries confirmed.", group: "Delivery", measure: (i) => [i.deliveriesConfirmed, 5] },
  {
    id: "ON_TIME",
    name: "Clockwork",
    description: "3 confirmed deliveries with at least 90% on time.",
    group: "Delivery",
    measure: (i) => [onTimeRate(i) >= 90 ? i.deliveriesOnTime : Math.min(i.deliveriesOnTime, 2), 3],
  },
  { id: "VERIFIED_EARNER", name: "Verified earner", description: "Have a freelance earning verified by staff.", group: "Delivery", measure: (i) => [i.verifiedEarnings, 1] },
  { id: "CLIMBER", name: "Climber", description: "Reach Tier 2 (Skilled).", group: "Progress", measure: (i) => [tierRankOf(i.tier), 2] },
  { id: "SUMMITEER", name: "Summiteer", description: "Reach Tier 4 (Elite).", group: "Progress", measure: (i) => [tierRankOf(i.tier), 4] },
];

export function computeBadges(input: BadgeInput): Badge[] {
  return BADGE_RULES.map((rule) => {
    const [current, target] = rule.measure(input);
    const earned = current >= target;
    return {
      id: rule.id,
      name: rule.name,
      description: rule.description,
      group: rule.group,
      earned,
      ...(earned ? {} : { progress: { current: Math.max(0, Math.min(current, target)), target } }),
    };
  });
}

/** A student's portfolio: what they can show to others. No money, CGPA, phone or email. */
export interface PortfolioDelivery { title: string; client?: string; category?: string; skills: string[]; deliveredAt?: string; onTime: boolean }
export interface Portfolio {
  student: { id: string; name: string; initials: string; photoUrl?: string; bio?: string; program: string; course: string; year: number; tier: Tier; skills: string[]; links: { label: string; url: string }[] };
  stats: { deliveriesConfirmed: number; onTimeRate: number; trainingConfirmed: number };
  deliveries: PortfolioDelivery[];
  badges: Badge[];
}
