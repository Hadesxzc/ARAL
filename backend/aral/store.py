"""Loads the reference files and the trained model once per process."""
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

import joblib

BACKEND = Path(__file__).resolve().parents[1]
REF = BACKEND / "data" / "reference"
MODEL_DIR = BACKEND / "model"


def _read(name: str):
    return json.loads((REF / name).read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def reference() -> dict:
    programs = _read("programs.json")
    competencies = _read("competencies.json")
    occupations = _read("occupations.json")
    catalog = _read("catalog.json")
    comp_by_id = {c["id"]: c for c in competencies}
    checklists = {}
    for p in programs:
        checklists[p["id"]] = [c for c in competencies
                               if c["kind"] != "program" or p["id"] in (c["programs"] or [])]
    by_comp: dict[str, list[dict]] = {}
    for entry in catalog:              # catalog order is the researchers' ranking
        for cid in entry["competencies"]:
            by_comp.setdefault(cid, []).append(entry)
    return {
        "programs": programs,
        "program_by_id": {p["id"]: p for p in programs},
        "competencies": competencies,
        "competency_by_id": comp_by_id,
        "competency_ids": [c["id"] for c in competencies],
        "checklists": checklists,
        "occupations": occupations,
        "occupation_by_code": {o["code"]: o for o in occupations},
        "catalog_by_id": {e["id"]: e for e in catalog},
        "catalog_by_competency": by_comp,
    }


@lru_cache(maxsize=1)
def model() -> dict:
    path = MODEL_DIR / "aral_model.joblib"
    if not path.exists():
        raise FileNotFoundError("Model not trained. Run: python -m pipeline.train")
    return joblib.load(path)


@lru_cache(maxsize=1)
def explainer():
    from aral.explain import make_explainer
    m = model()
    return make_explainer(m["pipeline"].named_steps["model"], m["background"], m["kind"])


@lru_cache(maxsize=1)
def report() -> dict:
    return json.loads((MODEL_DIR / "report.json").read_text(encoding="utf-8"))
