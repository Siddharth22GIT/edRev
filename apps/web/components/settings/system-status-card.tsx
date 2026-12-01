"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SkeletonRows } from "@/components/ui/skeleton";
import { formatDate, timeAgo } from "@/lib/format";
import { useResource } from "@/lib/use-resource";

// E6 (docs/modules/system-status.md): how this deployment is doing, for the Administrator. Never shows secrets.

interface SystemStatus {
  database: string;
  environment: string;
  mailTransport: string;
  demoAccounts: { seededOnEmptyDatabase: boolean; demoPasswordAccepted: boolean };
  version: { commit: string | null; node: string };
  startedAt: string;
  uptimeMinutes: number;
  lastHourlyChecks: { lastRunAt: string } | null;
  counts: Record<string, number | null>;
}

export function SystemStatusCard() {
  const status = useResource<SystemStatus>("/system/status");
  const s = status.data;
  const row = (label: string, value: React.ReactNode) => (
    <div className="flex items-center justify-between gap-3 py-2 text-sm">
      <dt className="text-brand-text-muted">{label}</dt>
      <dd className="text-right font-semibold text-brand-text">{value}</dd>
    </div>
  );
  return (
    <Card className="p-6" id="system-status">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-bold text-brand-text">System status</h2>
          <p className="mt-1 text-xs text-brand-text-muted">How this deployment is running right now.</p>
        </div>
        <Button onClick={status.retry} variant="secondary">
          Refresh
        </Button>
      </div>
      {status.loading ? (
        <SkeletonRows rows={4} />
      ) : !s ? (
        <p className="mt-4 text-sm text-rose-700">{status.error ?? "Couldn't read the status."}</p>
      ) : (
        <dl className="mt-3 divide-y divide-brand-border">
          {row("Database", <Badge tone={s.database === "connected" ? "green" : "amber"}>{s.database}</Badge>)}
          {row("Environment", s.environment)}
          {row("Email sending", s.mailTransport)}
          {row(
            "Shared demo password",
            s.demoAccounts.demoPasswordAccepted ? <Badge tone={s.environment === "production" ? "red" : "slate"}>accepted</Badge> : <Badge tone="green">turned off</Badge>
          )}
          {row("Version", `${s.version.commit ?? "local build"} · Node ${s.version.node}`)}
          {row("Running since", `${formatDate(s.startedAt)} (${s.uptimeMinutes} min)`)}
          {row("Last hourly checks", s.lastHourlyChecks ? timeAgo(s.lastHourlyChecks.lastRunAt) : "not yet")}
          {row("Accounts · active students", `${s.counts.users ?? "–"} · ${s.counts.activeStudents ?? "–"}`)}
          {row("Open opportunities · earnings waiting", `${s.counts.openOpportunities ?? "–"} · ${s.counts.earningsWaiting ?? "–"}`)}
        </dl>
      )}
    </Card>
  );
}
