"""
Skill gaps, as defined in the proposal.

A competency is "associated with lower exposure" when, among training respondents who rated
it, the Spearman correlation between its ratings and its SHAP values is negative.

For one user, a gap is such a competency rated at or below the cutoff (2 by default, the
levels below working proficiency). Gaps are ranked by the user's SHAP value for the
competency minus its mean SHAP value among training respondents who rated it 4 or 5.
"""
from __future__ import annotations

DEFAULT_CUTOFF = 2


def rank_gaps(ratings: dict[str, int], user_shap: dict[str, float], competency_stats: dict[str, dict],
              cutoff: int = DEFAULT_CUTOFF) -> list[dict]:
    gaps = []
    for cid, rating in ratings.items():
        stats = competency_stats.get(cid)
        if not stats or not stats.get("lower_exposure") or rating > cutoff:
            continue
        ref = stats.get("mean_shap_high")
        if ref is None:
            continue
        gaps.append({"id": cid, "rating": int(rating),
                     "impact": float(user_shap.get(cid, 0.0) - ref)})
    gaps.sort(key=lambda g: g["impact"], reverse=True)
    return gaps
