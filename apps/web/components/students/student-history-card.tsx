"use client";

import type { ActivityPage } from "@edurev/types";
import { ActivityList } from "@/components/activity/activity-list";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SkeletonRows } from "@/components/ui/skeleton";
import { useResource } from "@/lib/use-resource";

// E1 + C3: one student's history (tier changes with reasons, overrides, CGPA, confirmations, decisions) for mentors
// and Administrators (STUDENT_SUPERVISE). The API enforces the same permission.
export function StudentHistoryCard({ studentId }: { studentId: string }) {
  const history = useResource<ActivityPage>(`/students/${studentId}/activity?limit=20`);
  return (
    <Card className="overflow-hidden p-0" id="history">
      <div className="border-b border-brand-border px-5 py-4">
        <h2 className="font-bold text-brand-text">History</h2>
        <p className="text-xs text-brand-text-muted">Changes made to this student&apos;s record, with who made them and why.</p>
      </div>
      {history.loading ? (
        <SkeletonRows rows={3} />
      ) : history.error ? (
        <div className="flex items-center justify-between gap-3 p-5 text-sm text-rose-700">
          <span>{history.error}</span>
          <Button onClick={history.retry} variant="secondary">
            Try again
          </Button>
        </div>
      ) : (
        <ActivityList compact entries={history.data?.entries ?? []} />
      )}
    </Card>
  );
}
