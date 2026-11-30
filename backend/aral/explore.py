"""
Aggregates for the Occupations and Programs explorers. Built from POARD; any group with
fewer than five respondents is pooled or withheld, as the proposal's reporting rule requires.
"""
from __future__ import annotations

from functools import lru_cache

import pandas as pd

from aral import store
from aral.assess import occupation_profile

MIN_GROUP = 5


@lru_cache(maxsize=1)
def _poard() -> pd.DataFrame:
    return pd.read_csv(store.BACKEND / "data" / "poard.csv", dtype={"psoc_code": str},
                       usecols=["program_id", "psoc_code", "score_beta"])


def _mix(tasks: list[dict]) -> dict:
    shares = {"E1": 0.0, "E2": 0.0, "E0": 0.0}
    weighted = all(t["share"] is not None for t in tasks)
    for t in tasks:
        shares[t["exposure"]] += t["share"] if weighted else 1 / len(tasks)
    return shares


def occupations() -> list[dict]:
    bundle = store.model()
    out = []
    for o in store.reference()["occupations"]:
        prof = occupation_profile(o["code"], bundle)
        out.append({
            "code": o["code"], "title": o["title"], "sub_major": o["sub_major"], "major": o["major"],
            "n": prof["n_respondents"],
            "localized_score": prof["mean_score"] if prof["n_respondents"] >= MIN_GROUP else None,
            "eloundou_published": o["eloundou_beta"],
            "localized": prof["localized"],
            "mix": _mix(prof["tasks"]),
            "n_tasks": len(prof["tasks"]),
        })
    return out


def occupation(code: str) -> dict | None:
    o = store.reference()["occupation_by_code"].get(code)
    if not o:
        return None
    prof = occupation_profile(code, store.model())
    return {"code": code, "title": o["title"], "sub_major": o["sub_major"], "major": o["major"],
            "examples": o["examples"], "onet": o["onet"], "profile": prof, "mix": _mix(prof["tasks"])}


def programs() -> list[dict]:
    df = _poard()
    stats = df.groupby("program_id")["score_beta"].agg(["mean", "count"])
    out = []
    for p in store.reference()["programs"]:
        s = stats.loc[p["id"]] if p["id"] in stats.index else None
        out.append({"id": p["id"], "name": p["name"], "discipline_group": p["discipline_group"],
                    "n": int(s["count"]) if s is not None else 0,
                    "mean_score": float(s["mean"]) if s is not None else None})
    return out


def program(program_id: str) -> dict | None:
    ref = store.reference()
    p = ref["program_by_id"].get(program_id)
    if not p:
        return None
    df = _poard()
    sub = df[df["program_id"] == program_id]
    occ = ref["occupation_by_code"]
    counts = sub.groupby("psoc_code")["score_beta"].agg(["count", "mean"]).sort_values("count", ascending=False)
    mix, other_n = [], 0
    for code, row in counts.iterrows():
        if row["count"] >= MIN_GROUP:
            mix.append({"code": code, "title": occ[code]["title"], "n": int(row["count"]), "mean_score": float(row["mean"])})
        else:
            other_n += int(row["count"])
    report = store.report()
    checklist = ref["checklists"][program_id]
    return {
        "id": program_id, "name": p["name"], "discipline_group": p["discipline_group"],
        "cmo_reference": p["cmo_reference"], "cmo_reference_verified": p["cmo_reference_verified"],
        "n": int(len(sub)), "mean_score": float(sub["score_beta"].mean()) if len(sub) else None,
        "occupations": mix, "other_occupations_n": other_n,
        "checklist_counts": {k: sum(1 for c in checklist if c["kind"] == k) for k in ("program", "common", "emerging")},
        "curriculum_flags": report["curriculum_flags"].get(program_id, []),
    }
