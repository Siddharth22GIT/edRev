"use client";

import { useEffect, useState } from "react";
import { ACTIVITY_ACTIONS, ACTIVITY_LABELS, type ActivityAction, type ActivityEntry, type ActivityPage } from "@edurev/types";
import { ActivityList } from "@/components/activity/activity-list";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { IconDownload } from "@/components/ui/icons";
import { PageHeader } from "@/components/ui/page-header";
import { SkeletonRows } from "@/components/ui/skeleton";
import { useApi } from "@/lib/api";
import { useToast } from "@/lib/toast";

// E1 (docs/modules/activity-log.md): the institution's activity log for the Dean and Administrators. Newest first,
// 50 at a time ("Show older" uses the cursor), filter by action, download as CSV.

export function ActivityScreen() {
  const { apiFetch, fetchBlobUrl } = useApi();
  const { toast } = useToast();
  const [action, setAction] = useState<ActivityAction | "">("");
  const [entries, setEntries] = useState<ActivityEntry[]>([]);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async (before?: string) => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (action) params.set("action", action);
      if (before) params.set("before", before);
      const res = await apiFetch(`/activity?${params}`);
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.message || "Couldn't load the activity log.");
      const page = json.data as ActivityPage;
      setEntries((prev) => (before ? [...prev, ...page.entries] : page.entries));
      setNextBefore(page.nextBefore);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load the activity log.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // reload when the filter changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [action]);

  const download = async () => {
    try {
      const { url, filename } = await fetchBlobUrl(`/activity?format=csv${action ? `&action=${action}` : ""}`);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename ?? "activity.csv";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Couldn't download the file.", "error");
    }
  };

  return (
    <div className="space-y-7">
      <PageHeader
        action={
          <Button onClick={download} variant="secondary">
            <IconDownload size={16} />
            <span>Download CSV</span>
          </Button>
        }
        description="Every sensitive change: tiers, overrides, CGPA, earning decisions, allocations, sign-ups and settings. Who did it, when and why. Amounts of money are never recorded here."
        eyebrow="Accountability"
        title="Activity log"
      />

      <div className="flex flex-wrap items-center gap-3">
        <label className="text-xs font-bold uppercase tracking-wider text-brand-text-muted" htmlFor="activity-filter">
          Show
        </label>
        <select
          className="rounded-xl border border-brand-border bg-white px-3 py-2 text-sm text-brand-text outline-none focus:border-brand-blue"
          id="activity-filter"
          onChange={(e) => setAction(e.target.value as ActivityAction | "")}
          value={action}
        >
          <option value="">Everything</option>
          {ACTIVITY_ACTIONS.map((a) => (
            <option key={a} value={a}>
              {ACTIVITY_LABELS[a]}
            </option>
          ))}
        </select>
      </div>

      <Card className="overflow-hidden p-0">
        {error ? (
          <div className="flex items-center justify-between gap-3 p-5 text-sm text-rose-700">
            <span>{error}</span>
            <Button onClick={() => load()} variant="secondary">
              Try again
            </Button>
          </div>
        ) : loading && entries.length === 0 ? (
          <SkeletonRows rows={5} />
        ) : (
          <ActivityList entries={entries} />
        )}
      </Card>

      {nextBefore && !error && (
        <div className="flex justify-center">
          <Button disabled={loading} onClick={() => load(nextBefore)} variant="secondary">
            {loading ? "Loading…" : "Show older"}
          </Button>
        </div>
      )}
    </div>
  );
}
