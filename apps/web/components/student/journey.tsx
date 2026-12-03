import { TIER_INFO, type Student, type Tier } from "@edurev/types";
import { IconCheckCircle } from "@/components/ui/icons";

const STAGES = ["Train", "Bid", "Earn", "Grow"] as const;
type Stage = (typeof STAGES)[number];

/**
 * Where a student is on the Train → Bid → Earn → Grow path, from fields the profile already has:
 * training ≥ 60% (the tier requirement), at least one completed project, and verified earnings.
 */
export function currentStage(student: Pick<Student, "trainingProgress" | "projectsCompleted" | "earnings">, trainingPct?: number): Stage {
  const training = trainingPct ?? student.trainingProgress;
  if (training < 60) return "Train";
  if (student.projectsCompleted < 1) return "Bid";
  if (student.earnings <= 0) return "Earn";
  return "Grow";
}

const stageHint: Record<Stage, string> = {
  // B9: bidding depends on the official tier, not training; training counts toward the next tier suggestion
  Train: "Keep training: confirmed modules count toward your next tier. You can already bid on work at your tier.",
  Bid: "Bid on an opportunity that matches your tier",
  Earn: "Log earnings from your work for verification",
  Grow: "Keep delivering to progress toward the next tier",
};

/** Four-step progress stepper (mirrors the login page's journey pill). */
export function JourneyStepper({ stage }: { stage: Stage }) {
  const activeIndex = STAGES.indexOf(stage);
  return (
    <div>
      <ol className="flex items-center">
        {STAGES.map((name, i) => {
          const done = i < activeIndex;
          const active = i === activeIndex;
          return (
            <li className="flex flex-1 items-center last:flex-none" key={name}>
              <div className="flex flex-col items-center gap-1.5">
                <span
                  className={`grid h-9 w-9 place-items-center rounded-full text-xs font-extrabold transition ${
                    done
                      ? "bg-[#3978B8] text-white"
                      : active
                        ? "bg-[#F2A65A] text-[#30343B] ring-4 ring-[#FBD7B3]"
                        : "bg-[#F7F7F6] text-[#8C93A0] ring-1 ring-[#E6E6E6]"
                  }`}
                >
                  {done ? <IconCheckCircle size={16} /> : i + 1}
                </span>
                <span className={`text-[11px] font-bold ${active ? "text-[#C27803]" : done ? "text-[#2F659C]" : "text-[#8C93A0]"}`}>{name}</span>
              </div>
              {i < STAGES.length - 1 && (
                <span className={`mx-2 mb-5 h-0.5 flex-1 rounded-full ${i < activeIndex ? "bg-[#3978B8]" : "bg-[#E6E6E6]"}`} />
              )}
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-xs font-semibold text-[#666D7A]">{stageHint[stage]}</p>
    </div>
  );
}

function nextTier(tier: Tier): Tier | null {
  const rank = Number(tier.split("_")[1]);
  return rank < 4 ? (`TIER_${rank + 1}` as Tier) : null;
}

const CAMPS: Tier[] = ["TIER_1", "TIER_2", "TIER_3", "TIER_4"];
// The route runs up the front mountain from base camp (22,134) to the summit (168,26)
const BASE = { x: 22, y: 134 };
const SUMMIT = { x: 168, y: 26 };
const at = (t: number) => ({ x: BASE.x + (SUMMIT.x - BASE.x) * t, y: BASE.y + (SUMMIT.y - BASE.y) * t });

/**
 * Tier progress drawn as a climb: four camps (Starter, Skilled, Advanced, Elite) along the route to the summit.
 * The climber sits between the current tier's camp and the next one, `progress` (0-100) of the way. Colours come
 * from the theme tokens, so it also works in dark mode. Official tier changes are still made by an Administrator.
 */
export function MountainProgress({ tier, progress }: { tier: Tier; progress: number }) {
  const pct = Math.min(100, Math.max(0, Math.round(progress)));
  const next = nextTier(tier);
  const rank = Number(tier.split("_")[1]);
  const t = next ? (rank - 1 + pct / 100) / 3 : 1;
  const climber = at(t);

  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
      <svg aria-label={`Climb progress: ${TIER_INFO[tier].name} tier, ${pct}% of the way to ${next ? TIER_INFO[next].name : "the summit"}`} className="h-40 w-full max-w-[20rem] shrink-0" role="img" viewBox="0 0 220 150">
        {/* sun */}
        <circle className="fill-brand-orange" cx="196" cy="22" opacity="0.9" r="9" />
        {/* far range and front mountain */}
        <path className="fill-brand-blue-border" d="M96 144 L150 62 L190 108 L214 144 Z" />
        <path className="fill-brand-border" d="M2 144 L168 26 L218 144 Z" />
        <path className="fill-brand-card" d="M168 26 L150 40 L160 38 L168 46 L177 37 L187 40 Z" opacity="0.95" />
        {/* the route: dashed ahead, solid orange behind */}
        <line className="stroke-brand-text-light" opacity="0.6" strokeDasharray="3 5" strokeLinecap="round" strokeWidth="2.5" x1={BASE.x} x2={SUMMIT.x} y1={BASE.y} y2={SUMMIT.y} />
        <line stroke="#F2A65A" strokeLinecap="round" strokeWidth="4" x1={BASE.x} x2={climber.x} y1={BASE.y} y2={climber.y} />
        {/* camps */}
        {CAMPS.map((camp, i) => {
          const p = at(i / 3);
          const reached = i + 1 <= rank;
          return <circle className={reached ? "fill-brand-blue" : "fill-brand-card"} cx={p.x} cy={p.y} key={camp} r="5" stroke={reached ? "#2F659C" : "#8C93A0"} strokeWidth="1.5" />;
        })}
        {/* summit flag */}
        <line stroke="#30343B" strokeWidth="1.5" x1={SUMMIT.x} x2={SUMMIT.x} y1={SUMMIT.y - 2} y2={SUMMIT.y - 16} />
        <path d="M168 10 L182 14 L168 18 Z" fill="#F2A65A" />
        {/* climber */}
        <circle cx={climber.x} cy={climber.y} fill="#F2A65A" r="7.5" stroke="#FFFFFF" strokeWidth="2.5" />
        <circle cx={climber.x} cy={climber.y} fill="#30343B" r="2.5" />
      </svg>
      <div className="min-w-[12rem] flex-1">
        <p className="num text-3xl font-extrabold text-[#30343B]">{pct}%</p>
        <p className="text-xs font-semibold text-[#666D7A]">{next ? `of the climb to ${next.replace("_", " ")} · ${TIER_INFO[next].name}` : "Summit reached · Elite"}</p>
        <ol className="mt-3 space-y-1.5">
          {CAMPS.map((camp, i) => {
            const state = i + 1 < rank ? "done" : i + 1 === rank ? "here" : "ahead";
            return (
              <li className="flex items-center gap-2 text-xs" key={camp}>
                <span className={`h-2.5 w-2.5 rounded-full ${state === "ahead" ? "bg-[#D1D5DB]" : "bg-[#3978B8]"} ${state === "here" ? "ring-4 ring-[#C2DCF2]" : ""}`} />
                <span className={state === "here" ? "font-extrabold text-[#30343B]" : state === "done" ? "font-semibold text-[#2F659C]" : "text-[#8C93A0]"}>
                  Camp {i + 1} · {TIER_INFO[camp].name}
                  {state === "here" ? " (you are here)" : ""}
                </span>
              </li>
            );
          })}
        </ol>
        <p className="mt-2 text-[11px] text-[#8C93A0]">Official tier changes are made by an Administrator.</p>
      </div>
    </div>
  );
}
