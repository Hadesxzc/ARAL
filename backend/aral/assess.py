"""One assessment: encode, predict, explain, rank gaps, recommend. Nothing is stored."""
from __future__ import annotations

import numpy as np

from aral import store
from aral.encoding import record_from_assessment
from aral.explain import expected_value, group_matrix, shap_values
from aral.gaps import rank_gaps
from aral.recommend import recommend

MAX_GAPS = 5
EXPOSURE_VALUE = {"E0": 0.0, "E1": 1.0, "E2": 0.5}


class InvalidInput(ValueError):
    pass


def validate(program_id: str, psoc_code: str, ratings: dict[str, int]) -> None:
    ref = store.reference()
    if program_id not in ref["program_by_id"]:
        raise InvalidInput("Unknown degree program")
    if psoc_code not in ref["occupation_by_code"]:
        raise InvalidInput("Unknown PSOC unit group")
    expected = {c["id"] for c in ref["checklists"][program_id]}
    if set(ratings) != expected:
        missing = len(expected - set(ratings))
        extra = len(set(ratings) - expected)
        raise InvalidInput(f"Checklist incomplete: {missing} missing, {extra} not on this program's checklist")
    if any(not isinstance(v, int) or v < 1 or v > 5 for v in ratings.values()):
        raise InvalidInput("Ratings must be whole numbers from 1 to 5")


def occupation_profile(code: str, bundle: dict) -> dict:
    occ = store.reference()["occupation_by_code"][code]
    prof = bundle["occupation_profiles"].get(code, {"n": 0, "mean_score": None, "task_weights": None})
    weights = prof["task_weights"]
    tasks = []
    for t in occ["tasks"]:
        share = weights.get(t["id"], weights.get(str(t["id"]), 0.0)) if weights else None
        tasks.append({"id": t["id"], "text": t["text"], "exposure": t["label_human"], "share": share})
    if weights:
        tasks.sort(key=lambda t: t["share"], reverse=True)
    enc = bundle["pipeline"].named_steps["enc"]
    return {
        "n_respondents": prof["n"],
        "mean_score": prof["mean_score"],
        "localized": weights is not None,
        "encoded_as": enc.occupation_group(code),
        "eloundou_published": occ["eloundou_beta"],
        "tasks": tasks,
    }


PREVIEW_FILL = 3   # unrated items in a live preview count as "working" proficiency


def run(program_id: str, psoc_code: str, ratings: dict[str, int], preview: bool = False) -> dict:
    """preview=True: fill unrated checklist items with 3 and skip recommendations."""
    assumed: list[str] = []
    if preview:
        ref0 = store.reference()
        if program_id in ref0["program_by_id"]:
            checklist = [c["id"] for c in ref0["checklists"][program_id]]
            ratings = {k: v for k, v in ratings.items() if k in checklist}
            assumed = [c for c in checklist if c not in ratings]
            ratings = {**{c: PREVIEW_FILL for c in assumed}, **ratings}
    validate(program_id, psoc_code, ratings)
    ref = store.reference()
    bundle = store.model()
    program = ref["program_by_id"][program_id]
    occ = ref["occupation_by_code"][psoc_code]

    X = record_from_assessment(program_id, psoc_code, ratings, ref["competency_ids"])
    pipe = bundle["pipeline"]
    enc = pipe.named_steps["enc"]
    score = float(np.clip(pipe.predict(X)[0], 0, 1))

    explainer = store.explainer()
    sv = shap_values(explainer, enc.transform(X))
    prog_sv, occ_sv, comp_sv = group_matrix(sv, enc.feature_groups_)
    base = expected_value(explainer)
    user_shap = {cid: float(v[0]) for cid, v in comp_sv.items()}

    contributions = []
    for c in ref["checklists"][program_id]:
        contributions.append({"id": c["id"], "label": c["label"], "kind": c["kind"], "rating": ratings[c["id"]],
                              "shap": user_shap.get(c["id"], 0.0),
                              "lower_exposure": bool(bundle["competency_stats"].get(c["id"], {}).get("lower_exposure"))})
    contributions.sort(key=lambda r: abs(r["shap"]), reverse=True)
    off_checklist = float(sum(v for cid, v in user_shap.items() if cid not in ratings))

    gaps = rank_gaps(ratings, user_shap, bundle["competency_stats"])[:MAX_GAPS]
    comp_by_id = ref["competency_by_id"]
    for g in gaps:
        c = comp_by_id[g["id"]]
        g.update(label=c["label"], statement=c.get("statement"), kind=c["kind"], in_cmo=c["kind"] != "emerging")
    recs = [] if preview else recommend(gaps, program["name"], occ["title"])

    return {
        "preview": preview,
        "assumed": assumed,
        "program": {"id": program_id, "name": program["name"]},
        "occupation": {"code": psoc_code, "title": occ["title"], "sub_major": occ["sub_major"]},
        "score": score,
        "explanation": {
            "base_value": base,
            "program": float(prog_sv[0]),
            "occupation": float(occ_sv[0]),
            "competencies": contributions,
            "not_applicable_items": off_checklist,
            "model": bundle["kind"],
        },
        "gaps": gaps,
        "recommendations": recs,
        "occupation_profile": occupation_profile(psoc_code, bundle),
        "comparison": {"program_mean": float(bundle["program_means"].get(program_id, np.nan))},
        "notes": {"simulated_data": bundle["simulated"], "competency_evidence": bundle["competency_evidence"],
                  "program_evidence": bundle.get("program_evidence", "weak")},
    }
