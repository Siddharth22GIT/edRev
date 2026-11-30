"use client";

import { useState } from "react";
import Link from "next/link";
import { can, type Student } from "@edurev/types";
import { Avatar } from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { PageHeader } from "@/components/ui/page-header";
import { ProgressBar } from "@/components/ui/progress-bar";
import { RequirePermission } from "@/components/ui/require-permission";
import { SignupRequestsPanel } from "@/components/students/signup-requests-panel";
import { TierSuggestionsPanel } from "@/components/students/tier-suggestions-panel";
import { SkeletonRows } from "@/components/ui/skeleton";
import { TierBadge } from "@/components/ui/tier-badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth-context";
import { formatCurrency } from "@/lib/format";
import { useResource } from "@/lib/use-resource";
import { IconArrowRight } from "@/components/ui/icons";

export function StudentsScreen() {
  return (
    <RequirePermission
      action={{ href: "/profile", label: "Open my profile" }}
      description="Your details, skills, training and tier progress are all in My profile."
      permission="STUDENT_RECORDS_VIEW"
      title="Your details live in My profile"
    >
      <StudentsList />
    </RequirePermission>
  );
}

// A5: real records only (no demo students when the API is slow or empty). Earnings amounts only for roles that may
// see them (EARNINGS_VIEW_ALL): the rest of the staff see tiers and progress, never money.
function StudentsList() {
  const { user } = useAuth();
  const list = useResource<Student[]>("/students");
  const [query, setQuery] = useState("");
  const showEarnings = can(user?.role, "EARNINGS_VIEW_ALL");
  const loading = list.loading;
  const q = query.trim().toLowerCase();
  const students = (list.data ?? []).filter(
    (st) => !q || [st.name, st.email, st.program, st.course ?? "", st.tier.replace("_", " ")].some((v) => v.toLowerCase().includes(q))
  );
  const refresh = () => list.retry();

  return (
    <div className="space-y-7">
      <PageHeader
        eyebrow="Students"
        title="Students"
        description="Readiness, training and official tiers for every student. Open a student for their safeguards and history."
      />
      <SignupRequestsPanel onDecided={refresh} />
      <TierSuggestionsPanel onDecided={refresh} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <input
          aria-label="Search students"
          className="w-full max-w-sm rounded-xl border border-brand-border bg-white px-3.5 py-2 text-sm outline-none focus:border-brand-blue focus:ring-2 focus:ring-brand-blue-border"
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name, email, program or tier"
          value={query}
        />
        {!loading && <span className="text-xs text-brand-text-muted">{students.length} of {list.data?.length ?? 0} students</span>}
      </div>
      <Card className="overflow-hidden border-[#E6E6E6] bg-white shadow-card">
        {loading ? (
          <SkeletonRows rows={4} />
        ) : list.error ? (
          <div className="flex items-center justify-between gap-3 p-5 text-sm text-rose-700">
            <span>{list.error}</span>
            <Button onClick={list.retry} variant="secondary">
              Try again
            </Button>
          </div>
        ) : students.length === 0 ? (
          <p className="p-6 text-center text-sm text-brand-text-muted">{q ? "No student matches that search." : "No students yet. Approved sign-ups appear here."}</p>
        ) : (
        <DataTable columns={["Student", "Program", "Official tier", "Training", ...(showEarnings ? ["Verified earnings"] : []), "Status", ""]}>
          {students.map((student) => (
            <tr className="transition hover:bg-[#F7F7F6]/80" key={student.id}>
              <td className="px-5 py-4">
                <div className="flex items-center gap-3">
                  <Avatar initials={student.avatarInitials} name={student.name} photoUrl={student.photoUrl} size={36} />
                  <div>
                    <Link className="font-bold text-[#30343B] hover:text-[#3978B8] transition" href={`/students/${student.id}`}>
                      {student.name}
                    </Link>
                    <p className="mt-0.5 text-xs text-[#666D7A]">{student.email}</p>
                  </div>
                </div>
              </td>
              <td className="px-5 py-4 text-xs font-semibold text-[#666D7A]">{student.program}</td>
              <td className="px-5 py-4">
                <TierBadge tier={student.tier} />
              </td>
              <td className="min-w-36 px-5 py-4">
                <ProgressBar tone="orange" value={student.trainingProgress ?? student.progress} />
              </td>
              {showEarnings && (
                <td className="num whitespace-nowrap px-5 py-4 font-bold text-[#30343B]">
                  {formatCurrency(student.earnings)}
                </td>
              )}
              <td className="px-5 py-4">
                <StatusBadge status={student.status} />
              </td>
              <td className="px-5 py-4 text-right">
                <Link
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#3978B8] hover:text-[#2F659C] transition"
                  href={`/students/${student.id}`}
                >
                  <span>Readiness</span>
                  <IconArrowRight size={14} />
                </Link>
              </td>
            </tr>
          ))}
        </DataTable>
        )}
      </Card>
    </div>
  );
}
