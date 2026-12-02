import { ArrowRight } from "lucide-react";
import { AppShell, ButtonLink } from "@/components/site";
import { PLAIN, TaskBand } from "@/components/exposure";
import type { Exposure } from "@/lib/api";
import { cn } from "@/lib/utils";

/*
  Hero moment: one example week, laid out like a timesheet. Hours are made up for the
  illustration and labelled "Example"; the arithmetic is the real scoring rule
  (E1 counts fully, E2 counts half, E0 not at all).
*/
const WEEK: { task: string; band: Exposure; hours: number }[] = [
  { task: "Answer customer questions by phone, chat, and email", band: "E1", hours: 12 },
  { task: "Look up and update account records", band: "E1", hours: 6 },
  { task: "Write call notes and case summaries", band: "E1", hours: 3 },
  { task: "Process orders, refunds, and account changes", band: "E2", hours: 5 },
  { task: "Troubleshoot problems with internal tools", band: "E2", hours: 4 },
  { task: "Calm upset customers and settle complaints", band: "E0", hours: 6 },
  { task: "Escalate cases and coordinate with other teams", band: "E0", hours: 4 },
];
const TOTAL = WEEK.reduce((s, t) => s + t.hours, 0);
const hoursIn = (b: Exposure) => WEEK.filter((t) => t.band === b).reduce((s, t) => s + t.hours, 0);
const COUNTED = hoursIn("E1") + hoursIn("E2") / 2;
const SHARE = Math.round((COUNTED / TOTAL) * 100);
const FILL: Record<Exposure, string> = { E1: "bg-e1", E2: "bg-e2", E0: "bg-e0" };

const STEPS = [
  { title: "Pick your degree and job", text: "Choose one of 30 CHED degree programs, then type your current or most recent job title" },
  { title: "Rate your skills", text: "From 1 to 5, using your program's CHED outcomes and ten skills employers expect to grow" },
  { title: "Read your result", text: "Your share of the week, what raised or lowered it, the skills to work on, and courses for each" },
];

function Timesheet() {
  return (
    <figure className="rounded-2xl border bg-card shadow-[0_8px_24px_rgba(31,30,29,0.06)]" aria-label="Example result for a customer service representative">
      <div className="flex items-baseline justify-between gap-4 border-b px-6 py-4">
        <figcaption className="text-[14px] text-ink">Customer service representative</figcaption>
        <span className="shrink-0 text-[12px] text-ink-3 tabular-nums">Example · {TOTAL}-hour week</span>
      </div>

      <div className="px-6 pt-6">
        <div className="flex items-end gap-4">
          <p className="font-display text-[72px] leading-none font-semibold tracking-[-0.02em] text-accent tabular-nums">{SHARE}%</p>
          <p className="max-w-[15rem] pb-1.5 text-[14px] leading-[1.45] text-ink-2">of the week goes to tasks AI tools could speed up</p>
        </div>

        <div className="mt-6 flex h-10 gap-0.5 overflow-hidden rounded-lg" aria-hidden>
          {WEEK.map((t) => (
            <span key={t.task} className={FILL[t.band]} style={{ flexGrow: t.hours, flexBasis: 0 }} />
          ))}
        </div>
      </div>

      <table className="mt-4 w-full text-[13px]">
        <tbody>
          {WEEK.map((t) => (
            <tr key={t.task} className="border-t first:border-t-0">
              <td className="w-10 py-2.5 pl-6 align-middle">
                <span className={cn("block size-2.5 rounded-[3px]", FILL[t.band])} title={PLAIN[t.band].short} />
              </td>
              <td className="py-2.5 pr-4 text-ink-2">{t.task}</td>
              <td className="py-2.5 pr-6 text-right whitespace-nowrap text-ink tabular-nums">{t.hours} h</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-b-2xl border-t bg-raised/60 px-6 py-3 text-[12px] text-ink-2 tabular-nums">
        <TaskBand level="E1" /> {hoursIn("E1")} h
        <span className="text-ink-3">+ half of</span>
        <TaskBand level="E2" /> {hoursIn("E2")} h
        <span className="text-ink-3">=</span>
        <span className="text-ink">{COUNTED} of {TOTAL} h</span>
      </p>
    </figure>
  );
}

export default function Landing() {
  return (
    <AppShell>
      <main className="mx-auto w-full max-w-[1200px] px-4 sm:px-8">
        {/* Hero */}
        <section className="enter grid items-center gap-12 py-12 lg:min-h-[calc(100vh-64px)] lg:grid-cols-[minmax(0,1fr)_minmax(0,34rem)] lg:gap-16 lg:py-16">
          <div>
            <h1 className="font-display max-w-[38rem] text-[36px] leading-[1.08] font-semibold tracking-[-0.03em] text-ink sm:text-[52px]">
              Your job title doesn't decide your AI exposure. <span className="block whitespace-nowrap text-accent">Your tasks do.</span>
            </h1>
            <p className="mt-6 max-w-[34rem] text-[18px] leading-[1.6] text-ink-2">
              See which parts of your work AI could do in half the time, what drives your share, and which skills to
              build next.
            </p>
            <div className="mt-10 flex flex-wrap items-center gap-x-6 gap-y-3">
              <ButtonLink href="/assessment" size="lg">
                Start the assessment <ArrowRight size={16} strokeWidth={1.5} />
              </ButtonLink>
              <ButtonLink href="/about" size="lg" variant="ghost" className="px-0 hover:bg-transparent hover:text-accent">
                How it works
              </ButtonLink>
            </div>
            <p className="mt-6 text-[13px] text-ink-3">About 5 minutes · nothing you enter is saved</p>
          </div>

          <Timesheet />
        </section>

        {/* How it works + how it is counted */}
        <section className="grid gap-16 border-t py-16 sm:py-24 lg:grid-cols-2">
          <div>
            <h2 className="font-display text-[28px] leading-[1.2] font-semibold tracking-[-0.01em] text-ink">Three steps, about five minutes</h2>
            <ol className="mt-8 space-y-6">
              {STEPS.map((s, i) => (
                <li key={s.title} className="grid grid-cols-[32px_1fr] gap-x-2">
                  <span className="num pt-0.5 text-[13px] text-ink-3">{i + 1}</span>
                  <div>
                    <h3 className="text-[15px] font-medium text-ink">{s.title}</h3>
                    <p className="mt-1 text-[14px] leading-[1.6] text-ink-2">{s.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>

          <div>
            <h2 className="font-display text-[28px] leading-[1.2] font-semibold tracking-[-0.01em] text-ink">What counts toward your share</h2>
            <p className="mt-4 max-w-[34rem] text-[15px] leading-[1.6] text-ink-2">
              Every task in a job falls into one of three groups. Your share is the time on tasks AI can do, plus half
              the time on tasks AI can help with.
            </p>
            <dl className="mt-8 divide-y border-y">
              {(["E1", "E2", "E0"] as const).map((e) => (
                <div key={e} className="grid gap-1 py-4 sm:grid-cols-[148px_1fr] sm:gap-4">
                  <dt><TaskBand level={e} className="text-[14px] text-ink" /></dt>
                  <dd className="text-[14px] leading-[1.55] text-ink-2">{PLAIN[e].long}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-6 text-[13px] leading-[1.6] text-ink-3">
              This measures exposure, not the chance of losing your job. Task groups come from Eloundou et al. (2024);
              the hours come from Filipino graduates.
            </p>
          </div>
        </section>

        {/* Closing */}
        <section className="flex flex-col items-start justify-between gap-6 border-t py-16 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-display text-[28px] leading-[1.2] font-semibold tracking-[-0.01em] text-ink">See your own week</h2>
            <p className="mt-2 text-[15px] text-ink-2">Your result updates as you rate. Courses come at the end.</p>
          </div>
          <ButtonLink href="/assessment" size="lg">
            Start the assessment <ArrowRight size={16} strokeWidth={1.5} />
          </ButtonLink>
        </section>

        <footer className="flex flex-col gap-2 border-t py-8 text-[12px] leading-[1.6] text-ink-3 sm:flex-row sm:justify-between sm:gap-8">
          <p>BS Computer Science thesis · University of Saint Louis Tuguegarao</p>
          <p>Prototype · trained on simulated survey answers until the graduate survey is collected</p>
        </footer>
      </main>
    </AppShell>
  );
}
