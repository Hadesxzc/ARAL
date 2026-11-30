"""
Simulate the POARD graduate survey so the pipeline can run before data collection.

Everything downstream of this file (scoring, screening, training, SHAP, the app) follows
the proposal and will run unchanged on the real survey export. Only the respondents are
simulated: their program, occupation, which O*NET tasks they mark, how they divide their
week, and their 1-5 competency ratings.

The tasks and their exposure labels are real (Eloundou et al., O*NET 27.2).

How the simulated respondents behave (hidden from the model):
  * a "people and judgment" orientation raises ratings on interpersonal, leadership and
    judgment competencies and shifts time toward non-exposed (E0) tasks
  * a "digital" orientation raises ratings on AI, data and software competencies and shifts
    time toward exposed (E1, E2) tasks
The model has to recover these relationships from the ratings alone.

Outputs (backend/data/):
  poard.csv               one record per valid respondent (program, PSOC, ratings, scores)
  poard_task_shares.csv   each valid respondent's time share per O*NET task
  poard_screening.json    counts of excluded responses by reason

Run:  python -m pipeline.simulate_poard   (from backend/)
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd

BACKEND = Path(__file__).resolve().parents[1]
REF = BACKEND / "data" / "reference"
DATA = BACKEND / "data"

SEED = 42
RAW_PER_PROGRAM = 78          # before screening; the proposal targets 2,000 valid responses
EXPOSURE = {"alpha": {"E0": 0, "E1": 1, "E2": 0}, "beta": {"E0": 0, "E1": 1, "E2": 0.5},
            "gamma": {"E0": 0, "E1": 1, "E2": 1}}

PEOPLE_WORDS = ("manage", "lead", "counsel", "care", "assessment", "planning", "design", "community",
                "clinical", "rehab", "therapy", "investigation", "strategic", "entrepreneur", "emergency",
                "organizing", "casework", "facilitation", "group", "inclusive", "child", "customer",
                "events", "ethic", "teams", "talent", "leadership", "resilience", "creative", "heritage",
                "protection", "health education", "field")
DIGITAL_WORDS = ("data", "analytic", "programming", "software", "web", "cloud", "digital", "machine",
                 "database", "technology", "gis", "bim", "model", "simulation", "commerce", "social media",
                 "cad", "ai and", "network", "cyber", "embedded", "firmware", "automation")


def orientation_loadings(competencies: list[dict]) -> tuple[dict, dict]:
    people, digital = {}, {}
    for c in competencies:
        text = (c["label"] + " " + c.get("statement", "")).lower()
        people[c["id"]] = 0.75 if any(w in text for w in PEOPLE_WORDS) else 0.0
        digital[c["id"]] = 0.75 if any(w in text for w in DIGITAL_WORDS) else 0.0
    return people, digital


def main() -> None:
    rng = np.random.default_rng(SEED)
    programs = json.loads((REF / "programs.json").read_text(encoding="utf-8"))
    competencies = json.loads((REF / "competencies.json").read_text(encoding="utf-8"))
    occupations = {o["code"]: o for o in json.loads((REF / "occupations.json").read_text(encoding="utf-8"))}
    sim = json.loads((REF / "simulation_occupations.json").read_text(encoding="utf-8"))
    people_load, digital_load = orientation_loadings(competencies)

    shared = [c["id"] for c in competencies if c["kind"] in ("common", "emerging")]
    specific = {p["id"]: [c["id"] for c in competencies if c["programs"] and p["id"] in c["programs"]]
                for p in programs}
    all_comp_ids = [c["id"] for c in competencies]
    regions = ["NCR", "CALABARZON", "Central Luzon", "Cagayan Valley", "Central Visayas", "Western Visayas",
               "Davao Region", "Ilocos Region", "Northern Mindanao", "Bicol Region", "CAR", "Eastern Visayas"]

    records, shares_rows = [], []
    screening = {"raw": 0, "duplicate": 0, "too_fast": 0, "failed_attention_check": 0,
                 "psoc_not_linked_to_selected_onet": 0, "other_tasks_over_30_percent": 0}
    rid = 0
    for p in programs:
        dist = dict(sim["program_occupations"][p["id"]])
        in_field_total = sum(dist.values())
        off_share = sum(sim["off_field"].values())
        weights = {k: v / in_field_total * (1 - off_share) for k, v in dist.items()}
        for k, v in sim["off_field"].items():
            weights[k] = weights.get(k, 0) + v
        codes = list(weights)
        probs = np.array([weights[c] for c in codes])
        probs /= probs.sum()

        for _ in range(RAW_PER_PROGRAM):
            screening["raw"] += 1
            rid += 1
            # screening events at plausible online-survey rates
            u = rng.random()
            if u < 0.01:
                screening["duplicate"] += 1; continue
            if u < 0.03:
                screening["too_fast"] += 1; continue
            if u < 0.06:
                screening["failed_attention_check"] += 1; continue
            if u < 0.08:
                screening["psoc_not_linked_to_selected_onet"] += 1; continue

            code = rng.choice(codes, p=probs)
            occ = occupations[code]
            people = rng.normal()
            digital = rng.normal()
            general = rng.normal()

            # Competency ratings, 1-5, only for items on this program's checklist
            ratings = {}
            for cid in shared + specific[p["id"]]:
                latent = (0.45 * general + people_load[cid] * people + digital_load[cid] * digital
                          + rng.normal(0, 0.8))
                ratings[cid] = int(np.clip(np.round(3.1 + 0.85 * latent), 1, 5))

            # Tasks the respondent marks, then the split of a typical week
            tasks = occ["tasks"]
            marked = [t for t in tasks if rng.random() < 0.75]
            if len(marked) < 3:
                marked = list(rng.choice(tasks, size=min(3, len(tasks)), replace=False))
            e = np.array([EXPOSURE["beta"][t["label_human"]] for t in marked])
            tilt = np.exp(-0.9 * people * (e - 0.4) + 0.7 * digital * (e - 0.4))
            base = rng.dirichlet(np.full(len(marked), 1.6))
            w = base * tilt
            other = float(np.clip(rng.beta(1.5, 11.0), 0, 0.6))
            w = w / w.sum() * (1 - other)
            if other > 0.30:
                screening["other_tasks_over_30_percent"] += 1; continue

            w_rescaled = w / w.sum()   # "other tasks" excluded, shares rescaled to 1
            scores = {}
            for name, scale in EXPOSURE.items():
                scores[f"score_{name}"] = float(sum(wk * scale[t["label_human"]] for wk, t in zip(w_rescaled, marked)))
            scores["score_gpt4_beta"] = float(sum(wk * EXPOSURE["beta"][t["label_gpt4"]]
                                                  for wk, t in zip(w_rescaled, marked)))
            rec = {
                "respondent_id": f"R{rid:05d}",
                "program_id": p["id"],
                "psoc_code": code,
                "year_graduated": int(rng.integers(2021, 2026)),
                "region": regions[int(rng.integers(len(regions)))],
                "other_share": round(other, 4),
                **{k: round(v, 4) for k, v in scores.items()},
            }
            for cid in all_comp_ids:
                rec[f"c__{cid}"] = ratings.get(cid, np.nan)
            records.append(rec)
            for wk, t in zip(w_rescaled, marked):
                shares_rows.append({"respondent_id": rec["respondent_id"], "psoc_code": code,
                                    "task_id": t["id"], "share": round(float(wk), 5)})

    df = pd.DataFrame(records)
    pd.DataFrame(shares_rows).to_csv(DATA / "poard_task_shares.csv", index=False)
    df.to_csv(DATA / "poard.csv", index=False)
    screening["valid"] = len(df)
    screening["valid_per_program_min"] = int(df.groupby("program_id").size().min())
    screening["simulated"] = True
    (DATA / "poard_screening.json").write_text(json.dumps(screening, indent=1), encoding="utf-8")
    print(json.dumps(screening))
    print(df[["score_alpha", "score_beta", "score_gamma", "score_gpt4_beta"]].describe().round(3))


if __name__ == "__main__":
    main()
