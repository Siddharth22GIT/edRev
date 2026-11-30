// Sign-up details (docs/modules/signup-details.md): the course → program list an Administrator edits on /settings,
// and the year-of-study rules. Shared by the web form, the API and the hourly checks.

export interface CatalogCourse {
  /** Degree name as shown, e.g. "B.Tech". */
  name: string;
  /** Course length in years (1–6). */
  durationYears: number;
  /** Programs (branches) offered under this course. */
  programs: string[];
}

export interface SignupCatalog {
  courses: CatalogCourse[];
}

/** Used when Settings has no list yet: the earlier fixed lists, grouped by course. */
export const DEFAULT_SIGNUP_CATALOG: SignupCatalog = {
  courses: [
    { name: "B.Tech", durationYears: 4, programs: ["Computer Science and Engineering", "Electronics and Communication", "Mechanical Engineering", "Data Analytics"] },
    { name: "BCA", durationYears: 3, programs: ["Computer Applications", "Data Analytics"] },
    { name: "B.Des", durationYears: 4, programs: ["Product Design", "Communication Design"] },
    { name: "BBA", durationYears: 3, programs: ["Business Administration", "Content Strategy"] },
    { name: "B.Com", durationYears: 3, programs: ["Commerce", "Business Administration"] },
    { name: "MBA", durationYears: 2, programs: ["Business Administration", "Data Analytics"] },
    { name: "MCA", durationYears: 2, programs: ["Computer Applications", "Data Analytics"] },
    { name: "M.Tech", durationYears: 2, programs: ["Computer Science and Engineering", "Electronics and Communication", "Mechanical Engineering"] },
  ],
};

/** The academic year starts on 1 July (month 7) in the institution's timezone. */
export const ACADEMIC_YEAR_START_MONTH = 7;
/** A course that ended more than this many years ago can't sign up (SD-07). */
export const ADMISSION_GRACE_YEARS = 2;
export const MIN_DURATION_YEARS = 1;
export const MAX_DURATION_YEARS = 6;
export const MAX_CATALOG_COURSES = 40;
export const MAX_PROGRAMS_PER_COURSE = 40;
/** Typed-in course or program names (SD-05): 2–60 characters. */
export const CATALOG_NAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 .&()'\/,+-]{1,59}$/;

/** Trims and collapses inner spaces ("  Data   Analytics " → "Data Analytics"). */
export function tidyName(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

const key = (value: string) => tidyName(value).toLowerCase();

/** The academic year a date (YYYY-MM-DD, institution timezone) falls in: 2026-11-30 → 2026, 2027-03-01 → 2026. */
export function academicYearOf(ymd: string): number {
  const [y, m] = ymd.split("-").map(Number);
  return m >= ACADEMIC_YEAR_START_MONTH ? y : y - 1;
}

export interface YearOfStudyInput {
  admissionYear: number;
  durationYears: number;
  lateralEntry?: boolean;
}

/** Year of study for an admission year (SD-08, SD-09): at least 1, at most the course length. */
export function yearOfStudy(input: YearOfStudyInput, academicYear: number): number {
  const raw = academicYear - input.admissionYear + 1 + (input.lateralEntry ? 1 : 0);
  return Math.min(Math.max(raw, 1), input.durationYears);
}

/** Why an admission year can't be used (SD-06, SD-07), or null when it's fine. */
export function admissionYearProblem(input: YearOfStudyInput, academicYear: number): string | null {
  if (!Number.isInteger(input.admissionYear) || input.admissionYear < 1990) return "Please choose the year you joined your course.";
  if (input.admissionYear > academicYear) return "Admission year can't be in the future.";
  const raw = academicYear - input.admissionYear + 1 + (input.lateralEntry ? 1 : 0);
  if (raw > input.durationYears + ADMISSION_GRACE_YEARS) {
    return "With this admission year your course appears to have finished. Please contact your cell coordinator.";
  }
  return null;
}

/** Admission years offered in the form: newest first, covering the longest course plus the grace years. */
export function admissionYearOptions(catalog: SignupCatalog, academicYear: number): number[] {
  const longest = Math.max(MAX_DURATION_YEARS, ...catalog.courses.map((c) => c.durationYears));
  return Array.from({ length: longest + ADMISSION_GRACE_YEARS }, (_, i) => academicYear - i);
}

/** The catalog course matching a typed or chosen name (SD-04), or null. */
export function matchCourse(catalog: SignupCatalog, name: string): CatalogCourse | null {
  const k = key(name);
  return catalog.courses.find((c) => key(c.name) === k) ?? null;
}

/** The catalog spelling of a program, preferring the chosen course's list (SD-03 / SD-04). */
export function matchProgram(catalog: SignupCatalog, name: string, course?: CatalogCourse | null): { name: string; underCourse: boolean } | null {
  const k = key(name);
  const inCourse = course?.programs.find((p) => key(p) === k);
  if (inCourse) return { name: inCourse, underCourse: true };
  for (const c of catalog.courses) {
    const found = c.programs.find((p) => key(p) === k);
    if (found) return { name: found, underCourse: false };
  }
  return null;
}

/** Problems that stop a catalog from being saved (SD-15). Returns the tidied catalog when there are none. */
export function catalogProblems(input: unknown): { problems: string[]; catalog?: SignupCatalog } {
  const problems: string[] = [];
  const raw = (input as SignupCatalog | undefined)?.courses;
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > MAX_CATALOG_COURSES) {
    return { problems: [`The list needs 1 to ${MAX_CATALOG_COURSES} courses.`] };
  }
  const seen = new Set<string>();
  const courses: CatalogCourse[] = [];
  for (const c of raw) {
    const name = typeof c?.name === "string" ? tidyName(c.name) : "";
    if (!CATALOG_NAME_PATTERN.test(name)) { problems.push(`Course name "${name || "(empty)"}" must be 2–60 letters or digits.`); continue; }
    if (seen.has(key(name))) { problems.push(`Course "${name}" is listed twice.`); continue; }
    seen.add(key(name));
    const durationYears = Number(c?.durationYears);
    if (!Number.isInteger(durationYears) || durationYears < MIN_DURATION_YEARS || durationYears > MAX_DURATION_YEARS) {
      problems.push(`${name}: length must be ${MIN_DURATION_YEARS} to ${MAX_DURATION_YEARS} years.`);
    }
    const programs: string[] = [];
    const seenPrograms = new Set<string>();
    const rawPrograms = Array.isArray(c?.programs) ? c.programs : [];
    for (const p of rawPrograms) {
      const program = typeof p === "string" ? tidyName(p) : "";
      if (!CATALOG_NAME_PATTERN.test(program)) { problems.push(`${name}: program "${program || "(empty)"}" must be 2–60 letters or digits.`); continue; }
      if (seenPrograms.has(key(program))) continue; // duplicates are simply dropped
      seenPrograms.add(key(program));
      programs.push(program);
    }
    if (programs.length < 1 || programs.length > MAX_PROGRAMS_PER_COURSE) problems.push(`${name}: needs 1 to ${MAX_PROGRAMS_PER_COURSE} programs.`);
    courses.push({ name, durationYears, programs });
  }
  return problems.length ? { problems } : { problems, catalog: { courses } };
}

/** The list in use: the saved one, or the default. */
export function effectiveCatalog(saved?: SignupCatalog | null): SignupCatalog {
  return saved?.courses?.length ? saved : DEFAULT_SIGNUP_CATALOG;
}
