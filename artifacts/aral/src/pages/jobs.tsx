import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Search } from "lucide-react";
import { api, type JobSummary } from "@/lib/api";
import { AppShell } from "@/components/site";
import { MixBar, TaskBand, TaskList, WeekBar } from "@/components/exposure";
import { pct } from "@/lib/format";
import { cn } from "@/lib/utils";

type SortKey = "title" | "n" | "localized_score";

function JobDetailPanel({ code }: { code: string }) {
  const { data } = useQuery({ queryKey: ["job", code], queryFn: () => api.job(code) });
  if (!data) return <p className="p-6 text-[13px] text-ink-3">Loading</p>;
  const p = data.profile;
  return (
    <div className="enter p-5 sm:p-6" key={code}>
      <p className="text-[12px] text-ink-3">{data.major.title} · {data.sub_major.title}</p>
      <h2 className="mt-1 text-[18px] font-medium text-ink">{data.title}</h2>
      <p className="mt-1 text-[13px] text-ink-2">Includes {data.examples.join(", ")}</p>

      <dl className="mt-5 grid grid-cols-2 gap-3">
        <div className="rounded-xl border bg-raised p-4">
          <dt className="text-[12px] text-ink-3">Filipino graduates</dt>
          <dd className="num mt-1 text-[22px] text-accent">{p.n_respondents >= 5 ? pct(p.mean_score) : "–"}</dd>
          <dd className="mt-1 text-[12px] text-ink-2">{p.n_respondents >= 5 ? `Average of ${p.n_respondents}` : "Fewer than 5 graduates so far"}</dd>
        </div>
        <div className="rounded-xl border bg-raised p-4">
          <dt className="text-[12px] text-ink-3">U.S. estimate</dt>
          <dd className="num mt-1 text-[22px] text-ink">{pct(data.profile.eloundou_published)}</dd>
          <dd className="mt-1 text-[12px] text-ink-2">Every task weighted the same</dd>
        </div>
      </dl>

      <h3 className="mt-6 mb-3 text-[13px] text-ink">{p.localized ? "Where the work time goes" : "Tasks in this job"}</h3>
      {p.localized && <div className="mb-4"><WeekBar tasks={p.tasks.map((t) => ({ ...t, share: t.share ?? 0 }))} /></div>}
      <TaskList tasks={p.tasks} />
      <p className="mt-4 text-[12px] text-ink-3">
        Task list from O*NET ({data.onet.map((o) => o.title).join("; ")}). PSOC {data.code}.
      </p>
    </div>
  );
}

export default function Jobs() {
  const { data, isError } = useQuery({ queryKey: ["jobs"], queryFn: api.jobs });
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "localized_score", dir: -1 });
  const [selected, setSelected] = useState<string | null>(null);

  const rows = useMemo(() => {
    const f = filter.toLowerCase();
    const list = (data ?? []).filter((j) => !f || j.title.toLowerCase().includes(f) || j.sub_major.title.toLowerCase().includes(f));
    const val = (j: JobSummary) => (sort.key === "title" ? j.title : (j[sort.key] ?? -1));
    return [...list].sort((a, b) => (val(a) > val(b) ? 1 : val(a) < val(b) ? -1 : 0) * sort.dir);
  }, [data, filter, sort]);
  const current = selected ?? rows[0]?.code ?? null;

  const Th = ({ k, children, className }: { k: SortKey; children: React.ReactNode; className?: string }) => (
    <th className={cn("py-2 font-normal", className)}>
      <button className="inline-flex items-center gap-1 hover:text-ink"
        onClick={() => setSort((s) => ({ key: k, dir: s.key === k ? (-s.dir as 1 | -1) : k === "title" ? 1 : -1 }))}>
        {children}
        {sort.key === k && (sort.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
      </button>
    </th>
  );

  return (
    <AppShell>
      <div className="xl:grid xl:grid-cols-[minmax(0,1fr)_460px]">
        <div className="min-w-0">
          <div className="flex h-14 items-center justify-between gap-4 border-b px-4 sm:px-6">
            <h1 className="text-[15px] font-medium text-ink">Jobs</h1>
            <div className="relative w-full max-w-[260px]">
              <Search size={16} strokeWidth={1.5} className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-3" />
              <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter jobs"
                className="h-8 w-full rounded-lg border border-line-strong bg-raised pr-3 pl-9 text-[13px] text-ink outline-none placeholder:text-ink-3 focus:border-accent" />
            </div>
          </div>
          <div className="px-4 py-4 sm:px-6">
            <p className="mb-4 max-w-[48rem] text-[13px] leading-[1.6] text-ink-2">
              How much of the work time in each job goes to tasks AI tools could speed up, based on how Filipino
              graduates in that job spend their time. Select a job to see its tasks.
            </p>
            <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1"><TaskBand level="E1" /><TaskBand level="E2" /><TaskBand level="E0" /></div>
            {isError && <p className="text-[13px] text-danger">Can't reach the ARAL server.</p>}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[40rem] text-[13px]">
                <thead>
                  <tr className="border-b text-left text-ink-3">
                    <Th k="title">Job</Th>
                    <th className="w-[28%] py-2 font-normal">Share of the week</th>
                    <Th k="localized_score" className="text-right">Result</Th>
                    <Th k="n" className="text-right">Graduates</Th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((j) => (
                    <tr key={j.code} onClick={() => setSelected(j.code)}
                      className={cn("cursor-pointer border-b transition-colors duration-150",
                        current === j.code ? "bg-raised" : "hover:bg-card")}>
                      <td className="py-2.5 pr-4 pl-2">
                        <span className={cn("block", current === j.code ? "text-ink" : "text-ink")}>{j.title}</span>
                        <span className="block text-[12px] text-ink-3">{j.sub_major.title}</span>
                      </td>
                      <td className="py-2.5 pr-4"><MixBar mix={j.mix} /></td>
                      <td className={cn("num py-2.5 pr-4 text-right", j.localized_score != null ? "text-ink" : "text-ink-3")}>
                        {j.localized_score != null ? pct(j.localized_score) : "–"}
                      </td>
                      <td className="num py-2.5 pr-2 text-right text-ink-2">{j.n}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-4 text-[12px] text-ink-3">
              55 of the 456 PSOC 2022 job groups in this prototype. Jobs with fewer than 5 graduates show no result.
            </p>
          </div>
        </div>
        <aside className="border-t xl:sticky xl:top-16 xl:h-[calc(100vh-4rem)] xl:overflow-y-auto xl:border-t-0 xl:border-l scroll-thin">
          {current && <JobDetailPanel code={current} />}
        </aside>
      </div>
    </AppShell>
  );
}
