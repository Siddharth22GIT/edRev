import { Badge } from "./badge";

type BadgeTone = "orange" | "blue" | "green" | "amber" | "red" | "slate" | "violet";

const toneByStatus: Record<string, BadgeTone> = {
  new: "orange",
  open: "orange",
  reviewing: "blue",
  in_progress: "blue",
  in_review: "blue",
  completed: "green",
  not_started: "slate",
  cancelled: "slate",
  withdrawn: "slate",
  under_review: "blue",
  submitted: "blue",
  shortlisted: "blue",
  allocated: "green",
  accepted: "green",
  verified: "green",
  active: "green",
  healthy: "green",
  closed: "slate",
  paused: "slate",
  draft: "slate",
  pending: "amber",
  "at-risk": "amber",
  attention: "amber",
  rejected: "red",
  declined: "red",
  blocked: "red",
};

export function StatusBadge({ status }: { status: string }) {
  const normalized = (status || "").toLowerCase().replace(/\s+/g, "_");
  // B2: "IN_PROGRESS" → "In progress" (never raw codes on screen)
  const words = (status || "").replace(/[_-]+/g, " ").trim().toLowerCase();
  return <Badge tone={toneByStatus[normalized] ?? "slate"}>{words.charAt(0).toUpperCase() + words.slice(1)}</Badge>;
}
