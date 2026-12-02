/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { api } from "@/lib/api";
import { Page, Card, SectionTitle, SimulatedNote } from "@/components/site";
import { fixed, KIND_LABEL, MODEL_LABEL } from "@/lib/format";
import { cn } from "@/lib/utils";

const ci = (c?: number[]) => (c ? `${c[0].toFixed(3)} to ${c[1].toFixed(3)}` : "–");
const VERSION_LABEL: Record<string, string> = {
  program_and_occupation: "Program and occupation",
  program_and_competencies: "Program and competencies",
  occupation_and_competencies: "Occupation and competencies",
  all_features: "All features",
};
const BASELINE_LABEL: Record<string, string> = {
  training_mean: "Mean training score",
  occupation_mean: "Occupation mean",
  ridge: "Ridge regression",
};
const MEASURE_LABEL: Record<string, string> = {
  score_alpha: "α, E1 only",
  score_beta: "β, E1 + ½ E2 (main)",
  score_gamma: "γ, E1 + E2",
  score_gpt4_beta: "β with GPT-4 labels",
};
const SCREEN_LABEL: Record<string, string> = {
  duplicate: "Duplicate submissions",
  too_fast: "Under one-third of the median time",
  failed_attention_check: "Failed the attention check",
  psoc_not_linked_to_selected_onet: "Coded PSOC not linked to the selected O*NET occupation",
  other_tasks_over_30_percent: "Over 30% of time under other tasks",
};

function Table({ head, rows, align }: { head: string[]; rows: ReactNode[][]; align?: ("l" | "r")[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[32rem] text-sm">
        <thead>
          <tr className="border-b text-left text-ink-3">
            {head.map((h, i) => (
              <th key={h} className={cn("py-2 pr-4 font-normal", align?.[i] === "r" && "text-right")}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b last:border-0">
              {r.map((c, j) => (
                <td key={j} className={cn("py-2.5 pr-4 text-ink-2", align?.[j] === "r" && "num text-right text-ink", j === 0 && "text-ink")}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Block({ title, meta, children, className }: { title: string; meta?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("border-t py-10", className)}>
      <SectionTitle meta={meta}>{title}</SectionTitle>
      {children}
    </section>
  );
}

export default function Model() {
  const { data: r, isLoading, isError } = useQuery({ queryKey: ["report"], queryFn: api.report });
  const [program, setProgram] = useState("bs-accountancy");

  if (isLoading) return <Page><p className="py-24 text-ink-3">Loading the model report</p></Page>;
  if (isError || !r) return <Page><p className="py-24 text-danger">Could not load the model report from the backend.</p></Page>;

  const sel = r.model_comparison.selected as string;
  const t = r.test.selected;
  const errorRows = [
    { name: `${MODEL_LABEL[sel]} (selected)`, rmse: t.rmse, selected: true },
    ...Object.entries(r.baselines)
      .filter(([k]) => !(k === "ridge" && sel === "ridge"))
      .map(([k, v]: [string, any]) => ({ name: BASELINE_LABEL[k], rmse: v.test.rmse, selected: false })),
  ].sort((a, b) => a.rmse - b.rmse);
  const maxRmse = Math.max(...errorRows.map((e) => e.rmse));
  const imp = r.shap.global_importance as any[];
  const maxImp = Math.max(...imp.map((i) => i.mean_abs_shap));
  const flags = (r.curriculum_flags[program] ?? []) as any[];

  return (
    <Page className="pb-16">
      <header className="enter pt-8 pb-8">
        <Link href="/about" className="text-sm text-ink-3 hover:text-accent">← About</Link>
        <p className="mt-4 text-sm text-ink-3">Objective 2 · Model development and validation</p>
        <h1 className="font-display mt-2 text-[36px] font-semibold leading-[1.15] tracking-[-0.01em]">How well the model predicts</h1>
        <SimulatedNote className="mt-4 max-w-[44rem]" />
      </header>

      {/* Headline figures */}
      <dl className="grid gap-px overflow-hidden rounded-2xl border bg-line sm:grid-cols-4">
        {[
          { k: "Test RMSE", v: fixed(t.rmse), n: `95% CI ${ci(t.rmse_ci95)}` },
          { k: "Test MAE", v: fixed(t.mae), n: `95% CI ${ci(t.mae_ci95)}` },
          { k: "Test R²", v: fixed(t.r2, 2), n: `${r.dataset.n_test} held-out respondents` },
          { k: "Model check", v: r.model_check_met ? "Met" : "Not met", n: "Beats all baselines, R² above 0" },
        ].map((s) => (
          <div key={s.k} className="bg-card p-5">
            <dt className="text-sm text-ink-2">{s.k}</dt>
            <dd className="num mt-3 text-[28px] leading-none text-ink">{s.v}</dd>
            <dd className="mt-2 text-[13px] text-ink-3">{s.n}</dd>
          </div>
        ))}
      </dl>

      {/* Main chart: test error against baselines */}
      <section className="grid gap-10 py-10 lg:grid-cols-[1.4fr_1fr] lg:gap-16">
        <div>
          <SectionTitle meta="Test RMSE, lower is better">Selected model against the baselines</SectionTitle>
          <ul className="space-y-4">
            {errorRows.map((e) => (
              <li key={e.name}>
                <div className="flex justify-between text-sm">
                  <span className={e.selected ? "text-ink" : "text-ink-2"}>{e.name}</span>
                  <span className="num text-ink">{e.rmse.toFixed(4)}</span>
                </div>
                <div className="mt-1.5 h-2.5 rounded-[3px] bg-raised">
                  <div className={cn("h-full rounded-[3px]", e.selected ? "bg-accent" : "bg-lowers")}
                    style={{ width: `${(e.rmse / maxRmse) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <SectionTitle>Improvement with 95% CI</SectionTitle>
          <Table head={["Baseline", "RMSE", "MAE"]} align={["l", "r", "r"]}
            rows={Object.entries(r.baselines).filter(([k]) => !(k === "ridge" && sel === "ridge")).map(([k, v]: [string, any]) => [
              BASELINE_LABEL[k],
              <>{fixed(v.improvement_of_selected.rmse.improvement)}<span className="block text-[12px] text-ink-3">{ci(v.improvement_of_selected.rmse.ci95)}</span></>,
              <>{fixed(v.improvement_of_selected.mae.improvement)}<span className="block text-[12px] text-ink-3">{ci(v.improvement_of_selected.mae.ci95)}</span></>,
            ])} />
          <p className="mt-3 text-[13px] text-ink-3">2,000 paired bootstrap resamples of the test set.</p>
        </div>
      </section>

      <Block title="Model selection" meta={r.model_comparison.rule}>
        <Table head={["Model", "5-fold CV RMSE", "Better than RF by", "95% CI", "Tuned"]} align={["l", "r", "r", "r", "l"]}
          rows={Object.entries(r.tuning).map(([k, v]: [string, any]) => [
            <>{MODEL_LABEL[k]}{k === sel && <span className="ml-2 text-[12px] text-accent">selected</span>}</>,
            fixed(v.cv_rmse, 4),
            k === "random_forest" ? "–" : fixed(r.model_comparison.improvement_over_random_forest[k].improvement, 4),
            k === "random_forest" ? "–" : ci(r.model_comparison.improvement_over_random_forest[k].ci95),
            <span className="num text-[12px]">{Object.entries(v.best_params).map(([p, x]) => `${p}=${x}`).join(", ")}</span>,
          ])} />
      </Block>

      <Block title="What the competency ratings add" meta={`Evidence: ${r.competency_added_value.evidence}`}>
        <Table head={["Features", "CV RMSE", "Test RMSE", "Test R²"]} align={["l", "r", "r", "r"]}
          rows={Object.entries(r.feature_set_versions).map(([k, v]: [string, any]) => [VERSION_LABEL[k], fixed(v.cv_rmse, 4), fixed(v.test.rmse, 4), fixed(v.test.r2, 2)])} />
        <p className="mt-4 max-w-[48rem] text-sm text-ink-2">
          Adding the ratings to program and occupation lowers test RMSE by{" "}
          <span className="num text-ink">{fixed(r.competency_added_value.rmse.improvement, 4)}</span>{" "}
          (95% CI {ci(r.competency_added_value.rmse.ci95)}), a{" "}
          {(r.competency_added_value.relative_rmse_improvement * 100).toFixed(0)}% reduction.
        </p>
        {r.program_added_value && (
          <p className="mt-2 max-w-[48rem] text-sm text-ink-2">
            Adding the degree program to occupation and competencies lowers test RMSE by{" "}
            <span className="num text-ink">{fixed(r.program_added_value.rmse.improvement, 4)}</span>{" "}
            (95% CI {ci(r.program_added_value.rmse.ci95)}), a{" "}
            {(r.program_added_value.relative_rmse_improvement * 100).toFixed(1)}% reduction. Evidence that the degree
            matters once the job is known: <span className="text-ink">{r.program_added_value.evidence}</span>.
          </p>
        )}
      </Block>

      <Block title="Global SHAP importance" meta="Mean absolute SHAP value across training respondents">
        <ul className="grid gap-x-12 gap-y-3 lg:grid-cols-2">
          {imp.slice(0, 20).map((i) => (
            <li key={i.feature}>
              <div className="flex justify-between gap-4 text-sm">
                <span className="truncate text-ink">{i.label}</span>
                <span className="num shrink-0 text-ink">{i.mean_abs_shap.toFixed(4)}</span>
              </div>
              <div className="mt-1 flex items-center gap-3">
                <div className="h-1.5 flex-1 rounded-[2px] bg-raised">
                  <div className="h-full rounded-[2px] bg-ink-3" style={{ width: `${(i.mean_abs_shap / maxImp) * 100}%` }} />
                </div>
                <span className="w-44 shrink-0 text-right text-[12px] text-ink-3">
                  {i.feature === "program" || i.feature === "occupation" ? "grouped one-hot" : i.lower_exposure ? "lower exposure" : "higher exposure"}
                </span>
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-[13px] text-ink-3">
          {r.shap.n_lower_exposure} competencies are associated with lower exposure (negative Spearman correlation
          between rating and SHAP value).
        </p>
      </Block>

      <Block title="Curriculum flags" meta="Competencies associated with lower exposure that are absent from the CMO or rated low on average">
        <select value={program} onChange={(e) => setProgram(e.target.value)}
          className="mb-4 h-10 rounded-[10px] border border-line-strong bg-card px-3 text-sm outline-none focus:border-accent">
          {r.programs.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        {flags.length === 0 ? <p className="text-sm text-ink-2">No flags for this program.</p> : (
          <Table head={["Competency", "Source", "Mean rating", "Spearman ρ", "Flag"]} align={["l", "l", "r", "r", "l"]}
            rows={flags.map((f) => [f.label, KIND_LABEL[f.kind as keyof typeof KIND_LABEL], fixed(f.mean_rating, 2), fixed(f.rho, 2), f.reasons.join(", ")])} />
        )}
        <p className="mt-3 text-[13px] text-ink-3">
          CMO reference on file: {r.programs.find((p: any) => p.id === program)?.cmo_reference} (to verify). A flag
          shows where program standards and the model do not align, not that a competency is missing from instruction.
        </p>
      </Block>

      <Block title="Error by discipline group" meta="Bootstrap 95% CI">
        <Table head={["Group", "Test n", "RMSE", "95% CI", "MAE"]} align={["l", "r", "r", "r", "r"]}
          rows={Object.entries(r.by_discipline_group).map(([g, v]: [string, any]) => [g, v.n_test, fixed(v.rmse), ci(v.rmse_ci95), fixed(v.mae)])} />
      </Block>

      <section className="grid gap-10 border-t py-10 lg:grid-cols-2 lg:gap-16">
        <div>
          <SectionTitle meta="Same configuration, other splits">Seeds</SectionTitle>
          <Table head={["Seed", "RMSE", "R²"]} align={["l", "r", "r"]}
            rows={[["42 (main)", fixed(t.rmse), fixed(t.r2, 2)], ...Object.entries(r.sensitivity.seeds).map(([s, v]: [string, any]) => [s, fixed(v.rmse), fixed(v.r2, 2)])]} />
        </div>
        <div>
          <SectionTitle meta="Eloundou et al. measures">Exposure labels</SectionTitle>
          <Table head={["Measure", "Mean score", "Test RMSE"]} align={["l", "r", "r"]}
            rows={Object.entries(r.sensitivity.exposure_measures).map(([k, v]: [string, any]) => [MEASURE_LABEL[k], fixed(v.mean_score), fixed(v.test.rmse)])} />
        </div>
      </section>

      <section className="grid gap-10 border-t py-10 lg:grid-cols-2 lg:gap-16">
        <div>
          <SectionTitle meta="Localized occupation score minus the other score">Effect of localization</SectionTitle>
          <Table head={["Compared with", "Median diff.", "95% CI", "Wilcoxon p"]} align={["l", "r", "r", "r"]}
            rows={[
              ["Equal task weights", fixed(r.localization.tests.equal_weight.median_difference), ci(r.localization.tests.equal_weight.ci95), fixed(r.localization.tests.equal_weight.p_value, 3)],
              ["Eloundou et al. published", fixed(r.localization.tests.eloundou_published.median_difference), ci(r.localization.tests.eloundou_published.ci95), fixed(r.localization.tests.eloundou_published.p_value, 3)],
              ["O*NET importance weights", "–", "–", "pending"],
            ]} />
          <p className="mt-3 text-[13px] text-ink-3">{r.localization.occupations.length} occupations with at least five respondents.</p>
        </div>
        <div>
          <SectionTitle meta="Disputed O*NET to PSOC links">Crosswalk sensitivity</SectionTitle>
          <Table head={["O*NET", "PSOC", "Alternative"]}
            rows={r.sensitivity.mapping.disputed_links.map((d: any) => [<span className="num">{d.onet}</span>, <span className="num">{d.psoc}</span>, <span className="num">{d.alternative}</span>])} />
          <p className="mt-3 text-sm text-ink-2">
            {r.sensitivity.mapping.respondents_reassigned} respondents reassigned. Test RMSE{" "}
            <span className="num text-ink">{fixed(r.sensitivity.mapping.test_main, 4)}</span> with the main mapping,{" "}
            <span className="num text-ink">{fixed(r.sensitivity.mapping.test_alternative, 4)}</span> with the alternative.
          </p>
        </div>
      </section>

      <section className="grid gap-10 border-t py-10 lg:grid-cols-2 lg:gap-16">
        <div>
          <SectionTitle meta={`${r.dataset.screening.raw} responses received`}>POARD screening</SectionTitle>
          <Table head={["Reason", "Excluded"]} align={["l", "r"]}
            rows={[...Object.entries(SCREEN_LABEL).map(([k, l]) => [l, r.dataset.screening[k]]),
              [<span className="font-medium">Valid records</span>, r.dataset.screening.valid]]} />
          <p className="mt-3 text-[13px] text-ink-3">
            {r.dataset.n_train} training, {r.dataset.n_test} test. Smallest program: {r.dataset.screening.valid_per_program_min} valid
            records. Pooled to sub-major group: {r.dataset.occupations_pooled_to_sub_major.join(", ") || "none"}.
          </p>
        </div>
        <div>
          <SectionTitle meta="Test set, top five gaps">Gap cutoff sensitivity</SectionTitle>
          <Table head={["Cutoff", "Gaps per person", "Top-5 overlap with cutoff 2"]} align={["l", "r", "r"]}
            rows={["1", "2", "3"].map((c) => [`Rated ${c} or lower`, fixed(r.shap.cutoff_sensitivity.mean_gaps_per_respondent[c], 1),
              c === "2" ? "–" : fixed(r.shap.cutoff_sensitivity.top5_overlap_with_cutoff_2[c], 2)])} />
        </div>
      </section>

      <Card className="mt-4 p-5 text-sm leading-[1.7] text-ink-2 sm:p-6">
        Trained with scikit-learn on an 80/20 split stratified by program, fixed seed 42. Encoders, occupation
        grouping, and imputed means are fitted on the training set inside the pipeline. Pipeline runtime{" "}
        <span className="num">{r.runtime_seconds}s</span>. Rebuild with <span className="num text-ink">python -m pipeline.train</span>.
      </Card>
    </Page>
  );
}
