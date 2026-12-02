// Typed client for the ARAL FastAPI backend (backend/aral/api.py).
// The schema is also served live by FastAPI at /docs.

export type Exposure = "E0" | "E1" | "E2";
export type CompetencyKind = "program" | "common" | "emerging";

export interface Program {
  id: string;
  name: string;
  discipline_group: string;
}

export interface ChecklistItem {
  id: string;
  label: string;
  statement: string | null;
}

export interface Checklist {
  program: Program & { cmo_reference: string };
  sections: { kind: CompetencyKind; items: ChecklistItem[] }[];
}

export interface UnitGroup {
  code: string;
  title: string;
  sub_major: { code: string; title: string };
  major: { code: string; title: string };
  examples: string[];
  onet: string[];
  match?: number;
}

export interface MajorGroup {
  code: string;
  title: string;
  sub_majors: { code: string; title: string; unit_groups: UnitGroup[] }[];
}

export interface Course {
  id: string;
  title: string;
  provider: string;
  url: string;
  cost: string;
  curated: boolean;
  reason: string | null;
}

export interface JobSummary {
  code: string;
  title: string;
  sub_major: { code: string; title: string };
  major: { code: string; title: string };
  n: number;
  localized_score: number | null;
  eloundou_published: number;
  localized: boolean;
  mix: Record<Exposure, number>;
  n_tasks: number;
}

export interface JobDetail {
  code: string;
  title: string;
  sub_major: { code: string; title: string };
  major: { code: string; title: string };
  examples: string[];
  onet: { code: string; title: string }[];
  profile: Assessment["occupation_profile"];
  mix: Record<Exposure, number>;
}

export interface ProgramStat {
  id: string;
  name: string;
  discipline_group: string;
  n: number;
  mean_score: number | null;
}

export interface ProgramSummary extends ProgramStat {
  cmo_reference: string;
  cmo_reference_verified: boolean;
  occupations: { code: string; title: string; n: number; mean_score: number }[];
  other_occupations_n: number;
  checklist_counts: Record<CompetencyKind, number>;
  curriculum_flags: { id: string; label: string; kind: CompetencyKind; mean_rating: number; rho: number; reasons: string[] }[];
}

export interface Assessment {
  preview?: boolean;
  assumed?: string[];
  program: { id: string; name: string };
  occupation: { code: string; title: string; sub_major: { code: string; title: string } };
  score: number;
  explanation: {
    base_value: number;
    program: number;
    occupation: number;
    competencies: {
      id: string;
      label: string;
      kind: CompetencyKind;
      rating: number;
      shap: number;
      lower_exposure: boolean;
    }[];
    not_applicable_items: number;
    model: string;
  };
  gaps: {
    id: string;
    label: string;
    statement: string | null;
    kind: CompetencyKind;
    in_cmo: boolean;
    rating: number;
    impact: number;
  }[];
  recommendations: { gap_id: string; source: "gemini" | "fallback"; courses: Course[] }[];
  occupation_profile: {
    n_respondents: number;
    mean_score: number | null;
    localized: boolean;
    encoded_as: string;
    eloundou_published: number;
    tasks: { id: number; text: string; exposure: Exposure; share: number | null }[];
  };
  comparison: { program_mean: number };
  notes: { simulated_data: boolean; competency_evidence: "weak" | "supported"; program_evidence: "weak" | "supported" };
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (typeof body.detail === "string") detail = body.detail;
    } catch {
      /* keep the status message */
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export const api = {
  programs: () => request<Program[]>("/programs"),
  checklist: (programId: string) => request<Checklist>(`/programs/${encodeURIComponent(programId)}/checklist`),
  searchOccupations: (q: string) => request<UnitGroup[]>(`/occupations/search?q=${encodeURIComponent(q)}`),
  browseOccupations: () => request<MajorGroup[]>("/occupations/browse"),
  assess: (body: { program_id: string; psoc_code: string; ratings: Record<string, number> }) =>
    request<Assessment>("/assessments", { method: "POST", body: JSON.stringify(body) }),
  preview: (body: { program_id: string; psoc_code: string; ratings: Record<string, number> }) =>
    request<Assessment>("/preview", { method: "POST", body: JSON.stringify(body) }),
  jobs: () => request<JobSummary[]>("/occupations"),
  job: (code: string) => request<JobDetail>(`/occupations/${encodeURIComponent(code)}`),
  programStats: () => request<ProgramStat[]>("/program-stats"),
  programSummary: (id: string) => request<ProgramSummary>(`/programs/${encodeURIComponent(id)}/summary`),
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  report: () => request<any>("/model/report"),
};

// The result lives only in this browser tab. The backend keeps nothing.
const KEY = "aral:last-assessment";
export const resultStore = {
  save(a: Assessment) {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(a));
    } catch {
      /* storage unavailable: the results page will ask to start over */
    }
  },
  load(): Assessment | null {
    try {
      const raw = sessionStorage.getItem(KEY);
      return raw ? (JSON.parse(raw) as Assessment) : null;
    } catch {
      return null;
    }
  },
};
