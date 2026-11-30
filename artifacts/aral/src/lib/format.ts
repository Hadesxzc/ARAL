export const score = (v: number | null | undefined) => (v == null || Number.isNaN(v) ? "–" : v.toFixed(2));
export const signed = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(3)}`;
export const pct = (v: number | null | undefined, digits = 0) =>
  v == null || Number.isNaN(v) ? "–" : `${(v * 100).toFixed(digits)}%`;
export const fixed = (v: number | null | undefined, digits = 3) =>
  v == null || Number.isNaN(v) ? "–" : v.toFixed(digits);

export const KIND_LABEL = {
  program: "Program outcome (CMO)",
  common: "Common to all programs (CMO)",
  emerging: "Emerging skill (WEF 2025)",
} as const;

export const MODEL_LABEL: Record<string, string> = {
  random_forest: "Random Forest",
  ridge: "Ridge regression",
  gradient_boosting: "Histogram gradient boosting",
};
