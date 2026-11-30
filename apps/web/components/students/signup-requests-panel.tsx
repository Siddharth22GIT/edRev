"use client";

import { useState } from "react";
import { academicYearOf, can, DEFAULT_SIGNUP_CATALOG, type SignupCatalog, type SignupRequest } from "@edurev/types";
import { CourseFields, courseState, type CourseValue } from "@/components/login/course-fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useApi } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { celebrate } from "@/lib/celebrate";
import { formatDate } from "@/lib/format";
import { useResource } from "@/lib/use-resource";
import { useToast } from "@/lib/toast";
import { useWorkQueue } from "@/lib/work-queue";

/**
 * Pending student sign-ups for Cell Coordinators and Administrators. Approving creates the student
 * (TIER 1); rejecting needs a reason the student will see. The API enforces SIGNUP_REVIEW as well.
 * Sign-up details (docs/modules/signup-details.md): "Check course / program" tags for values that weren't in the
 * list, and "Edit details" to correct them before approving (SD-12); an Administrator can add them to the list (SD-13).
 */
export function SignupRequestsPanel({ onDecided }: { onDecided?: () => void }) {
  const { user } = useAuth();
  const { apiFetch } = useApi();
  const { toast } = useToast();
  const { signupRequests, refresh } = useWorkQueue();
  const config = useResource<{ catalog: SignupCatalog; academicYear: number }>(can(user?.role, "SIGNUP_REVIEW") ? "/auth/signup-config" : null, (json) => json?.data ?? null);
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [edit, setEdit] = useState<CourseValue | null>(null);
  const [addToCatalog, setAddToCatalog] = useState(false);

  if (!can(user?.role, "SIGNUP_REVIEW") || signupRequests.length === 0) return null;

  const catalog = config.data?.catalog ?? DEFAULT_SIGNUP_CATALOG;
  const academicYear = config.data?.academicYear ?? academicYearOf(new Date().toISOString().slice(0, 10));
  const mayEditCatalog = can(user?.role, "SETTINGS_MANAGE");
  const editState = edit ? courseState(edit, catalog, academicYear, false) : null;

  const startEdit = (r: SignupRequest) => {
    setRejecting(null);
    setEditing(r.userId);
    setAddToCatalog(false);
    setEdit({ course: r.course, program: r.program, admissionYear: r.admissionYear ?? "", lateralEntry: Boolean(r.lateralEntry), durationYears: r.durationYears ?? 4 });
  };

  const act = async (userId: string, action: "approve" | "reject") => {
    setBusy(userId);
    try {
      let body: string | undefined;
      if (action === "reject") body = JSON.stringify({ reason: reason.trim() });
      else if (editing === userId && editState) {
        const p = editState.payload;
        body = JSON.stringify({
          details: { course: p.course, program: p.program, lateralEntry: p.lateralEntry, ...(p.admissionYear !== undefined ? { admissionYear: p.admissionYear } : {}), ...(p.durationYears !== undefined ? { durationYears: p.durationYears } : {}) },
          ...(addToCatalog ? { addToCatalog: true } : {}),
        });
      }
      const res = await apiFetch(`/signup-requests/${userId}/${action}`, { method: "POST", body });
      const json = await res.json();
      if (!res.ok) throw new Error(json.message || "Could not update the request.");
      if (action === "approve") {
        toast(json.message || "Account approved.");
        celebrate();
      } else {
        toast("Request rejected. The student will see your reason.", "info");
      }
      setRejecting(null);
      setReason("");
      setEditing(null);
      setEdit(null);
      refresh();
      onDecided?.();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not update the request.", "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card className="overflow-hidden border-[#C2DCF2]" id="signup-requests">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#C2DCF2] bg-[#EFF6FC] px-5 py-4">
        <div>
          <h2 className="font-bold text-[#30343B]">Sign-up requests</h2>
          <p className="mt-0.5 text-xs text-[#666D7A]">Students who registered with their @lpu.in email. Approved students start at TIER 1.</p>
        </div>
        <Badge tone="blue">{signupRequests.length} waiting</Badge>
      </div>
      <ul className="divide-y divide-[#E6E6E6]">
        {signupRequests.map((r) => (
          <li className="p-5" key={r.userId}>
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-bold text-[#30343B]">{r.name}</p>
                  <span className="text-xs text-[#666D7A]">{r.email}</span>
                  {r.attempts > 1 && <Badge tone="amber">Re-applied ({r.attempts}/3)</Badge>}
                  {/* Email codes: requests made since 22 Nov 2026 are listed only after the student verified their email */}
                  {r.emailVerifiedAt && <Badge tone="green">✓ Email verified</Badge>}
                  {r.needsReview?.includes("course") && <Badge tone="amber">Check course</Badge>}
                  {r.needsReview?.includes("program") && <Badge tone="amber">Check program</Badge>}
                </div>
                <p className="mt-1 text-xs text-[#666D7A]">
                  Reg. no. <strong className="text-[#30343B]">{r.registrationNumber}</strong> · {r.course} · {r.program} · Year {r.year}
                  {r.durationYears ? ` of ${r.durationYears}` : ""}
                  {r.admissionYear ? ` · joined ${r.admissionYear}${r.lateralEntry ? " (lateral entry)" : ""}` : ""} · requested {formatDate(r.requestedAt)}
                </p>
              </div>
              {rejecting !== r.userId && editing !== r.userId && (
                <div className="flex shrink-0 flex-wrap gap-2">
                  <Button disabled={busy === r.userId} onClick={() => setRejecting(r.userId)} variant="secondary">
                    Reject
                  </Button>
                  <Button disabled={busy === r.userId} onClick={() => startEdit(r)} variant="secondary">
                    Edit details
                  </Button>
                  <Button disabled={busy === r.userId} onClick={() => act(r.userId, "approve")} variant="primary">
                    Approve
                  </Button>
                </div>
              )}
            </div>

            {editing === r.userId && edit && editState && (
              <div className="rise-in mt-4 space-y-3 rounded-xl border border-[#E6E6E6] bg-white p-4">
                <p className="text-xs font-bold text-[#30343B]">Correct the details, then approve</p>
                <CourseFields academicYear={academicYear} catalog={catalog} compact onChange={setEdit} requireAdmissionYear={false} value={edit} />
                {mayEditCatalog && (editState.courseIsOther || editState.programIsOther) && (
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-[#666D7A]">
                    <input checked={addToCatalog} className="h-4 w-4 accent-[#F2A65A]" onChange={(e) => setAddToCatalog(e.target.checked)} type="checkbox" />
                    Also add this {editState.courseIsOther ? "course and program" : "program"} to the sign-up list
                  </label>
                )}
                <div className="flex flex-wrap justify-end gap-2">
                  <Button onClick={() => { setEditing(null); setEdit(null); }} variant="ghost">
                    Cancel
                  </Button>
                  <Button disabled={busy === r.userId || !editState.valid} onClick={() => act(r.userId, "approve")} variant="primary">
                    Approve with these details
                  </Button>
                </div>
              </div>
            )}

            {rejecting === r.userId && (
              <form
                className="rise-in mt-3 flex flex-col gap-2 sm:flex-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  act(r.userId, "reject");
                }}
              >
                <input
                  aria-label="Reason for rejecting"
                  autoFocus
                  className="flex-1 rounded-xl border border-[#E6E6E6] bg-[#F7F7F6] px-4 py-2 text-sm outline-none focus:border-[#3978B8] focus:bg-white focus:ring-2 focus:ring-[#C2DCF2]"
                  maxLength={300}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Reason the student will see, e.g. registration number not found"
                  value={reason}
                />
                <Button onClick={() => setRejecting(null)} variant="ghost">
                  Cancel
                </Button>
                <Button disabled={busy === r.userId || reason.trim().length < 3} type="submit" variant="destructive">
                  Reject request
                </Button>
              </form>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}
