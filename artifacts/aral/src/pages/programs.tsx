import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { AppShell } from "@/components/site";
import { pct } from "@/lib/format";
import { cn } from "@/lib/utils";

const FLAG_TEXT: Record<string, string> = {
  "not in CMO": "Not in the CHED standards",
  "rated low on average": "Graduates rate themselves low",
};

function ProgramDetail({ id }: { id: string }) {
  const { data } = useQuery({ queryKey: ["program", id], queryFn: () => api.programSummary(id) });
  if (!data) return <p className="p-6 text-[13px] text-ink-3">Loading</p>;
  const maxN = Math.max(1, ...data.occupations.map((o) => o.n));
  return (
    <div className="enter space-y-4 p-4 sm:p-6" key={id}>
      <div>
        <p className="text-[12px] text-ink-3">{data.discipline_group}</p>
        <h2 className="mt-1 text-[20px] font-medium text-ink">{data.name}</h2>
      </div>

      <dl className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border bg-card p-4">
          <dt className="text-[12px] text-ink-3">Average result</dt>
          <dd className="num mt-1 text-[26px] text-accent">{pct(data.mean_score)}</dd>
          <dd className="mt-1 text-[12px] text-ink-2">Share of work time AI could speed up</dd>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <dt className="text-[12px] text-ink-3">Graduates in the data</dt>
          <dd className="num mt-1 text-[26px] text-ink">{data.n}</dd>
          <dd className="mt-1 text-[12px] text-ink-2">Finished 2021 to 2025</dd>
        </div>
        <div className="rounded-xl border bg-card p-4">
          <dt className="text-[12px] text-ink-3">Skills on the checklist</dt>
          <dd className="num mt-1 text-[26px] text-ink">
            {data.checklist_counts.program + data.checklist_counts.common + data.checklist_counts.emerging}
          </dd>
          <dd className="mt-1 text-[12px] text-ink-2">
            {data.checklist_counts.program} program, {data.checklist_counts.common} common, {data.checklist_counts.emerging} fast-growing
          </dd>
        </div>
      </dl>

      <section className="rounded-2xl border bg-card p-5">
        <h3 className="text-[15px] font-medium text-ink">Where these graduates work</h3>
        <p className="mt-1 mb-4 text-[12px] text-ink-3">Jobs with at least 5 graduates, and each job's average result</p>
        <ul className="space-y-3">
          {data.occupations.map((o) => (
            <li key={o.code} className="grid grid-cols-[minmax(0,1fr)_56px] items-center gap-4">
              <div className="min-w-0">
                <div className="flex justify-between gap-3 text-[13px]">
                  <span className="truncate text-ink">{o.title}</span>
                  <span className="num shrink-0 text-ink-2">{o.n} graduates</span>
                </div>
                <div className="mt-1.5 h-1.5 rounded-[2px] bg-raised">
                  <div className="h-full rounded-[2px] bg-ink-3" style={{ width: `${(o.n / maxN) * 100}%` }} />
                </div>
              </div>
              <span className="num text-right text-[13px] text-ink">{pct(o.mean_score)}</span>
            </li>
          ))}
        </ul>
        {data.other_occupations_n > 0 && (
          <p className="mt-4 text-[12px] text-ink-3">{data.other_occupations_n} graduates in jobs with fewer than 5 people are not listed.</p>
        )}
      </section>

      <section className="rounded-2xl border bg-card p-5">
        <h3 className="text-[15px] font-medium text-ink">Skills to strengthen in the curriculum</h3>
        <p className="mt-1 mb-4 max-w-[44rem] text-[12px] leading-[1.6] text-ink-3">
          Skills linked with less AI-exposed work that are missing from this program's CHED standards, or that its
          graduates rate below 3 on average. A flag marks where the standards and the data disagree. It doesn't show
          that a skill is missing from classes.
        </p>
        {data.curriculum_flags.length === 0 ? (
          <p className="text-[13px] text-ink-2">No flags for this program.</p>
        ) : (
          <ul className="divide-y divide-line">
            {data.curriculum_flags.map((f) => (
              <li key={f.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2.5 text-[13px]">
                <span className="text-ink">{f.label}</span>
                <span className="flex flex-wrap gap-2">
                  {f.reasons.map((r) => (
                    <span key={r} className="rounded-md bg-raised px-2 py-0.5 text-[12px] text-ink-2">{FLAG_TEXT[r] ?? r}</span>
                  ))}
                  <span className="num text-[12px] text-ink-3">avg {f.mean_rating.toFixed(2)} of 5</span>
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 text-[12px] text-ink-3">CHED standard on file: {data.cmo_reference} (to be verified)</p>
      </section>
    </div>
  );
}

export default function Programs() {
  const { data } = useQuery({ queryKey: ["program-stats"], queryFn: api.programStats });
  const [selected, setSelected] = useState<string | null>(null);
  const sorted = useMemo(() => [...(data ?? [])].sort((a, b) => (b.mean_score ?? 0) - (a.mean_score ?? 0)), [data]);
  const current = selected ?? sorted[0]?.id ?? null;
  const max = Math.max(0.01, ...sorted.map((p) => p.mean_score ?? 0));

  return (
    <AppShell>
      <div className="lg:grid lg:grid-cols-[340px_minmax(0,1fr)]">
        <aside className="border-b lg:sticky lg:top-16 lg:h-[calc(100vh-4rem)] lg:overflow-y-auto lg:border-r lg:border-b-0 scroll-thin">
          <div className="flex h-14 items-center border-b px-5">
            <h1 className="text-[15px] font-medium text-ink">Programs</h1>
          </div>
          <p className="px-5 pt-4 pb-2 text-[12px] text-ink-3">Average result by degree program, highest first</p>
          <ul className="px-3 pb-4">
            {sorted.map((p) => (
              <li key={p.id}>
                <button onClick={() => setSelected(p.id)}
                  className={cn("w-full rounded-lg px-2.5 py-2 text-left transition-colors duration-150",
                    current === p.id ? "bg-raised" : "hover:bg-card")}>
                  <span className="flex justify-between gap-3 text-[13px]">
                    <span className="truncate text-ink">{p.name}</span>
                    <span className="num text-ink-2">{pct(p.mean_score)}</span>
                  </span>
                  <span className="mt-1.5 block h-1 rounded-[2px] bg-raised">
                    <span className={cn("block h-full rounded-[2px]", current === p.id ? "bg-accent" : "bg-ink-3")}
                      style={{ width: `${((p.mean_score ?? 0) / max) * 100}%` }} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </aside>
        <main className="min-w-0">{current && <ProgramDetail id={current} />}</main>
      </div>
    </AppShell>
  );
}
