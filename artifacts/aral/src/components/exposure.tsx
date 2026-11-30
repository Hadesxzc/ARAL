import { useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import type { Exposure } from "@/lib/api";
import { pct } from "@/lib/format";

/** Plain-language names for the three exposure levels. Research codes stay on the Model page. */
export const PLAIN: Record<Exposure, { short: string; long: string; code: string }> = {
  E1: { short: "AI can do", long: "An AI tool alone could do this task in half the time or less", code: "E1" },
  E2: { short: "AI can help", long: "AI could halve the time, but only with extra software built on it", code: "E2" },
  E0: { short: "Needs a person", long: "AI is not expected to save much time on this task", code: "E0" },
};
const FILL: Record<Exposure, string> = { E1: "bg-e1", E2: "bg-e2", E0: "bg-e0" };
const ORDER: Exposure[] = ["E1", "E2", "E0"];

/** The signature detail: a small band swatch plus its plain name wherever a task appears. */
export function TaskBand({ level, code = false, className }: { level: Exposure; code?: boolean; className?: string }) {
  return (
    <span title={PLAIN[level].long} className={cn("inline-flex shrink-0 items-center gap-1.5 text-[12px] text-ink-2", className)}>
      <span className={cn("h-2.5 w-2.5 rounded-[3px]", FILL[level])} />
      {code ? <span className="num">{level}</span> : PLAIN[level].short}
    </span>
  );
}

export interface WeekTask {
  id?: number | string;
  text: string;
  exposure: Exposure;
  share: number;
}

export function bandTotals(tasks: WeekTask[]) {
  return ORDER.map((e) => ({ e, share: tasks.filter((t) => t.exposure === e).reduce((s, t) => s + t.share, 0) }));
}

/** One bar for a working week, split by task and coloured by what AI can do with each task. */
export function WeekBar({ tasks, height = "h-9", legend = true }: { tasks: WeekTask[]; height?: string; legend?: boolean }) {
  const [active, setActive] = useState<number | null>(null);
  const sorted = useMemo(
    () => [...tasks].sort((a, b) => ORDER.indexOf(a.exposure) - ORDER.indexOf(b.exposure) || b.share - a.share),
    [tasks],
  );
  const totals = bandTotals(sorted);
  return (
    <div>
      <div className={cn("flex w-full gap-[2px] overflow-hidden rounded-lg", height)}>
        {sorted.map((t, i) => (
          <div
            key={t.id ?? i}
            className={cn(FILL[t.exposure], "h-full transition-opacity duration-150", active !== null && active !== i && "opacity-35")}
            style={{ width: `${t.share * 100}%` }}
            onMouseEnter={() => setActive(i)}
            onMouseLeave={() => setActive(null)}
            title={`${pct(t.share)} of the week · ${t.text}`}
          />
        ))}
      </div>
      {legend && (
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
          {totals.map((t) => (
            <span key={t.e} className="flex items-center gap-2">
              <TaskBand level={t.e} />
              <span className="num text-[13px] text-ink">{pct(t.share)}</span>
            </span>
          ))}
        </div>
      )}
      {active !== null && legend && (
        <p className="mt-2 text-[13px] text-ink-2">
          <span className="num text-ink">{pct(sorted[active].share)}</span> of the week · {sorted[active].text}
        </p>
      )}
    </div>
  );
}

/** A thin three-band bar for tables. */
export function MixBar({ mix }: { mix: Record<Exposure, number> }) {
  return (
    <div className="flex h-2 w-full gap-[2px] overflow-hidden rounded-[3px]" title={ORDER.map((e) => `${PLAIN[e].short} ${pct(mix[e])}`).join(" · ")}>
      {ORDER.map((e) => <div key={e} className={FILL[e]} style={{ width: `${mix[e] * 100}%` }} />)}
    </div>
  );
}

export function TaskList({ tasks, limit }: { tasks: { id?: number | string; text: string; exposure: Exposure; share: number | null }[]; limit?: number }) {
  const rows = limit ? tasks.slice(0, limit) : tasks;
  return (
    <ul className="divide-y divide-line">
      {rows.map((t, i) => (
        <li key={t.id ?? i} className="grid grid-cols-[112px_minmax(0,1fr)_48px] items-start gap-3 py-2.5">
          <TaskBand level={t.exposure} className="mt-0.5" />
          <span className="text-[13px] leading-[1.5] text-ink-2">{t.text}</span>
          <span className="num text-right text-[13px] text-ink">{t.share != null ? pct(t.share) : ""}</span>
        </li>
      ))}
    </ul>
  );
}

/** "+4.1 pts" style figure for SHAP contributions in percentage points. */
export const points = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v * 100).toFixed(1)} pts`;

export interface DriverRow {
  label: string;
  detail?: string;
  value: number;
  strong?: boolean;
}

/**
 * What raised or lowered the result: starts from the average graduate, adds the job, the
 * degree, and each skill, and ends at the user's result. Values are percentage points.
 */
export function Drivers({ base, rows, total }: { base: number; rows: DriverRow[]; total: number }) {
  const max = Math.max(0.02, ...rows.map((r) => Math.abs(r.value)));
  return (
    <div className="text-[13px]">
      <div className="flex items-baseline justify-between border-b py-2.5 text-ink-2">
        <span>Average graduate in our data</span>
        <span className="num text-ink">{pct(base)}</span>
      </div>
      <ul>
        {rows.map((r, i) => {
          const w = (Math.abs(r.value) / max) * 50;
          return (
            <li key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(72px,34%)_72px] items-center gap-3 border-b py-2.5">
              <span className="min-w-0">
                <span className={cn("block truncate", r.strong ? "text-ink" : "text-ink-2")}>{r.label}</span>
                {r.detail && <span className="block truncate text-[12px] text-ink-3">{r.detail}</span>}
              </span>
              <span className="relative h-2.5">
                <span className="absolute -top-1 -bottom-1 left-1/2 w-px bg-line-strong" />
                <span
                  className={cn("absolute top-0 h-2.5 rounded-[3px]", r.value >= 0 ? "bg-accent" : "bg-lowers")}
                  style={r.value >= 0 ? { left: "50%", width: `${w}%` } : { right: "50%", width: `${w}%` }}
                />
              </span>
              <span className="num text-right text-ink">{points(r.value)}</span>
            </li>
          );
        })}
      </ul>
      <div className="flex items-baseline justify-between py-2.5">
        <span className="font-medium text-ink">Your result</span>
        <span className="num font-medium text-accent">{pct(total)}</span>
      </div>
    </div>
  );
}
