"use client";

import { useEffect, useState } from "react";
import type { Opportunity, Tier } from "@edurev/types";
import { Button } from "@/components/ui/button";
import { useApi } from "@/lib/api";
import { useToast } from "@/lib/toast";

// Opportunities (docs/modules/bids-and-allocation.md §Lifecycle): one form to publish (POST) or edit (PATCH, C1) an
// opportunity. The API checks every field again (A3): a real future deadline, budget above 0, bids close by the deadline.

const field = "w-full rounded-xl border border-brand-border bg-white p-2.5 text-sm text-brand-text outline-none transition focus:border-brand-blue focus:ring-2 focus:ring-brand-blue-border";
const label = "mb-1 block text-xs font-bold uppercase tracking-wider text-brand-text-muted";
const CATEGORIES = ["Product design", "Web development", "Mobile app development", "Data and analytics", "Content and strategy"];
const TIER_OPTIONS: { value: Tier; label: string }[] = [
  { value: "TIER_1", label: "Tier 1 · Starter" },
  { value: "TIER_2", label: "Tier 2 · Skilled" },
  { value: "TIER_3", label: "Tier 3 · Advanced" },
  { value: "TIER_4", label: "Tier 4 · Elite" },
];
const ymd = (offsetDays: number) => {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const dateOnly = (value?: string) => (value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : "");

export function OpportunityForm({ existing, onClose, onSaved }: { existing?: Opportunity; onClose: () => void; onSaved: (opp: Opportunity) => void }) {
  const { apiFetch } = useApi();
  const { toast } = useToast();
  const [title, setTitle] = useState(existing?.title ?? "");
  const [company, setCompany] = useState(existing?.company ?? "");
  const [category, setCategory] = useState(existing?.category ?? CATEGORIES[0]);
  const [budget, setBudget] = useState(existing ? String(existing.budget) : "");
  const [deadline, setDeadline] = useState(dateOnly(existing?.deadline) || ymd(21));
  const [bidsCloseAt, setBidsCloseAt] = useState(dateOnly(existing?.bidsCloseAt));
  const [requiredTier, setRequiredTier] = useState<Tier>(existing?.requiredTier ?? "TIER_1");
  const [skills, setSkills] = useState((existing?.skills ?? []).join(", "));
  const [deliverables, setDeliverables] = useState((existing?.deliverables ?? ["Research", "Draft", "Final handoff"]).join(", "));
  const [description, setDescription] = useState(existing?.description ?? "");
  const [hours, setHours] = useState(existing ? String(existing.estimatedHours) : "");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const list = (value: string) => value.split(",").map((x) => x.trim()).filter(Boolean);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !company.trim()) return setProblem("Add the project title and the client.");
    if (!(Number(budget) > 0)) return setProblem("The budget must be above 0.");
    if (!deadline || deadline < ymd(0)) return setProblem("The client's deadline can't be in the past.");
    if (bidsCloseAt && bidsCloseAt > deadline) return setProblem("Bidding must close on or before the client's deadline.");
    if (list(skills).length === 0) return setProblem("Add at least one skill, e.g. Figma or SQL.");
    setBusy(true);
    setProblem(null);
    const body: Record<string, unknown> = {
      title: title.trim(),
      company: company.trim(),
      client: company.trim(),
      category,
      budget: Number(budget),
      deadline,
      requiredTier,
      skills: list(skills),
      deliverables: list(deliverables).length ? list(deliverables) : ["Delivery"],
      description: description.trim() || `Client work for ${company.trim()}.`,
      ...(bidsCloseAt ? { bidsCloseAt } : {}),
      ...(existing && hours ? { estimatedHours: Number(hours) } : {}),
    };
    if (!existing) body.project = title.trim();
    try {
      const res = await apiFetch(existing ? `/opportunities/${existing.id}` : "/opportunities", { method: existing ? "PATCH" : "POST", body: JSON.stringify(body) });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.message || "Couldn't save the opportunity.");
      toast(existing ? "Opportunity updated." : "Opportunity published.");
      onSaved(json.data);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Couldn't save the opportunity.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 !mt-0 flex items-center justify-center bg-[#30343B]/60 p-4 backdrop-blur-sm" onMouseDown={onClose}>
      <div
        aria-label={existing ? "Edit opportunity" : "Add an opportunity"}
        aria-modal="true"
        className="relative max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-brand-border bg-white p-6 shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
      >
        <div className="flex items-center justify-between border-b border-brand-border pb-3">
          <h2 className="text-lg font-bold text-brand-text">{existing ? "Edit opportunity" : "Add an opportunity"}</h2>
          <button aria-label="Close" className="rounded-lg p-1.5 text-brand-text-muted hover:bg-[#F7F7F6] hover:text-brand-text" onClick={onClose} type="button">
            ✕
          </button>
        </div>
        {existing && existing.numberOfBids > 0 && (
          <p className="mt-4 rounded-xl border border-[#FBD7B3] bg-[#FEF6EE] p-3 text-xs text-brand-text">
            {existing.numberOfBids} {existing.numberOfBids === 1 ? "student has" : "students have"} bid. Changing the deadline, budget, tier or bid close date
            sends them a message.
          </p>
        )}

        <form className="mt-5 space-y-4" noValidate onSubmit={submit}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className={label} htmlFor="opp-title">
                Project title
              </label>
              <input className={field} id="opp-title" maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Fintech mobile dashboard" value={title} />
            </div>
            <div>
              <label className={label} htmlFor="opp-company">
                Client
              </label>
              <input className={field} id="opp-company" maxLength={120} onChange={(e) => setCompany(e.target.value)} placeholder="e.g. Apex FinTech Labs" value={company} />
            </div>
            <div>
              <label className={label} htmlFor="opp-category">
                Category
              </label>
              <select className={field} id="opp-category" onChange={(e) => setCategory(e.target.value)} value={category}>
                {[...new Set([...CATEGORIES, category])].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={label} htmlFor="opp-budget">
                Budget (₹)
              </label>
              <input className={field} id="opp-budget" inputMode="numeric" min="1" onChange={(e) => setBudget(e.target.value)} placeholder="e.g. 25000" type="number" value={budget} />
            </div>
            <div>
              <label className={label} htmlFor="opp-deadline">
                Client&apos;s deadline
              </label>
              <input className={field} id="opp-deadline" min={ymd(0)} onChange={(e) => setDeadline(e.target.value)} type="date" value={deadline} />
            </div>
            <div>
              <label className={label} htmlFor="opp-close">
                Bids close <span className="font-medium normal-case tracking-normal">(optional)</span>
              </label>
              <input className={field} id="opp-close" max={deadline} min={ymd(0)} onChange={(e) => setBidsCloseAt(e.target.value)} type="date" value={bidsCloseAt} />
            </div>
            <div>
              <label className={label} htmlFor="opp-tier">
                Minimum tier
              </label>
              <select className={field} id="opp-tier" onChange={(e) => setRequiredTier(e.target.value as Tier)} value={requiredTier}>
                {TIER_OPTIONS.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
            {existing && (
              <div>
                <label className={label} htmlFor="opp-hours">
                  Estimated hours
                </label>
                <input className={field} id="opp-hours" inputMode="numeric" max="500" min="1" onChange={(e) => setHours(e.target.value)} type="number" value={hours} />
              </div>
            )}
          </div>
          <div>
            <label className={label} htmlFor="opp-skills">
              Skills needed <span className="font-medium normal-case tracking-normal">(comma separated)</span>
            </label>
            <input className={field} id="opp-skills" onChange={(e) => setSkills(e.target.value)} placeholder="e.g. Figma, User research" value={skills} />
          </div>
          <div>
            <label className={label} htmlFor="opp-deliverables">
              Deliverables <span className="font-medium normal-case tracking-normal">(comma separated, one milestone each)</span>
            </label>
            <input className={field} id="opp-deliverables" onChange={(e) => setDeliverables(e.target.value)} value={deliverables} />
          </div>
          <div>
            <label className={label} htmlFor="opp-desc">
              Scope
            </label>
            <textarea className={field} id="opp-desc" maxLength={2000} onChange={(e) => setDescription(e.target.value)} placeholder="What the client needs and what a good result looks like." rows={3} value={description} />
          </div>
          {problem && <p className="text-sm font-semibold text-rose-600">{problem}</p>}
          <div className="flex items-center justify-end gap-3 border-t border-brand-border pt-4">
            <Button onClick={onClose} variant="secondary">
              Cancel
            </Button>
            <Button disabled={busy} type="submit">
              {busy ? "Saving…" : existing ? "Save changes" : "Publish"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
