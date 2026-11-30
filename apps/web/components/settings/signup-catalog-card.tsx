"use client";

import { useEffect, useState } from "react";
import { DEFAULT_SIGNUP_CATALOG, MAX_DURATION_YEARS, MIN_DURATION_YEARS, type SettingsSummary, type SignupCatalog } from "@edurev/types";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { IconGraduationCap } from "@/components/ui/icons";
import { SkeletonRows } from "@/components/ui/skeleton";
import { useAction } from "@/lib/use-action";
import { useResource } from "@/lib/use-resource";

// Sign-up details (docs/modules/signup-details.md): the Administrator edits the course → program list shown on the
// sign-up form. The server checks it (SD-15); removing a program never changes existing students (SD-14).

interface Row {
  key: string;
  name: string;
  durationYears: number;
  programs: string; // one per line
}

const field = "mt-1 w-full rounded-lg border border-brand-border bg-white px-3 py-2 text-sm text-brand-text focus:border-brand-blue focus:outline-none";
const toRows = (catalog: SignupCatalog): Row[] => catalog.courses.map((c, i) => ({ key: `${c.name}-${i}`, name: c.name, durationYears: c.durationYears, programs: c.programs.join("\n") }));
const toCatalog = (rows: Row[]): SignupCatalog => ({
  courses: rows.map((r) => ({ name: r.name, durationYears: r.durationYears, programs: r.programs.split("\n").map((p) => p.trim()).filter(Boolean) })),
});

export function SignupCatalogCard() {
  const settings = useResource<SettingsSummary>("/settings");
  const { run, busy } = useAction();
  const [rows, setRows] = useState<Row[] | null>(null);

  useEffect(() => {
    if (settings.data) setRows(toRows(settings.data.signupCatalog?.courses?.length ? settings.data.signupCatalog : DEFAULT_SIGNUP_CATALOG));
  }, [settings.data]);

  if (settings.loading || !rows) {
    return (
      <Card id="signup-catalog">
        <SkeletonRows rows={4} />
      </Card>
    );
  }

  const update = (i: number, patch: Partial<Row>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <Card className="space-y-5 p-6" id="signup-catalog">
      <div>
        <h2 className="flex items-center gap-2 font-bold text-brand-text">
          <IconGraduationCap size={16} /> Courses and programs for sign-up
        </h2>
        <p className="mt-1 text-xs text-brand-text-muted">
          Students pick a course, then one of its programs. Anything not listed can still be typed in and is marked for the coordinator to check. Removing a
          program here never changes students who already have it.
        </p>
      </div>

      <div className="space-y-3">
        {rows.map((r, i) => (
          <div className="grid gap-3 rounded-xl border border-brand-border p-3 sm:grid-cols-[1fr_8rem_2fr_auto]" key={r.key}>
            <label className="text-xs text-brand-text-muted">
              Course
              <input className={field} maxLength={60} onChange={(e) => update(i, { name: e.target.value })} value={r.name} />
            </label>
            <label className="text-xs text-brand-text-muted">
              Length
              <select className={field} onChange={(e) => update(i, { durationYears: Number(e.target.value) })} value={r.durationYears}>
                {Array.from({ length: MAX_DURATION_YEARS - MIN_DURATION_YEARS + 1 }, (_, k) => MIN_DURATION_YEARS + k).map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? "year" : "years"}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-brand-text-muted">
              Programs (one per line)
              <textarea className={`${field} min-h-[5.5rem]`} onChange={(e) => update(i, { programs: e.target.value })} value={r.programs} />
            </label>
            <div className="flex items-end">
              <Button disabled={rows.length <= 1} onClick={() => setRows(rows.filter((_, j) => j !== i))} variant="ghost">
                Remove
              </Button>
            </div>
          </div>
        ))}
        <button
          className="text-xs font-bold text-brand-blue hover:underline"
          onClick={() => setRows([...rows, { key: `new-${Date.now()}`, name: "", durationYears: 4, programs: "" }])}
          type="button"
        >
          + Add a course
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          disabled={busy === "catalog"}
          onClick={async () => {
            const json = await run<{ data: SettingsSummary }>("catalog", "/settings", { method: "PUT", body: { signupCatalog: toCatalog(rows) }, success: "Sign-up list saved." });
            if (json?.data?.signupCatalog) setRows(toRows(json.data.signupCatalog));
          }}
          variant="primary"
        >
          Save list
        </Button>
        <Button onClick={() => setRows(toRows(DEFAULT_SIGNUP_CATALOG))} variant="secondary">
          Reset to the default list
        </Button>
      </div>
    </Card>
  );
}
