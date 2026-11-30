"""
SHAP explanations grouped the way the proposal reports them: one contribution for the degree
program (sum of its one-hot columns), one for the occupation, and one per competency (its
rating column plus its not-applicable indicator).
"""
from __future__ import annotations

import numpy as np

TREE_KINDS = ("random_forest", "gradient_boosting")


def make_explainer(model, background: np.ndarray, kind: str):
    import shap
    if kind in TREE_KINDS:
        # Interventional TreeSHAP with sampled training records as background data
        return shap.TreeExplainer(model, data=background, feature_perturbation="interventional")
    return shap.LinearExplainer(model, background)


def shap_values(explainer, X_encoded: np.ndarray) -> np.ndarray:
    try:
        vals = explainer.shap_values(X_encoded, check_additivity=False)
    except TypeError:
        vals = explainer.shap_values(X_encoded)
    return np.atleast_2d(np.asarray(vals))


def expected_value(explainer) -> float:
    return float(np.ravel(explainer.expected_value)[0])


def group_matrix(values: np.ndarray, feature_groups: list[tuple[str, str]]):
    """Return (program[n], occupation[n], competencies{id: [n]}) from a SHAP matrix."""
    n = values.shape[0]
    program = np.zeros(n)
    occupation = np.zeros(n)
    comps: dict[str, np.ndarray] = {}
    for j, (kind, key) in enumerate(feature_groups):
        col = values[:, j]
        if kind == "program":
            program += col
        elif kind == "occupation":
            occupation += col
        else:
            comps[key] = comps.get(key, np.zeros(n)) + col
    return program, occupation, comps
