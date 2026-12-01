"use client";

import type { TrainingModule } from "@edurev/types";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";
import { useAction } from "@/lib/use-action";

// A4 (docs/modules/onboarding-and-tiers.md §A4): a student asks a mentor to confirm a finished module; a mentor
// (STUDENT_SUPERVISE) confirms it or sends it back. Only confirmed modules count toward training % and tier suggestions.

const btn = "rounded-lg border border-brand-border bg-white px-2.5 py-1 text-xs font-bold text-brand-text transition hover:bg-[#F7F7F6] disabled:opacity-50";

function statusOf(m: TrainingModule): { label: string; tone: "green" | "blue" | "amber" | "slate" } {
  if (m.status === "COMPLETED") return { label: "Completed", tone: "green" };
  if (m.completionRequestedAt) return { label: "Waiting for mentor", tone: "amber" };
  if (m.status === "IN_PROGRESS") return { label: "In progress", tone: "blue" };
  return { label: "Not started", tone: "slate" };
}

export function TrainingModules({ studentId, modules, mode, onChanged }: { studentId: string; modules: TrainingModule[]; mode: "student" | "mentor" | "view"; onChanged: () => void }) {
  const { run, busy } = useAction();
  const set = async (moduleId: string, status: TrainingModule["status"]) => {
    // The server's message says what happened ("Sent to your mentor…", "Completion confirmed.")
    const json = await run(moduleId, `/students/${studentId}/training/${moduleId}`, { method: "PATCH", body: { status } });
    if (json) onChanged();
  };

  if (modules.length === 0) {
    return <p className="rounded-xl border border-brand-border bg-[#F7F7F6] p-4 text-center text-xs text-brand-text-muted">No training modules assigned yet.</p>;
  }

  return (
    <ul className="divide-y divide-brand-border rounded-xl border border-brand-border bg-white">
      {modules.map((m) => {
        const s = statusOf(m);
        const requested = Boolean(m.completionRequestedAt) && m.status !== "COMPLETED";
        return (
          <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between" key={m.id}>
            <div className="min-w-0">
              <p className="text-sm font-bold text-brand-text">{m.title}</p>
              <p className="mt-0.5 text-xs text-brand-text-muted">{m.description}</p>
              {m.status === "COMPLETED" && m.confirmedBy && (
                <p className="mt-0.5 text-[11px] text-emerald-700">
                  Confirmed by {m.confirmedBy}
                  {m.confirmedAt ? ` on ${formatDate(m.confirmedAt)}` : ""}
                </p>
              )}
              {requested && m.completionRequestedAt && <p className="mt-0.5 text-[11px] text-brand-orange-dark">Asked to confirm on {formatDate(m.completionRequestedAt)}</p>}
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Badge tone={s.tone}>{s.label}</Badge>
              {mode === "student" && m.status !== "COMPLETED" && !requested && (
                <>
                  {m.status === "NOT_STARTED" && (
                    <button className={btn} disabled={busy !== null} onClick={() => set(m.id, "IN_PROGRESS")} type="button">
                      Start
                    </button>
                  )}
                  <button className={btn} disabled={busy !== null} onClick={() => set(m.id, "COMPLETED")} type="button">
                    Mark as done
                  </button>
                </>
              )}
              {mode === "mentor" && requested && (
                <>
                  <button className={`${btn} border-emerald-200 text-emerald-800 hover:bg-emerald-50`} disabled={busy !== null} onClick={() => set(m.id, "COMPLETED")} type="button">
                    Confirm
                  </button>
                  <button className={btn} disabled={busy !== null} onClick={() => set(m.id, "IN_PROGRESS")} type="button">
                    Not yet
                  </button>
                </>
              )}
              {mode === "mentor" && !requested && m.status !== "COMPLETED" && (
                <button className={btn} disabled={busy !== null} onClick={() => set(m.id, "COMPLETED")} type="button">
                  Mark complete
                </button>
              )}
              {mode === "mentor" && m.status === "COMPLETED" && (
                <button className={btn} disabled={busy !== null} onClick={() => set(m.id, "IN_PROGRESS")} type="button">
                  Reopen
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
