import type { ReactNode } from "react";
import { Link } from "wouter";
import { ArrowRight } from "lucide-react";
import { Page, Card } from "@/components/site";
import { TaskBand } from "@/components/exposure";

const PHASES = [
  {
    n: "1",
    title: "Dataset construction",
    objective: "Objective 1",
    text: "Survey graduates of the 30 programs (2021 to 2025, at least 50 per program). Each respondent picks their O*NET occupation, marks the tasks they do, and splits a typical week among them. Link O*NET to PSOC 2022 through SOC 2018, SOC 2010, and ISCO-08. Build each program's checklist from its CMO.",
  },
  {
    n: "2",
    title: "Model development and validation",
    objective: "Objective 2",
    text: "Train Random Forest on POARD, compare it with ridge regression and gradient boosting, test against three baselines, and apply SHAP to separate competency contributions from program and occupation.",
  },
  {
    n: "3",
    title: "System development",
    objective: "Objective 3",
    text: "React TypeScript frontend, Python FastAPI backend, SHAP explainer and gap analyzer, and a recommendation service limited to a curated catalog. Built in two-week Scrum sprints.",
  },
  {
    n: "4",
    title: "Evaluation",
    objective: "Objective 4",
    text: "Functional tests for every use case, a System Usability Scale pilot with 20 graduates (usable at a mean of 68 or higher), and an expert review of 60 gap and course pairs (relevant at a mean of 4 or higher).",
  },
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-4 border-t py-10 lg:grid-cols-[16rem_1fr] lg:gap-16">
      <h2 className="text-[17px] font-medium text-ink">{title}</h2>
      <div className="max-w-[44rem] space-y-4 leading-[1.7] text-ink-2">{children}</div>
    </section>
  );
}

export default function Method() {
  return (
    <Page className="pb-16">
      <header className="enter pt-8 pb-8">
        <p className="text-sm text-ink-3">Design Science Research · Peffers et al.</p>
        <h1 className="font-display mt-2 max-w-[44rem] text-[36px] font-semibold leading-[1.15] tracking-[-0.01em]">How ARAL works</h1>
        <p className="mt-4 max-w-[44rem] text-[17px] leading-[1.6] text-ink-2">
          ARAL is the artifact of the study and the means of answering its questions. The work runs in four phases,
          each tied to one specific objective. When an evaluation check is not met, the work returns to the phase that
          needs revision.
        </p>
      </header>

      <div className="mb-8 grid gap-3 md:grid-cols-2">
        <Link href="/model" className="group flex items-center justify-between gap-4 rounded-2xl border bg-card p-5 transition-colors hover:border-line-strong">
          <span>
            <span className="block text-[12px] text-ink-3">For researchers</span>
            <span className="mt-1 block font-medium text-ink">Model validation</span>
            <span className="mt-1 block text-sm text-ink-2">Model selection, test error against baselines, SHAP results, and sensitivity checks.</span>
          </span>
          <ArrowRight size={18} strokeWidth={1.5} className="shrink-0 text-ink-3 transition-transform group-hover:translate-x-0.5 group-hover:text-accent" />
        </Link>
        <div className="rounded-2xl border bg-raised p-5">
          <span className="flex items-center gap-2 text-[12px] text-ink-2"><span className="size-1.5 rounded-full bg-accent" />Prototype</span>
          <p className="mt-1 text-sm text-ink-2">
            The model is trained on simulated survey answers until the graduate survey is collected. BS Computer Science
            thesis, University of Saint Louis Tuguegarao.
          </p>
        </div>
      </div>

      <ol className="grid gap-px overflow-hidden rounded-2xl border bg-line md:grid-cols-2 lg:grid-cols-4">
        {PHASES.map((p) => (
          <li key={p.n} className="bg-card p-5">
            <div className="flex items-baseline justify-between">
              <span className="num text-sm text-ink-3">Phase {p.n}</span>
              <span className="text-[13px] text-ink-3">{p.objective}</span>
            </div>
            <h3 className="mt-3 font-medium text-ink">{p.title}</h3>
            <p className="mt-2 text-sm leading-[1.6] text-ink-2">{p.text}</p>
          </li>
        ))}
      </ol>

      <div className="mt-10">
        <Section title="The score">
          <p>
            Generative AI exposure is the share of a graduate's working time spent on tasks exposed to large
            language models. It measures exposure, not the likelihood of losing a job.
          </p>
          <Card className="p-5">
            <p className="num text-ink">V<sub>i</sub> = Σ<sub>k</sub> w<sub>ik</sub> · e<sub>k</sub></p>
            <p className="mt-2 text-sm">
              w<sub>ik</sub> is the share of respondent i's working time on task k, rescaled to sum to 1 after time
              under other tasks is removed. Respondents with more than 30% under other tasks are excluded.
            </p>
            <ul className="mt-4 space-y-2 text-sm">
              <li className="flex items-center gap-3"><TaskBand level="E1" code /> AI can do it: directly exposed, e = 1</li>
              <li className="flex items-center gap-3"><TaskBand level="E2" code /> AI can help: exposed only with extra software built on an LLM, e = 0.5</li>
              <li className="flex items-center gap-3"><TaskBand level="E0" code /> Needs a person: not exposed, e = 0</li>
            </ul>
          </Card>
          <p>
            This is the β measure of Eloundou et al. Because exposure labels differ across the models that produce
            them, every score is also computed with α (E1 only), γ (E1 and E2 equal), and GPT-4 labels in place of
            the human labels.
          </p>
        </Section>

        <Section title="Model inputs">
          <p>
            Three groups of features: the degree program, the PSOC occupation, and the rating of each competency.
            Occupations with fewer than five training respondents are merged into their PSOC sub-major group. A
            competency that is not on a respondent's checklist is marked by a not-applicable indicator, never coded as 0.
          </p>
          <p>
            Three versions are trained to test whether the ratings matter: program and occupation only, program and
            competencies only, and all features. If the ratings add little, the interface says so.
          </p>
        </Section>

        <Section title="Explanation and gaps">
          <p>
            SHAP values split each estimate among the inputs. The program's one-hot columns are summed into one
            contribution and the occupation's into another, so competency contributions are shown on their own.
          </p>
          <p>
            A competency is associated with lower exposure when its SHAP values fall as its ratings rise. A gap is such
            a competency rated 2 or lower, below working proficiency. Gaps are ranked by how far the graduate's SHAP
            value sits above the mean for respondents who rated it 4 or 5.
          </p>
        </Section>

        <Section title="Recommendations">
          <p>
            The backend sends Gemini the ranked gaps, the degree program, and the PSOC occupation title, together with
            the catalog courses tagged to those gaps. Gemini picks up to three per gap and explains each. Any course ID
            that was not sent is rejected. If the request fails, times out after 15 seconds, hits its quota, or returns
            no valid course, ARAL fills the gap from a fixed fallback list and labels it.
          </p>
        </Section>

        <Section title="Privacy">
          <p>
            ARAL asks for no name or contact details. Assessments are processed in memory and returned to the browser;
            nothing is stored. Logs keep only counts of errors, rejected course IDs, and fallback events. The typed job
            title is never sent to Gemini. Survey data follow the Data Privacy Act of 2012 and are reported only for
            groups of at least five respondents.
          </p>
        </Section>

        <Section title="Limitations">
          <p>
            POARD comes from a non-probability quota sample and describes the graduates who answer, not all Filipino
            graduates. Time shares and competency ratings are self-reported. Crosswalk links that are not one-to-one
            add error, which is checked with an alternative mapping. The evaluation does not measure whether users
            interpret the explanations correctly or whether recommendations change employment outcomes.
          </p>
          <p>
            This prototype runs on simulated survey responses built on the real O*NET 27.2 tasks and Eloundou et al.
            labels. It covers 55 of the 456 PSOC unit groups, and the CMO references are still being verified.
          </p>
        </Section>

        <Section title="Data sources">
          <ul className="list-disc space-y-1 pl-5 text-sm">
            <li>Eloundou, Manning, Mishkin, and Rock, GPTs are GPTs, Science 384 (2024), task-level labels</li>
            <li>National Center for O*NET Development, O*NET 27.2 database and crosswalks</li>
            <li>Philippine Statistics Authority, PSOC 2022</li>
            <li>U.S. Bureau of Labor Statistics, SOC 2010 to 2018 and ISCO-08 crosswalks</li>
            <li>Commission on Higher Education, CMOs on policies, standards, and guidelines</li>
            <li>World Economic Forum, The Future of Jobs Report 2025</li>
          </ul>
        </Section>
      </div>
    </Page>
  );
}
