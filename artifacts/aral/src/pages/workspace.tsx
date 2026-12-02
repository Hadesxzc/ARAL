import { useEffect, useMemo, useRef, useState } from "react";
import { keepPreviousData, useMutation, useQuery } from "@tanstack/react-query";
import { ChevronRight, ExternalLink, Search, X } from "lucide-react";
import { api, type Assessment, type CompetencyKind, type UnitGroup } from "@/lib/api";
import { AppShell, Button } from "@/components/site";
import { Drivers, PLAIN, TaskBand, TaskList, WeekBar, points, type DriverRow } from "@/components/exposure";
import { pct } from "@/lib/format";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ copy */

const SCALE = [
  { v: 1, label: "Can't do it yet" },
  { v: 2, label: "Can do it with help" },
  { v: 3, label: "Can do it on my own" },
  { v: 4, label: "Can handle hard or new cases" },
  { v: 5, label: "Can teach others" },
];

const GROUP_TITLE: Record<CompetencyKind, string> = {
  program: "Skills from your program",
  common: "Skills every graduate needs",
  emerging: "Fast-growing skills",
};

const GROUP_NOTE: Record<CompetencyKind, string> = {
  program: "From your program's CHED standards",
  common: "Required in every CHED degree program",
  emerging: "World Economic Forum, 2025 to 2030",
};

function compare(a: number, b: number | null | undefined) {
  if (b == null || Number.isNaN(b)) return null;
  const d = a - b;
  if (Math.abs(d) < 0.03) return "about the same as";
  return d > 0 ? "higher than" : "lower than";
}

/* ------------------------------------------------------------------ helpers */

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

function Step({ n, title, done, children }: { n: number; title: string; done?: boolean; children: React.ReactNode }) {
  return (
    <section className="border-b px-6 py-6">
      <h2 className="mb-3 flex items-center gap-2.5 text-[13px] font-medium text-ink">
        <span className={cn("num flex size-5 items-center justify-center rounded-[5px] text-[11px]",
          done ? "bg-accent text-accent-ink" : "border border-line-strong text-ink-2")}>{n}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

/* ------------------------------------------------------------------ consent */

const CONSENT_KEY = "aral:consent";

function ConsentDialog({ onAgree }: { onAgree: () => void }) {
  const [agreed, setAgreed] = useState(false);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1f1e1d]/40 p-4">
      <div role="dialog" aria-modal="true" aria-labelledby="consent-title"
        className="enter w-full max-w-[34rem] rounded-2xl border bg-card p-6 shadow-[0_24px_64px_rgba(31,30,29,0.18)]">
        <h1 id="consent-title" className="text-[18px] font-medium text-ink">Before you start</h1>
        <div className="mt-4 space-y-3 text-[14px] leading-[1.65] text-ink-2">
          <p>
            ARAL shows how much of your work time goes to tasks that AI tools could speed up, what affects that
            number, and which skills and courses could help. It is a prototype for a thesis at the University of
            Saint Louis Tuguegarao.
          </p>
          <p>
            It takes about 3 to 10 minutes. We don't ask for your name or contact details, and nothing you enter is
            saved. To suggest courses, only your degree, your matched job category, and the skills to work on are sent
            to Google's Gemini service.
          </p>
          <p>
            Your result is not the chance of losing your job. You can stop at any time by closing the page.
          </p>
        </div>
        <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-[10px] border bg-raised p-3.5 text-[14px] text-ink">
          <input type="checkbox" className="mt-0.5 size-4 accent-[var(--color-accent)]" checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)} />
          I understand and agree to take part
        </label>
        <Button className="mt-5 w-full" size="lg" disabled={!agreed} onClick={onAgree}>Start</Button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ inputs */

type Suggestion = { o: UnitGroup; term: string; score: number; fuzzy: boolean };

const normalize = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9& ]/g, " ").replace(/\s+/g, " ").trim();

/** Score one title against the typed text: exact > starts with > a word starts with > contains > every word found. */
function termScore(term: string, q: string) {
  const t = normalize(term);
  if (t === q) return 100;
  if (t.startsWith(q)) return 90;
  const words = t.split(" ");
  if (words.some((w) => w.startsWith(q))) return 80;
  if (q.length >= 3 && t.includes(q)) return 70;
  const parts = q.split(" ");
  if (parts.length > 1 && parts.every((p) => words.some((w) => w.startsWith(p)))) return 60;
  return 0;
}

/** Best-matching name for each job: its PSOC title, a common job title, or a linked O*NET title. */
function matchJobs(jobs: UnitGroup[], q: string): Suggestion[] {
  const out: Suggestion[] = [];
  for (const o of jobs) {
    let best: Suggestion | null = null;
    for (const [term, bonus] of [[o.title, 15], ...o.examples.map((e) => [e, 1] as const), ...o.onet.map((t) => [t, 0] as const)] as const) {
      const s = termScore(term, q);
      if (s && (!best || s + bonus > best.score)) best = { o, term, score: s + bonus, fuzzy: false };
    }
    if (best) out.push(best);
  }
  return out.sort((a, b) => b.score - a.score || a.o.title.localeCompare(b.o.title));
}

/** Highlights the typed text inside a suggestion. */
function Mark({ text, q }: { text: string; q: string }) {
  const i = q ? text.toLowerCase().indexOf(q) : -1;
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <span className="text-accent">{text.slice(i, i + q.length)}</span>
      {text.slice(i + q.length)}
    </>
  );
}

function JobPicker({ value, typed, onPick, onClear }: {
  value: UnitGroup | null; typed: string; onPick: (o: UnitGroup, typed: string) => void; onClear: () => void;
}) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [browsing, setBrowsing] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);

  // The whole job list is small (55 groups), so suggestions are filtered in the browser on
  // every keystroke. The server's fuzzy search adds matches for misspellings.
  const browse = useQuery({ queryKey: ["browse"], queryFn: api.browseOccupations });
  const jobs = useMemo(() => browse.data?.flatMap((m) => m.sub_majors.flatMap((s) => s.unit_groups)) ?? [], [browse.data]);
  const q = normalize(text);
  const fuzzyQ = useDebounced(q, 200);
  const fuzzy = useQuery({ queryKey: ["occ", fuzzyQ], queryFn: () => api.searchOccupations(fuzzyQ), enabled: fuzzyQ.length >= 3 });

  const suggestions = useMemo<Suggestion[]>(() => {
    if (!q) return [...jobs].sort((a, b) => a.title.localeCompare(b.title)).map((o) => ({ o, term: o.title, score: 0, fuzzy: false }));
    const local = matchJobs(jobs, q);
    const seen = new Set(local.map((s) => s.o.code));
    // Close matches only when nothing matches directly, e.g. a misspelled title
    const extra = (local.length === 0 && fuzzyQ === q ? fuzzy.data ?? [] : [])
      .filter((o) => !seen.has(o.code))
      .map((o) => ({ o: jobs.find((j) => j.code === o.code) ?? o, term: o.title, score: 0, fuzzy: true }));
    return [...local, ...extra].slice(0, 8);
  }, [jobs, q, fuzzy.data, fuzzyQ]);

  useEffect(() => setActive(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const choose = (s: Suggestion) => {
    // Keep the common title the user matched (e.g. "bookkeeper"), not half-typed text
    onPick(s.o, s.term === s.o.title || s.fuzzy ? "" : s.term);
    setOpen(false);
    setText("");
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((i) => Math.min(i + 1, suggestions.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Enter" && open && suggestions[active]) { e.preventDefault(); choose(suggestions[active]); }
    else if (e.key === "Escape") setOpen(false);
  };

  if (value) {
    return (
      <div className="flex items-start justify-between gap-3 rounded-[10px] border bg-raised px-3 py-2.5">
        <div className="min-w-0">
          <p className="truncate text-[14px] text-ink">{typed || value.title}</p>
          {typed && <p className="truncate text-[12px] text-ink-3">Counted as: {value.title}</p>}
        </div>
        <button onClick={onClear} aria-label="Change job" className="rounded-md p-1 text-ink-3 hover:bg-card hover:text-ink">
          <X size={16} strokeWidth={1.5} />
        </button>
      </div>
    );
  }
  return (
    <div>
      <div className="relative">
        <Search size={16} strokeWidth={1.5} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-3" />
        <input value={text} placeholder="Your job title, e.g. call center agent"
          role="combobox" aria-expanded={open} aria-controls="job-suggestions" aria-autocomplete="list"
          aria-activedescendant={open && suggestions[active] ? `job-opt-${active}` : undefined}
          onChange={(e) => { setText(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKey}
          className="h-10 w-full rounded-[10px] border border-line-strong bg-raised pr-3 pl-9 text-[14px] text-ink outline-none placeholder:text-ink-3 focus:border-accent" />

        {open && (
          <div className="enter absolute inset-x-0 top-[44px] z-30 overflow-hidden rounded-[10px] border border-line-strong bg-card shadow-[0_12px_32px_rgba(31,30,29,0.12)]">
            <p className="border-b px-3 py-2 text-[12px] text-ink-3">
              {q ? (suggestions.length ? "Matching jobs" : "No match yet") : `All ${jobs.length} jobs`}
            </p>
            <ul id="job-suggestions" ref={listRef} role="listbox" className="max-h-72 overflow-y-auto scroll-thin">
              {suggestions.map((s, i) => (
                <li key={s.o.code} id={`job-opt-${i}`} data-index={i} role="option" aria-selected={i === active}
                  onMouseDown={(e) => { e.preventDefault(); choose(s); }}
                  onMouseEnter={() => setActive(i)}
                  className={cn("cursor-pointer border-b px-3 py-2 last:border-0", i === active && "bg-raised")}>
                  {s.term === s.o.title ? (
                    <span className="block text-[14px] text-ink"><Mark text={s.o.title} q={q} /></span>
                  ) : (
                    <>
                      <span className="block text-[14px] text-ink"><Mark text={s.term} q={q} /></span>
                      <span className="block truncate text-[12px] text-ink-3">Counted as {s.o.title}</span>
                    </>
                  )}
                  {s.term === s.o.title && (
                    <span className="block truncate text-[12px] text-ink-3">
                      {s.fuzzy ? "Close match · " : ""}Includes {s.o.examples.slice(0, 3).join(", ")}
                    </span>
                  )}
                </li>
              ))}
              {q && suggestions.length === 0 && (
                <li className="px-3 py-3 text-[13px] text-ink-2">
                  {fuzzy.isFetching ? "Looking for close matches" : "No job matches that yet. Try a shorter or more common title, or browse the job list."}
                </li>
              )}
            </ul>
          </div>
        )}
      </div>
      <button className="mt-2 text-[13px] text-accent hover:underline" onClick={() => setBrowsing((v) => !v)}>
        {browsing ? "Hide the job list" : "Can't find it? Browse the job list"}
      </button>
      {browsing && <Browse onPick={(o) => onPick(o, "")} />}
    </div>
  );
}

function Browse({ onPick }: { onPick: (o: UnitGroup) => void }) {
  const { data } = useQuery({ queryKey: ["browse"], queryFn: api.browseOccupations });
  const [major, setMajor] = useState<string | null>(null);
  const [sub, setSub] = useState<string | null>(null);
  const m = data?.find((x) => x.code === major);
  const s = m?.sub_majors.find((x) => x.code === sub);
  const row = "flex h-9 w-full items-center justify-between gap-2 rounded-lg px-2.5 text-left text-[13px] text-ink hover:bg-raised";
  return (
    <div className="mt-2 rounded-[10px] border bg-card p-2">
      {(m || s) && (
        <button className="mb-1 px-2.5 text-[12px] text-ink-3 hover:text-ink" onClick={() => (s ? setSub(null) : setMajor(null))}>
          Back to {s ? m!.title : "all job groups"}
        </button>
      )}
      {!m && data?.map((x) => (
        <button key={x.code} className={row} onClick={() => setMajor(x.code)}>{x.title}<ChevronRight size={16} className="text-ink-3" /></button>
      ))}
      {m && !s && m.sub_majors.map((x) => (
        <button key={x.code} className={row} onClick={() => setSub(x.code)}>{x.title}<ChevronRight size={16} className="text-ink-3" /></button>
      ))}
      {s?.unit_groups.map((o) => (
        <button key={o.code} className={cn(row, "h-auto py-2")} onClick={() => onPick(o)}>
          <span><span className="block">{o.title}</span><span className="block text-[12px] text-ink-3">{o.examples.slice(0, 3).join(", ")}</span></span>
        </button>
      ))}
    </div>
  );
}

function SkillRow({ label, statement, value, missing, onRate }: {
  label: string; statement: string | null; value?: number; missing?: boolean; onRate: (v: number) => void;
}) {
  const text = statement && statement !== label ? statement : label;
  return (
    <div className={cn("flex items-center justify-between gap-4 rounded-lg px-2 py-3", missing && "bg-danger-soft")}>
      <div className="min-w-0">
        <p className="text-[13px] leading-[1.4] text-ink">{text}</p>
        {text !== label && <p className="truncate text-[12px] text-ink-3">{label}</p>}
      </div>
      <div role="radiogroup" aria-label={label} className="flex shrink-0 gap-0.5 rounded-lg bg-raised p-0.5">
        {SCALE.map((s) => (
          <button key={s.v} role="radio" aria-checked={value === s.v} title={s.label} onClick={() => onRate(s.v)}
            className={cn("num size-7 rounded-md text-[12px] transition-colors duration-150",
              value === s.v ? "bg-accent text-accent-ink" : "text-ink-3 hover:bg-card hover:text-ink")}>
            {s.v}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ results */

function EmptyResult() {
  return (
    <div className="mx-auto flex max-w-[34rem] flex-col justify-center py-16 lg:min-h-[calc(100vh-64px)] lg:py-0">
      <h2 className="text-[22px] font-medium leading-[1.3] text-ink">
        See how much of your work AI tools could speed up, and what to learn next
      </h2>
      <p className="mt-3 text-[14px] leading-[1.65] text-ink-2">
        Choose your degree and your job to see how work looks in your field. Rate all your skills to get
        your own result.
      </p>
      <div className="mt-8 rounded-2xl border bg-card p-5">
        <p className="text-[13px] text-ink-2">Every task in a job falls into one of three groups</p>
        <ul className="mt-4 space-y-3">
          {(["E1", "E2", "E0"] as const).map((e) => (
            <li key={e} className="grid grid-cols-[120px_1fr] gap-3 text-[13px]">
              <TaskBand level={e} />
              <span className="text-ink-2">{PLAIN[e].long}</span>
            </li>
          ))}
        </ul>
        <p className="mt-5 border-t pt-4 text-[13px] leading-[1.6] text-ink-3">
          Your result is the share of your work time spent on tasks AI could speed up. "AI can help" tasks count
          half. The task groups come from Eloundou et al. (2024); the hours come from Filipino graduates.
        </p>
      </div>
    </div>
  );
}

function driverRows(a: Assessment): DriverRow[] {
  const ex = a.explanation;
  const shown = ex.competencies.slice(0, 5);
  const rest = ex.competencies.slice(5).reduce((s, c) => s + c.shap, 0) + ex.not_applicable_items;
  return [
    { label: "Your job", detail: a.occupation.title, value: ex.occupation, strong: true },
    { label: "Your degree", detail: a.program.name, value: ex.program, strong: true },
    ...shown.map((c) => ({ label: c.label, detail: `You rated it ${c.rating} of 5`, value: c.shap })),
    { label: `Your other ${ex.competencies.length - shown.length} skills combined`, value: rest },
  ];
}

function Panel({ title, note, children, className }: { title: string; note?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("rounded-2xl border bg-card p-5 sm:p-6", className)}>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-[15px] font-medium text-ink">{title}</h2>
        {note && <span className="text-[12px] text-ink-3">{note}</span>}
      </div>
      {children}
    </section>
  );
}

function Courses({ result, ready, missing, stale, loading, error, onRun }: {
  result: Assessment | null; ready: boolean; missing: number; stale: boolean; loading: boolean; error: string | null; onRun: () => void;
}) {
  return (
    <Panel title="Recommended courses" note="Free or low-cost online courses for the skills above">
      {!result && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-dashed p-5">
          <p className="max-w-[32rem] text-[14px] text-ink-2">
            {ready
              ? "Your skill ratings are complete. Get the courses picked for the skills you should work on."
              : `Rate all your skills first. ${missing} left.`}
          </p>
          <Button disabled={!ready || loading} onClick={onRun}>{loading ? "Finding courses" : "Get my courses"}</Button>
        </div>
      )}
      {error && <p className="mt-3 text-[13px] text-danger">{error}</p>}
      {result && (
        <>
          {stale && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-raised px-4 py-3 text-[13px] text-ink-2">
              You changed your answers since these were picked.
              <Button size="sm" variant="secondary" disabled={!ready || loading} onClick={onRun}>{loading ? "Updating" : "Update courses"}</Button>
            </div>
          )}
          {result.recommendations.length === 0 ? (
            <p className="text-[14px] text-ink-2">
              You have no skills to work on from our list, so there are no courses to suggest. Keep it up.
            </p>
          ) : (
            <ol className="space-y-6">
              {result.recommendations.map((r, i) => {
                const gap = result.gaps.find((g) => g.id === r.gap_id);
                return (
                  <li key={r.gap_id}>
                    <p className="mb-2 text-[13px] text-ink-2">
                      <span className="num mr-2 text-ink-3">{i + 1}</span>For <span className="text-ink">{gap?.label}</span>
                    </p>
                    <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                      {r.courses.map((c) => (
                        <li key={c.id}>
                          <a href={c.url} target="_blank" rel="noreferrer"
                            className="group flex h-full flex-col rounded-xl border bg-raised p-4 transition-colors duration-150 hover:border-line-strong">
                            <span className="flex items-start justify-between gap-3">
                              <span className="text-[14px] leading-[1.4] text-ink group-hover:text-accent">{c.title}</span>
                              <ExternalLink size={16} strokeWidth={1.5} className="mt-0.5 shrink-0 text-ink-3 group-hover:text-accent" />
                            </span>
                            <span className="mt-1 text-[12px] text-ink-3">{c.provider} · {c.cost}</span>
                            {c.reason && <span className="mt-3 text-[13px] leading-[1.5] text-ink-2">{c.reason}</span>}
                            {!c.curated && <span className="mt-3 text-[12px] text-ink-3">Opens a search on the site. Not yet reviewed by the team.</span>}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </li>
                );
              })}
            </ol>
          )}
          <p className="mt-6 text-[12px] text-ink-3">
            {result.recommendations.some((r) => r.source === "gemini")
              ? "Picked by Gemini from ARAL's course list."
              : "From ARAL's course list. AI course matching is off in this prototype."}
          </p>
        </>
      )}
    </Panel>
  );
}

function Pending({ rated, total, hasJob }: { rated: number; total: number; hasJob: boolean }) {
  const left = total - rated;
  const steps = [
    { done: true, text: "Choose your degree" },
    { done: hasJob, text: "Choose your job" },
    { done: total > 0 && left === 0, text: total ? `Rate your skills (${rated} of ${total})` : "Rate your skills" },
  ];
  return (
    <div className="mx-auto flex max-w-[34rem] flex-col justify-center py-16 lg:min-h-[calc(100vh-64px)] lg:py-0">
      <section className="enter rounded-2xl border bg-card p-6">
        <h2 className="text-[20px] leading-[1.35] font-medium text-ink">
          {!hasJob ? "Choose your job to continue" : `Rate ${left} more ${left === 1 ? "skill" : "skills"} to see your result`}
        </h2>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-raised" role="progressbar"
          aria-valuemin={0} aria-valuemax={total} aria-valuenow={rated} aria-label="Skills rated">
          <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${total ? (rated / total) * 100 : 0}%` }} />
        </div>
        <ul className="mt-5 space-y-2.5">
          {steps.map((s) => (
            <li key={s.text} className="flex items-center gap-2.5 text-[13px]">
              <span className={cn("size-2 rounded-full", s.done ? "bg-accent" : "border border-line-strong")} />
              <span className={s.done ? "text-ink-3 line-through" : "text-ink"}>{s.text}</span>
            </li>
          ))}
        </ul>
        <p className="mt-5 border-t pt-4 text-[13px] leading-[1.6] text-ink-2">
          When you're done you'll see how much of your work time AI tools could speed up, what affected that number,
          which skills to work on, and courses for them.
        </p>
      </section>
    </div>
  );
}

function Results({ a, typed, courses }: { a: Assessment; typed: string; courses: React.ReactNode }) {
  const prof = a.occupation_profile;
  const jobName = typed || a.occupation.title;
  const vsJob = compare(a.score, prof.mean_score);

  return (
    <div className="space-y-4">
      {/* Result */}
      <section className="enter rounded-2xl border bg-card p-5 sm:p-6">
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:gap-10">
          <div>
            <p className="text-[13px] text-ink-2">Your result</p>
            <p className="font-display mt-2 text-[72px] leading-none font-semibold tracking-[-0.02em] text-accent tabular-nums">{pct(a.score)}</p>
            <p className="mt-4 text-[16px] leading-[1.5] text-ink">
              of your work time is likely spent on tasks that AI tools could speed up.
            </p>
            <p className="mt-3 text-[13px] leading-[1.6] text-ink-2">
              This does not mean you will lose your job. It shows how much of your work may change as AI tools spread.
            </p>
          </div>
          <dl className="grid content-start gap-3 sm:grid-cols-2 xl:grid-cols-1">
            <div className="rounded-xl border bg-raised p-4">
              <dt className="text-[12px] text-ink-3">Others in this job</dt>
              <dd className="num mt-1 text-[22px] text-ink">{pct(prof.mean_score)}</dd>
              <dd className="mt-1 text-[12px] text-ink-2">
                {vsJob ? `You are ${vsJob} the ${prof.n_respondents} graduates in this job` : "Not enough graduates in this job yet"}
              </dd>
            </div>
            <div className="rounded-xl border bg-raised p-4">
              <dt className="text-[12px] text-ink-3">{a.program.name} graduates, all jobs</dt>
              <dd className="num mt-1 text-[22px] text-ink">{pct(a.comparison.program_mean)}</dd>
              <dd className="mt-1 text-[12px] text-ink-2">
                For context only. Most of them work in other jobs, so this is not your comparison. Your result is
                driven by your job.
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Week */}
      <Panel title={`Where the work time goes for ${jobName}`}
        note={prof.localized ? `Based on ${prof.n_respondents} Filipino graduates in this job` : "Not enough graduates yet to show hours"}>
        {prof.localized ? (
          <>
            <WeekBar tasks={prof.tasks.map((t) => ({ ...t, share: t.share ?? 0 }))} />
            <details className="group mt-5">
              <summary className="cursor-pointer list-none text-[13px] text-accent hover:underline">
                <span className="group-open:hidden">Show all {prof.tasks.length} tasks</span>
                <span className="hidden group-open:inline">Hide tasks</span>
              </summary>
              <div className="mt-3"><TaskList tasks={prof.tasks} /></div>
            </details>
          </>
        ) : (
          <TaskList tasks={prof.tasks} />
        )}
      </Panel>

      {/* Drivers */}
      <Panel title="What raised or lowered your result" note="In percentage points">
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] xl:gap-10">
          <Drivers base={a.explanation.base_value} rows={driverRows(a)} total={a.score} />
          <div className="space-y-3 text-[13px] leading-[1.65] text-ink-2">
            <p>
              We start from the average graduate in our data and add what is different about you. Your job usually
              matters most, because it decides which tasks fill your working hours.
            </p>
            <p>
              <span className="text-ink">Your degree</span> is a small adjustment: people with your degree may do this
              job a bit differently, for example taking on more technical tasks.
              {a.notes.program_evidence === "weak" && " In our data it adds little once your job is known."}
            </p>
            <p>
              <span className="text-ink">Orange bars</span> pushed your result up. <span className="text-ink">Grey bars</span> pulled it down.
              A skill that pulls your result down is one we see more often among graduates whose work is less exposed. It
              doesn't prove that learning it will change your result.
            </p>
            {a.notes.competency_evidence === "weak" && (
              <p className="text-ink">Skills add only a little to how well we can estimate results, so read the skill rows with care.</p>
            )}
          </div>
        </div>
      </Panel>

      {/* Skills to work on */}
      <Panel title="Skills to work on" note="Skills you rated 2 or lower that are linked with less exposed work">
        {a.gaps.length === 0 ? (
          <p className="text-[14px] text-ink-2">None right now. You rated every skill on our list 3 or higher.</p>
        ) : (
          <ol className="divide-y divide-line">
            {a.gaps.map((g, i) => (
              <li key={g.id} className="grid gap-2 py-3 sm:grid-cols-[24px_minmax(0,1fr)_auto] sm:items-baseline sm:gap-4">
                <span className="num text-[13px] text-ink-3">{i + 1}</span>
                <div className="min-w-0">
                  <p className="text-[14px] text-ink">{g.label}</p>
                  <p className="mt-0.5 text-[12px] text-ink-3">
                    You rated it {g.rating} of 5 · {g.kind === "emerging" ? "Not yet in your program's CHED standards" : g.kind === "common" ? "Required in every CHED program" : "Part of your program's CHED standards"}
                  </p>
                </div>
                <p className="text-[12px] text-ink-2 sm:text-right">
                  Graduates strong in this skill<br className="hidden sm:inline" /> score <span className="num text-ink">{points(-g.impact).replace("−", "")}</span> lower here
                </p>
              </li>
            ))}
          </ol>
        )}
      </Panel>

      {courses}
    </div>
  );
}

/* ------------------------------------------------------------------ page */

export default function Workspace() {
  const [consented, setConsented] = useState(() => {
    try { return sessionStorage.getItem(CONSENT_KEY) === "1"; } catch { return false; }
  });
  const [programId, setProgramId] = useState<string>("");
  const [job, setJob] = useState<UnitGroup | null>(null);
  const [typed, setTyped] = useState("");
  const [ratings, setRatings] = useState<Record<string, number>>({});
  const [showMissing, setShowMissing] = useState(false);
  const [final, setFinal] = useState<{ result: Assessment; key: string } | null>(null);
  const resultsTop = useRef<HTMLDivElement>(null);

  const programs = useQuery({ queryKey: ["programs"], queryFn: api.programs });
  const checklist = useQuery({ queryKey: ["checklist", programId], queryFn: () => api.checklist(programId), enabled: !!programId });
  const items = useMemo(() => checklist.data?.sections.flatMap((s) => s.items) ?? [], [checklist.data]);
  const rated = items.filter((i) => ratings[i.id]).length;
  const complete = items.length > 0 && rated === items.length;

  const debouncedRatings = useDebounced(ratings, 250);
  const previewKey = JSON.stringify([programId, job?.code, debouncedRatings]);
  const preview = useQuery({
    queryKey: ["preview", previewKey],
    queryFn: () => api.preview({ program_id: programId, psoc_code: job!.code, ratings: debouncedRatings }),
    enabled: consented && !!programId && !!job && complete,
    placeholderData: keepPreviousData,
  });

  const currentKey = JSON.stringify([programId, job?.code, ratings]);
  const assess = useMutation({
    mutationFn: () => api.assess({ program_id: programId, psoc_code: job!.code, ratings }),
    onSuccess: (r) => setFinal({ result: r, key: currentKey }),
  });

  // The complete assessment (with courses) replaces the preview while the answers match it.
  const shown = final && final.key === currentKey ? final.result : preview.data;

  const groups = useMemo(() => {
    const m = new Map<string, { id: string; name: string }[]>();
    for (const p of programs.data ?? []) m.set(p.discipline_group, [...(m.get(p.discipline_group) ?? []), p]);
    return [...m.entries()];
  }, [programs.data]);

  const onProgram = (id: string) => {
    setProgramId(id);
    setRatings({});
    setFinal(null);
  };

  const runCourses = () => {
    if (!complete) {
      setShowMissing(true);
      return;
    }
    assess.mutate();
  };

  return (
    <AppShell>
      {!consented && <ConsentDialog onAgree={() => { try { sessionStorage.setItem(CONSENT_KEY, "1"); } catch { /* fine */ } setConsented(true); }} />}

      <div className="lg:grid lg:grid-cols-[460px_minmax(0,1fr)] xl:grid-cols-[520px_minmax(0,1fr)]">
        {/* Inputs */}
        <aside className="border-b lg:sticky lg:top-16 lg:h-[calc(100vh-4rem)] lg:overflow-y-auto lg:border-r lg:border-b-0 scroll-thin">
          <h1 className="sr-only">Assessment</h1>

          <Step n={1} title="Your degree" done={!!programId}>
            <select value={programId} onChange={(e) => onProgram(e.target.value)}
              className="h-10 w-full rounded-[10px] border border-line-strong bg-raised px-3 text-[14px] text-ink outline-none focus:border-accent">
              <option value="" disabled>Choose your degree program</option>
              {groups.map(([g, list]) => (
                <optgroup key={g} label={g}>
                  {list.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </optgroup>
              ))}
            </select>
            {programs.isError && <p className="mt-2 text-[13px] text-danger">Can't reach the ARAL server. Start the backend and reload.</p>}
          </Step>

          <Step n={2} title="Your current or most recent job" done={!!job}>
            <JobPicker value={job} typed={typed}
              onPick={(o, t) => { setJob(o); setTyped(t); setFinal(null); }}
              onClear={() => { setJob(null); setTyped(""); setFinal(null); }} />
          </Step>

          <Step n={3} title="Rate your skills" done={complete}>
            {!programId ? (
              <p className="text-[13px] text-ink-3">Choose your degree first. Your skill list depends on it.</p>
            ) : (
              <>
                <p className="text-[13px] leading-[1.6] text-ink-2">How well can you do each of these today?</p>
                <dl className="mt-3 grid grid-cols-1 gap-1 rounded-[10px] bg-raised p-3 text-[12px]">
                  {SCALE.map((s) => (
                    <div key={s.v} className="flex gap-2"><dt className="num w-3 text-ink">{s.v}</dt><dd className="text-ink-2">{s.label}</dd></div>
                  ))}
                </dl>
                {checklist.data?.sections.map((sec) => (
                  <div key={sec.kind} className="mt-5">
                    <h3 className="text-[13px] text-ink">{GROUP_TITLE[sec.kind]}</h3>
                    <p className="mb-1 text-[12px] text-ink-3">{GROUP_NOTE[sec.kind]}</p>
                    <div className="-mx-2">
                      {sec.items.map((it) => (
                        <SkillRow key={it.id} label={it.label} statement={it.statement} value={ratings[it.id]}
                          missing={showMissing && !ratings[it.id]}
                          onRate={(v) => setRatings((r) => ({ ...r, [it.id]: v }))} />
                      ))}
                    </div>
                  </div>
                ))}
              </>
            )}
          </Step>

          {programId && (
            <div className="sticky bottom-0 flex items-center justify-between gap-3 border-t bg-page/95 px-6 py-3 backdrop-blur-sm">
              <span className="num text-[12px] text-ink-3">{rated} of {items.length} skills rated</span>
              <Button size="sm" disabled={!job || assess.isPending}
                onClick={() => { runCourses(); resultsTop.current?.scrollIntoView({ behavior: "smooth" }); }}>
                Get my courses
              </Button>
            </div>
          )}
        </aside>

        {/* Results */}
        <main ref={resultsTop} className="min-w-0 scroll-mt-14 px-4 py-4 sm:px-6 sm:py-6">
          {programId && !complete ? (
            <Pending rated={rated} total={items.length} hasJob={!!job} />
          ) : !shown ? (
            preview.isFetching ? <p className="py-24 text-center text-[13px] text-ink-3">Working out your result</p> : <EmptyResult />
          ) : (
            <Results a={shown} typed={typed}
              courses={
                <Courses result={final?.result ?? null} ready={complete && !!job} missing={items.length - rated}
                  stale={!!final && final.key !== currentKey} loading={assess.isPending}
                  error={assess.isError ? (assess.error as Error).message : null} onRun={runCourses} />
              } />
          )}
        </main>
      </div>
    </AppShell>
  );
}
