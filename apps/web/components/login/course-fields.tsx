"use client";

import { useId } from "react";
import { softField } from "@/components/login/auth-ui";
import {
  admissionYearOptions,
  admissionYearProblem,
  CATALOG_NAME_PATTERN,
  matchCourse,
  matchProgram,
  MAX_DURATION_YEARS,
  MIN_DURATION_YEARS,
  tidyName,
  yearOfStudy,
  type SignupCatalog,
} from "@edurev/types";

// Sign-up details (docs/modules/signup-details.md): course → program → admission year, shared by the sign-up form
// and the coordinator's "Edit details". Both boxes suggest from the list as you type, and also take a name that
// isn't listed (it is then tagged for the coordinator to check). The year of study is calculated, never typed.

export interface CourseValue {
  course: string;
  program: string;
  /** "" = not chosen (allowed only for the coordinator editing an older request). */
  admissionYear: number | "";
  lateralEntry: boolean;
  /** Used only when the course isn't listed. */
  durationYears: number;
}

export interface CourseState {
  valid: boolean;
  /** Plain-language reason the values can't be sent yet (null when valid or still empty). */
  problem: string | null;
  courseIsOther: boolean;
  programIsOther: boolean;
  programUnderOtherCourse: boolean;
  duration: number | null;
  yearOfStudy: number | null;
  payload: {
    course: string;
    program: string;
    courseIsOther: boolean;
    programIsOther: boolean;
    admissionYear?: number;
    lateralEntry: boolean;
    durationYears?: number;
  };
}

/** Works out matching, "not listed" flags and the year of study for a value (same rules as the API). */
export function courseState(v: CourseValue, catalog: SignupCatalog, academicYear: number, requireAdmissionYear = true): CourseState {
  const courseText = tidyName(v.course);
  const programText = tidyName(v.program);
  const course = courseText ? matchCourse(catalog, courseText) : null;
  const program = programText ? matchProgram(catalog, programText, course) : null;
  const courseIsOther = Boolean(courseText) && !course;
  const programIsOther = Boolean(programText) && !program;
  const duration = course ? course.durationYears : courseIsOther ? v.durationYears : null;

  let problem: string | null = null;
  if (courseIsOther && !CATALOG_NAME_PATTERN.test(courseText)) problem = "Course name: 2 to 60 letters or digits (also . & ( ) ' / , + -).";
  else if (programIsOther && !CATALOG_NAME_PATTERN.test(programText)) problem = "Program name: 2 to 60 letters or digits (also . & ( ) ' / , + -).";

  let year: number | null = null;
  if (!problem && duration && v.admissionYear !== "") {
    const input = { admissionYear: v.admissionYear, durationYears: duration, lateralEntry: v.lateralEntry };
    problem = admissionYearProblem(input, academicYear);
    if (!problem) year = yearOfStudy(input, academicYear);
  }
  const complete = Boolean(courseText && programText && duration && (v.admissionYear !== "" || !requireAdmissionYear));

  return {
    valid: complete && !problem,
    problem,
    courseIsOther,
    programIsOther,
    programUnderOtherCourse: Boolean(program && !program.underCourse),
    duration,
    yearOfStudy: year,
    payload: {
      course: course?.name ?? courseText,
      program: program?.name ?? programText,
      courseIsOther,
      programIsOther,
      lateralEntry: v.lateralEntry,
      ...(v.admissionYear !== "" ? { admissionYear: v.admissionYear } : {}),
      ...(courseIsOther ? { durationYears: v.durationYears } : {}),
    },
  };
}

const plainField =
  "mt-1.5 w-full rounded-xl border border-[#E6E6E6] bg-[#F7F7F6] px-4 py-2.5 text-sm text-[#30343B] placeholder-[#8C93A0] outline-none transition focus:border-[#3978B8] focus:bg-white focus:ring-2 focus:ring-[#C2DCF2]";
const labelCls = "block text-xs font-bold uppercase tracking-wider text-[#666D7A]";

export function CourseFields({
  value,
  onChange,
  catalog,
  academicYear,
  requireAdmissionYear = true,
  compact = false,
}: {
  value: CourseValue;
  onChange: (next: CourseValue) => void;
  catalog: SignupCatalog;
  academicYear: number;
  requireAdmissionYear?: boolean;
  compact?: boolean;
}) {
  const id = useId();
  const state = courseState(value, catalog, academicYear, requireAdmissionYear);
  const course = matchCourse(catalog, value.course);
  const programs = course ? course.programs : Array.from(new Set(catalog.courses.flatMap((c) => c.programs)));
  const years = admissionYearOptions(catalog, academicYear);
  const set = (patch: Partial<CourseValue>) => onChange({ ...value, ...patch });
  const fieldCls = compact ? plainField : `mt-1.5 ${softField}`; // staff "Edit details" keeps the neutral look
  const hint = "mt-1 text-[11px] font-semibold text-[#C27803]";
  // compact = the coordinator's "Edit details": neutral wording instead of talking to the student

  return (
    <div className={`grid gap-4 ${compact ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-2"}`}>
      <div>
        <label className={labelCls} htmlFor={`${id}-course`}>
          Course
        </label>
        <input
          autoComplete="off"
          className={fieldCls}
          id={`${id}-course`}
          list={`${id}-courses`}
          maxLength={60}
          onChange={(e) => set({ course: e.target.value })}
          placeholder="Type or pick, e.g. B.Tech"
          value={value.course}
        />
        <datalist id={`${id}-courses`}>
          {catalog.courses.map((c) => (
            <option key={c.name} value={c.name} />
          ))}
        </datalist>
        {state.courseIsOther && <p className={hint}>{compact ? "Not in the list – set its length." : "Not in the list – choose its length below. Your coordinator will check it."}</p>}
      </div>

      <div>
        <label className={labelCls} htmlFor={`${id}-program`}>
          Program
        </label>
        <input
          autoComplete="off"
          className={fieldCls}
          id={`${id}-program`}
          list={`${id}-programs`}
          maxLength={60}
          onChange={(e) => set({ program: e.target.value })}
          placeholder={course ? `Type or pick a ${course.name} program` : "Type or pick your program"}
          value={value.program}
        />
        <datalist id={`${id}-programs`}>
          {programs.map((p) => (
            <option key={p} value={p} />
          ))}
        </datalist>
        {state.programIsOther && <p className={hint}>{compact ? "Not in the list." : "Not in the list – your coordinator will check it."}</p>}
        {state.programUnderOtherCourse && course && <p className={hint}>Not listed under {course.name}{compact ? "." : " – your coordinator will check it."}</p>}
      </div>

      {state.courseIsOther && (
        <div>
          <label className={labelCls} htmlFor={`${id}-length`}>
            Course length
          </label>
          <select className={fieldCls} id={`${id}-length`} onChange={(e) => set({ durationYears: Number(e.target.value) })} value={value.durationYears}>
            {Array.from({ length: MAX_DURATION_YEARS - MIN_DURATION_YEARS + 1 }, (_, i) => MIN_DURATION_YEARS + i).map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? "year" : "years"}
              </option>
            ))}
          </select>
        </div>
      )}

      <div>
        <label className={labelCls} htmlFor={`${id}-admission`}>
          {compact ? "Year joined" : "Year you joined"}
        </label>
        <select
          className={fieldCls}
          id={`${id}-admission`}
          onChange={(e) => set({ admissionYear: e.target.value === "" ? "" : Number(e.target.value) })}
          value={value.admissionYear}
        >
          <option value="">{requireAdmissionYear ? "Choose the year" : "Keep the year they gave"}</option>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}–{String((y + 1) % 100).padStart(2, "0")}
            </option>
          ))}
        </select>
      </div>

      <div className={compact ? "sm:col-span-2 lg:col-span-4" : "sm:col-span-2"}>
        <label className="flex cursor-pointer items-center gap-2 text-xs text-[#666D7A]">
          <input checked={value.lateralEntry} className="h-4 w-4 accent-[#F2A65A]" onChange={(e) => set({ lateralEntry: e.target.checked })} type="checkbox" />
          {compact ? "Lateral entry (joined directly in the 2nd year)" : "Lateral entry (I joined directly in the 2nd year)"}
        </label>
        {state.problem ? (
          <p className="mt-1.5 text-xs font-semibold text-rose-600">{state.problem}</p>
        ) : state.yearOfStudy && state.duration ? (
          <p className="mt-1.5 text-xs font-semibold text-emerald-700">
            {compact ? `✓ Year ${state.yearOfStudy} of ${state.duration}.` : `✓ You're in Year ${state.yearOfStudy} of ${state.duration}. This updates by itself every July.`}
          </p>
        ) : null}
      </div>
    </div>
  );
}
