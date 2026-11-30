"""
Feature encoding shared by training and the app, so an assessment is encoded exactly as
the training records were.

Inputs per record: program_id, psoc_code, and one column per competency named c__<id>
holding a 1-5 rating or NaN when the competency is not on the respondent's checklist.

Encoding (fitted on the training set only):
  * program            one-hot
  * occupation         one-hot; occupations with fewer than MIN_OCCUPATION_N training
                       respondents, and occupations never seen in training, are encoded
                       through their PSOC sub-major group ("SM21", ...)
  * competency rating  the rating, or a constant outside 1-5 when not applicable (trees),
                       or the training mean (ridge)
  * not-applicable     a 0/1 indicator for every competency that can be missing
"""
from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.base import BaseEstimator, TransformerMixin

MIN_OCCUPATION_N = 5
NA_CONSTANT = -1.0
PREFIX = "c__"


def sub_major(code: str) -> str:
    return f"SM{str(code)[:2]}"


class AralEncoder(BaseEstimator, TransformerMixin):
    def __init__(self, use_program=True, use_occupation=True, use_competencies=True, na_strategy="constant"):
        self.use_program = use_program
        self.use_occupation = use_occupation
        self.use_competencies = use_competencies
        self.na_strategy = na_strategy

    # -- fitting ------------------------------------------------------------------------
    def fit(self, X: pd.DataFrame, y=None):
        X = pd.DataFrame(X)
        self.programs_ = sorted(X["program_id"].unique())
        counts = X["psoc_code"].astype(str).value_counts()
        self.kept_occupations_ = sorted(counts[counts >= MIN_OCCUPATION_N].index)
        groups = X["psoc_code"].astype(str).map(self.occupation_group)
        self.occupation_groups_ = sorted(groups.unique())
        self.comp_cols_ = sorted(c for c in X.columns if c.startswith(PREFIX))
        self.na_cols_ = [c for c in self.comp_cols_ if X[c].isna().any()]
        self.means_ = {c: float(X[c].mean()) for c in self.comp_cols_}
        self._build_names()
        return self

    def occupation_group(self, code: str) -> str:
        code = str(code)
        return code if code in getattr(self, "kept_occupations_", []) else sub_major(code)

    def _build_names(self):
        names, groups = [], []
        if self.use_program:
            for p in self.programs_:
                names.append(f"program={p}"); groups.append(("program", p))
        if self.use_occupation:
            for g in self.occupation_groups_:
                names.append(f"occupation={g}"); groups.append(("occupation", g))
        if self.use_competencies:
            for c in self.comp_cols_:
                names.append(c); groups.append(("competency", c[len(PREFIX):]))
            for c in self.na_cols_:
                names.append(f"na__{c[len(PREFIX):]}"); groups.append(("competency", c[len(PREFIX):]))
        self.feature_names_ = names
        self.feature_groups_ = groups

    # -- transform ----------------------------------------------------------------------
    def transform(self, X: pd.DataFrame) -> np.ndarray:
        X = pd.DataFrame(X)
        parts = []
        if self.use_program:
            parts.append((X["program_id"].to_numpy()[:, None] == np.array(self.programs_)[None, :]).astype(float))
        if self.use_occupation:
            g = X["psoc_code"].astype(str).map(self.occupation_group).to_numpy()
            parts.append((g[:, None] == np.array(self.occupation_groups_)[None, :]).astype(float))
        if self.use_competencies:
            comp = X.reindex(columns=self.comp_cols_).astype(float)
            na = comp.isna()
            if self.na_strategy == "constant":
                filled = comp.fillna(NA_CONSTANT)
            else:
                filled = comp.fillna(pd.Series(self.means_))
            parts.append(filled.to_numpy())
            parts.append(na[self.na_cols_].to_numpy().astype(float))
        return np.hstack(parts)

    def get_feature_names_out(self, input_features=None):
        return np.array(self.feature_names_)


def record_from_assessment(program_id: str, psoc_code: str, ratings: dict[str, int],
                           competency_ids: list[str]) -> pd.DataFrame:
    """One-row frame in the training layout; competencies not rated are not applicable."""
    row = {"program_id": program_id, "psoc_code": str(psoc_code)}
    for cid in competency_ids:
        row[PREFIX + cid] = float(ratings[cid]) if cid in ratings else np.nan
    return pd.DataFrame([row])
