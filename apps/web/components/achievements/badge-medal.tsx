import type { Badge } from "@edurev/types";

const GLYPH: Record<string, string> = {
  PROFILE_READY: "ID",
  SKILL_BUILDER: "5",
  SHOWCASE: "↗",
  FIRST_STEPS: "1",
  QUICK_LEARNER: "3",
  FIRST_DELIVERY: "✓",
  FIVE_DELIVERIES: "5",
  ON_TIME: "⏱",
  VERIFIED_EARNER: "₹",
  CLIMBER: "▲",
  SUMMITEER: "★",
};

/** One badge as a medal: orange when earned, grey with its progress when not. */
export function BadgeMedal({ badge, size = "md" }: { badge: Badge; size?: "sm" | "md" }) {
  const dim = size === "sm" ? "h-10 w-10 text-sm" : "h-14 w-14 text-lg";
  return (
    <div className={`flex ${size === "sm" ? "items-center gap-3" : "flex-col items-center text-center"}`} title={badge.description}>
      <span
        aria-hidden="true"
        className={`relative grid shrink-0 place-items-center rounded-full font-extrabold ${dim} ${
          badge.earned
            ? "bg-gradient-to-br from-[#FBD7B3] via-[#F2A65A] to-[#E59443] text-[#30343B] shadow-sm ring-2 ring-[#FBD7B3]"
            : "bg-[#F7F7F6] text-[#8C93A0] ring-1 ring-[#E6E6E6]"
        }`}
      >
        {GLYPH[badge.id] ?? "★"}
      </span>
      <span className={size === "sm" ? "min-w-0" : "mt-2"}>
        <span className={`block text-xs font-bold ${badge.earned ? "text-brand-text" : "text-brand-text-muted"}`}>{badge.name}</span>
        <span className="nums block text-[11px] text-brand-text-light">
          {badge.earned ? "Earned" : badge.progress ? `${badge.progress.current} of ${badge.progress.target}` : ""}
        </span>
      </span>
      <span className="sr-only">{badge.earned ? "Earned." : "Not earned yet."} {badge.description}</span>
    </div>
  );
}
