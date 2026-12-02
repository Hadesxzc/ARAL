"""
Model Development and Validation (proposal, Objective 2).

  1. Split POARD 80/20, stratified by degree program, before computing anything from it.
  2. Tune Random Forest, ridge regression, and histogram gradient boosting with 5-fold CV
     on the training set. Every learned step sits inside the pipeline.
  3. Keep Random Forest unless another model has a lower CV RMSE and the 95% CI of the
     difference excludes zero.
  4. Evaluate once on the test set against three baselines (training mean, occupation mean,
     ridge), with 2,000 paired bootstrap resamples.
  5. Train three feature-set versions to measure what the competency ratings add.
  6. SHAP: competency contributions apart from program and occupation; Spearman rule for
     "associated with lower exposure"; curriculum flags; gap cutoff sensitivity.
  7. Sensitivity: other seeds, alpha/gamma/GPT-4 labels, disputed crosswalk links,
     localized vs non-localized occupation scores.

Outputs (backend/model/): aral_model.joblib (pipeline + explainer inputs), report.json

Run:  python -m pipeline.train   (from backend/)
"""
from __future__ import annotations

import json
import os
import time
from pathlib import Path

os.environ.setdefault("LOKY_MAX_CPU_COUNT", "4")  # avoids a slow core-count probe on Windows

import joblib
import numpy as np
import pandas as pd
from scipy.stats import spearmanr, wilcoxon
from sklearn.ensemble import HistGradientBoostingRegressor, RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import GridSearchCV, KFold, cross_val_predict, train_test_split
from sklearn.pipeline import Pipeline

from aral.encoding import PREFIX, AralEncoder
from aral.explain import TREE_KINDS, expected_value, group_matrix, make_explainer, shap_values
from aral.gaps import rank_gaps

BACKEND = Path(__file__).resolve().parents[1]
DATA = BACKEND / "data"
REF = DATA / "reference"
MODEL_DIR = BACKEND / "model"

SEED = 42
OTHER_SEEDS = [7, 13, 21, 99]
N_BOOT = 2000
N_BACKGROUND = 200
TARGET = "score_beta"

GRIDS = {
    "random_forest": {"model__min_samples_leaf": [2, 5], "model__max_features": [0.2, 0.4]},
    "ridge": {"model__alpha": [0.3, 3.0, 30.0]},
    "gradient_boosting": {"model__learning_rate": [0.05, 0.1], "model__max_leaf_nodes": [15, 31]},
}


def make_pipeline(kind: str, seed: int = SEED, **features) -> Pipeline:
    if kind == "random_forest":
        model = RandomForestRegressor(n_estimators=300, random_state=seed, n_jobs=-1)
        enc = AralEncoder(na_strategy="constant", **features)
    elif kind == "gradient_boosting":
        model = HistGradientBoostingRegressor(max_iter=400, random_state=seed)
        enc = AralEncoder(na_strategy="constant", **features)
    else:
        model = Ridge()
        enc = AralEncoder(na_strategy="mean", **features)
    return Pipeline([("enc", enc), ("model", model)])


def rmse(y, p) -> float:
    return float(np.sqrt(mean_squared_error(y, p)))


def metrics(y, p) -> dict:
    return {"rmse": rmse(y, p), "mae": float(mean_absolute_error(y, p)), "r2": float(r2_score(y, p))}


def paired_bootstrap(y, p_ref, p_new, rng, n=N_BOOT) -> dict:
    """Improvement of p_new over p_ref (positive = p_new has lower error), with 95% CI."""
    y, p_ref, p_new = map(np.asarray, (y, p_ref, p_new))
    idx = rng.integers(0, len(y), size=(n, len(y)))
    out = {}
    for name, fn in (("rmse", lambda a, b: np.sqrt(np.mean((a - b) ** 2, axis=1))),
                     ("mae", lambda a, b: np.mean(np.abs(a - b), axis=1))):
        d = fn(y[idx], p_ref[idx]) - fn(y[idx], p_new[idx])
        point = float(fn(y[None, :], p_ref[None, :])[0] - fn(y[None, :], p_new[None, :])[0])
        out[name] = {"improvement": point, "ci95": [float(np.percentile(d, 2.5)), float(np.percentile(d, 97.5))]}
    return out


def bootstrap_metric_ci(y, p, rng, n=N_BOOT) -> dict:
    y, p = np.asarray(y), np.asarray(p)
    idx = rng.integers(0, len(y), size=(n, len(y)))
    r = np.sqrt(np.mean((y[idx] - p[idx]) ** 2, axis=1))
    m = np.mean(np.abs(y[idx] - p[idx]), axis=1)
    return {"rmse_ci95": [float(np.percentile(r, 2.5)), float(np.percentile(r, 97.5))],
            "mae_ci95": [float(np.percentile(m, 2.5)), float(np.percentile(m, 97.5))]}


def main() -> None:
    t0 = time.time()
    rng = np.random.default_rng(SEED)
    poard = pd.read_csv(DATA / "poard.csv", dtype={"psoc_code": str})
    programs = json.loads((REF / "programs.json").read_text(encoding="utf-8"))
    competencies = json.loads((REF / "competencies.json").read_text(encoding="utf-8"))
    occupations = json.loads((REF / "occupations.json").read_text(encoding="utf-8"))
    mapping_log = json.loads((REF / "mapping_log.json").read_text(encoding="utf-8"))
    screening = json.loads((DATA / "poard_screening.json").read_text(encoding="utf-8"))
    comp_by_id = {c["id"]: c for c in competencies}
    prog_by_id = {p["id"]: p for p in programs}
    occ_by_code = {o["code"]: o for o in occupations}

    comp_cols = [c for c in poard.columns if c.startswith(PREFIX)]
    feat_cols = ["program_id", "psoc_code"] + comp_cols
    X, y = poard[feat_cols], poard[TARGET].to_numpy()

    # 1. Split before anything is learned ----------------------------------------------
    X_tr, X_te, y_tr, y_te, i_tr, i_te = train_test_split(
        X, y, np.arange(len(y)), test_size=0.2, random_state=SEED, stratify=poard["program_id"])
    folds = KFold(n_splits=5, shuffle=True, random_state=SEED)

    # 2. Tune ---------------------------------------------------------------------------
    tuned, oof = {}, {}
    for kind, grid in GRIDS.items():
        gs = GridSearchCV(make_pipeline(kind), grid, cv=folds, scoring="neg_root_mean_squared_error", n_jobs=1)
        gs.fit(X_tr, y_tr)
        tuned[kind] = {"best_params": {k.replace("model__", ""): v for k, v in gs.best_params_.items()},
                       "cv_rmse": float(-gs.best_score_), "estimator": gs.best_estimator_}
        oof[kind] = cross_val_predict(gs.best_estimator_, X_tr, y_tr, cv=folds)
        print(f"{kind:18s} CV RMSE {tuned[kind]['cv_rmse']:.4f}  {gs.best_params_}")

    # 3. Selection rule -----------------------------------------------------------------
    selected = "random_forest"
    comparison = {}
    for kind in ("ridge", "gradient_boosting"):
        cmp = paired_bootstrap(y_tr, oof["random_forest"], oof[kind], rng)["rmse"]
        comparison[kind] = cmp
        if cmp["improvement"] > 0 and cmp["ci95"][0] > 0:
            if selected == "random_forest" or tuned[kind]["cv_rmse"] < tuned[selected]["cv_rmse"]:
                selected = kind
    final = tuned[selected]["estimator"]
    print("selected:", selected)

    # 4. Test set, used once --------------------------------------------------------------
    p_model = final.predict(X_te)
    enc_tr = final.named_steps["enc"]
    occ_group_tr = X_tr["psoc_code"].map(enc_tr.occupation_group)
    occ_means = pd.Series(y_tr).groupby(occ_group_tr.to_numpy()).mean()
    p_mean = np.full(len(y_te), y_tr.mean())
    p_occ = X_te["psoc_code"].map(enc_tr.occupation_group).map(occ_means).fillna(y_tr.mean()).to_numpy()
    p_ridge = tuned["ridge"]["estimator"].predict(X_te)
    test = {"selected": metrics(y_te, p_model) | bootstrap_metric_ci(y_te, p_model, rng)}
    baselines = {}
    for name, p in (("training_mean", p_mean), ("occupation_mean", p_occ), ("ridge", p_ridge)):
        baselines[name] = {"test": metrics(y_te, p), "improvement_of_selected": paired_bootstrap(y_te, p, p_model, rng)}
    passes = all(test["selected"]["rmse"] < b["test"]["rmse"] and test["selected"]["mae"] < b["test"]["mae"]
                 for k, b in baselines.items() if not (k == "ridge" and selected == "ridge")) and test["selected"]["r2"] > 0

    # Discipline groups
    groups = poard["program_id"].map(lambda p: prog_by_id[p]["discipline_group"]).to_numpy()[i_te]
    by_group = {}
    for g in sorted(set(groups)):
        m = groups == g
        by_group[g] = {"n_test": int(m.sum()), **metrics(y_te[m], p_model[m]),
                       **bootstrap_metric_ci(y_te[m], p_model[m], rng)}

    # 5. Feature-set versions -----------------------------------------------------------
    params = {f"model__{k}": v for k, v in tuned[selected]["best_params"].items()}
    versions, version_preds = {}, {}
    for name, feats in (("program_and_occupation", dict(use_competencies=False)),
                        ("program_and_competencies", dict(use_occupation=False)),
                        ("occupation_and_competencies", dict(use_program=False)),
                        ("all_features", {})):
        pipe = make_pipeline(selected, **feats).set_params(**params)
        cv = -np.mean(cross_val_score_rmse(pipe, X_tr, y_tr, folds))
        pipe.fit(X_tr, y_tr)
        version_preds[name] = pipe.predict(X_te)
        versions[name] = {"cv_rmse": float(cv), "test": metrics(y_te, version_preds[name])}
    added = paired_bootstrap(y_te, version_preds["program_and_occupation"], version_preds["all_features"], rng)
    rel = added["rmse"]["improvement"] / versions["program_and_occupation"]["test"]["rmse"]
    competency_evidence = "weak" if (added["rmse"]["ci95"][0] <= 0 or rel < 0.05) else "supported"
    # Does the degree add anything once the job and skill ratings are known?
    prog_added = paired_bootstrap(y_te, version_preds["occupation_and_competencies"], version_preds["all_features"], rng)
    prog_rel = prog_added["rmse"]["improvement"] / versions["occupation_and_competencies"]["test"]["rmse"]
    program_evidence = "weak" if (prog_added["rmse"]["ci95"][0] <= 0 or prog_rel < 0.02) else "supported"

    # 6. SHAP ---------------------------------------------------------------------------
    Xe_tr = enc_tr.transform(X_tr)
    bg_idx = np.random.default_rng(SEED).choice(len(Xe_tr), size=min(N_BACKGROUND, len(Xe_tr)), replace=False)
    background = Xe_tr[bg_idx]
    explainer = make_explainer(final.named_steps["model"], background, selected)
    ts = time.time()
    sv_tr = shap_values(explainer, Xe_tr)
    print(f"SHAP on {len(Xe_tr)} training records: {time.time() - ts:.0f}s")
    base_value = expected_value(explainer)
    prog_sv, occ_sv, comp_sv = group_matrix(sv_tr, enc_tr.feature_groups_)

    comp_stats, importance = {}, []
    importance.append({"feature": "program", "label": "Degree program", "kind": "program",
                       "mean_abs_shap": float(np.mean(np.abs(prog_sv)))})
    importance.append({"feature": "occupation", "label": "PSOC occupation", "kind": "occupation",
                       "mean_abs_shap": float(np.mean(np.abs(occ_sv)))})
    for cid, vals in comp_sv.items():
        ratings = X_tr[PREFIX + cid].to_numpy()
        rated = ~np.isnan(ratings)
        entry = {"n_raters": int(rated.sum()), "rho": None, "p_value": None, "lower_exposure": False,
                 "mean_shap_high": None, "mean_abs_shap": float(np.mean(np.abs(vals)))}
        if rated.sum() >= 10 and np.std(vals[rated]) > 0 and np.std(ratings[rated]) > 0:
            rho, pval = spearmanr(ratings[rated], vals[rated])
            entry.update(rho=float(rho), p_value=float(pval), lower_exposure=bool(rho < 0))
        high = rated & (ratings >= 4)
        if high.sum() > 0:
            entry["mean_shap_high"] = float(vals[high].mean())
        comp_stats[cid] = entry
        importance.append({"feature": cid, "label": comp_by_id[cid]["label"], "kind": comp_by_id[cid]["kind"],
                           "mean_abs_shap": entry["mean_abs_shap"], "rho": entry["rho"],
                           "lower_exposure": entry["lower_exposure"]})
    importance.sort(key=lambda r: r["mean_abs_shap"], reverse=True)

    # Curriculum flags: lower-exposure competencies absent from the CMO, or rated low on average
    flags = {}
    for p in programs:
        rows = X_tr["program_id"] == p["id"]
        items = []
        for cid, st in comp_stats.items():
            c = comp_by_id[cid]
            on_checklist = c["kind"] != "program" or p["id"] in (c["programs"] or [])
            if not (on_checklist and st["lower_exposure"]):
                continue
            mean_rating = float(X_tr.loc[rows, PREFIX + cid].mean())
            reasons = []
            if c["kind"] == "emerging":
                reasons.append("not in CMO")
            if mean_rating < 3.0:
                reasons.append("rated low on average")
            if reasons:
                items.append({"id": cid, "label": c["label"], "kind": c["kind"], "mean_rating": round(mean_rating, 2),
                              "rho": st["rho"], "reasons": reasons})
        items.sort(key=lambda r: r["rho"])
        flags[p["id"]] = items

    # Gap cutoff sensitivity on the test set
    Xe_te = enc_tr.transform(X_te)
    sv_te = shap_values(explainer, Xe_te)
    _, _, comp_te = group_matrix(sv_te, enc_tr.feature_groups_)
    overlap = {1: [], 3: []}
    n_gaps = {1: [], 2: [], 3: []}
    for r in range(len(X_te)):
        ratings = {c[len(PREFIX):]: int(v) for c, v in X_te.iloc[r][comp_cols].items() if not pd.isna(v)}
        user = {cid: float(v[r]) for cid, v in comp_te.items()}
        tops = {}
        for cut in (1, 2, 3):
            g = rank_gaps(ratings, user, comp_stats, cutoff=cut)
            n_gaps[cut].append(len(g))
            tops[cut] = {x["id"] for x in g[:5]}
        if tops[2]:
            for cut in (1, 3):
                overlap[cut].append(len(tops[cut] & tops[2]) / len(tops[2]))
    cutoff_sensitivity = {
        "mean_gaps_per_respondent": {str(k): float(np.mean(v)) for k, v in n_gaps.items()},
        "top5_overlap_with_cutoff_2": {str(k): float(np.mean(v)) if v else None for k, v in overlap.items()},
    }

    # 7. Sensitivity --------------------------------------------------------------------
    seeds = {}
    for s in OTHER_SEEDS:
        a, b, ya, yb = train_test_split(X, y, test_size=0.2, random_state=s, stratify=poard["program_id"])
        pipe = make_pipeline(selected, seed=s).set_params(**params).fit(a, ya)
        seeds[str(s)] = metrics(yb, pipe.predict(b))

    labels = {}
    for measure in ("score_alpha", "score_beta", "score_gamma", "score_gpt4_beta"):
        ym = poard[measure].to_numpy()
        pipe = make_pipeline(selected).set_params(**params).fit(X_tr, ym[i_tr])
        labels[measure] = {"mean_score": float(ym.mean()), "test": metrics(ym[i_te], pipe.predict(X_te))}

    # Disputed crosswalk links: reassign respondents whose tasks come from a disputed O*NET code
    shares = pd.read_csv(DATA / "poard_task_shares.csv", dtype={"psoc_code": str})
    task_onet = {t["id"]: t["onet"] for o in occupations for t in o["tasks"]}
    shares["onet"] = shares["task_id"].map(task_onet)
    disputed = {(m["onet_code"], m["psoc_code"]): m["alternative_psoc"] for m in mapping_log if m["disputed"]}
    main_onet = (shares.assign(w=shares["share"]).groupby(["respondent_id", "onet"])["w"].sum()
                 .reset_index().sort_values("w").groupby("respondent_id").tail(1).set_index("respondent_id")["onet"])
    alt_codes = poard["psoc_code"].copy()
    moved = 0
    for i, row in poard.iterrows():
        alt = disputed.get((main_onet.get(row["respondent_id"]), row["psoc_code"]))
        if alt:
            alt_codes.iloc[i] = alt
            moved += 1
    X_alt = X.assign(psoc_code=alt_codes)
    pipe = make_pipeline(selected).set_params(**params).fit(X_alt.iloc[i_tr], y_tr)
    mapping_sensitivity = {"respondents_reassigned": moved,
                           "test_main": test["selected"]["rmse"],
                           "test_alternative": rmse(y_te, pipe.predict(X_alt.iloc[i_te])),
                           "disputed_links": [{"onet": k[0], "psoc": k[1], "alternative": v} for k, v in disputed.items()]}

    # Localized vs non-localized occupation scores
    occ_n = poard.groupby("psoc_code").size()
    beta = {"E0": 0.0, "E1": 1.0, "E2": 0.5}
    rows_loc = []
    for code, n in occ_n.items():
        if n < 5:
            continue
        o = occ_by_code[code]
        rows_loc.append({"code": code, "title": o["title"], "n": int(n),
                         "localized": float(poard.loc[poard["psoc_code"] == code, TARGET].mean()),
                         "equal_weight": float(np.mean([beta[t["label_human"]] for t in o["tasks"]])),
                         "eloundou_published": o["eloundou_beta"]})
    loc = pd.DataFrame(rows_loc)
    localization = {"occupations": rows_loc, "tests": {}}
    for other in ("equal_weight", "eloundou_published"):
        d = (loc["localized"] - loc[other]).to_numpy()
        stat, pval = wilcoxon(loc["localized"], loc[other])
        boot = [np.median(rng.choice(d, size=len(d))) for _ in range(N_BOOT)]
        localization["tests"][other] = {"median_difference": float(np.median(d)),
                                        "ci95": [float(np.percentile(boot, 2.5)), float(np.percentile(boot, 97.5))],
                                        "wilcoxon_statistic": float(stat), "p_value": float(pval)}
    localization["tests"]["importance_weighted"] = {"status": "pending: needs the O*NET Task Ratings file"}

    # Occupation profiles for the app: localized task weights (descriptive, all respondents)
    occ_profiles = {}
    for o in occupations:
        sub = shares[shares["psoc_code"] == o["code"]]
        n = int(occ_n.get(o["code"], 0))
        means = (sub.groupby("task_id")["share"].sum() / max(n, 1)) if n else pd.Series(dtype=float)
        total = float(means.sum()) or 1.0
        occ_profiles[o["code"]] = {
            "n": n,
            "mean_score": float(poard.loc[poard["psoc_code"] == o["code"], TARGET].mean()) if n else None,
            "task_weights": {int(k): float(v / total) for k, v in means.items()} if n >= 5 else None,
        }

    program_means = poard.groupby("program_id")[TARGET].mean().to_dict()

    # Save ------------------------------------------------------------------------------
    MODEL_DIR.mkdir(exist_ok=True)
    bundle = {
        "pipeline": final, "kind": selected, "background": background, "base_value": base_value,
        "competency_stats": comp_stats, "occupation_profiles": occ_profiles,
        "program_means": program_means, "competency_evidence": competency_evidence,
        "program_evidence": program_evidence,
        "target": TARGET, "simulated": bool(screening.get("simulated")),
    }
    joblib.dump(bundle, MODEL_DIR / "aral_model.joblib", compress=3)

    report = {
        "simulated_data": bool(screening.get("simulated")),
        "dataset": {"screening": screening, "n_train": int(len(y_tr)), "n_test": int(len(y_te)),
                    "n_programs": int(poard["program_id"].nunique()),
                    "n_occupations": int(poard["psoc_code"].nunique()),
                    "occupations_pooled_to_sub_major": [g for g in enc_tr.occupation_groups_ if g.startswith("SM")],
                    "score_summary": poard[TARGET].describe().round(4).to_dict()},
        "tuning": {k: {"best_params": v["best_params"], "cv_rmse": v["cv_rmse"]} for k, v in tuned.items()},
        "model_comparison": {"rule": "Keep Random Forest unless another model has lower CV RMSE and the 95% CI of the difference excludes zero",
                             "improvement_over_random_forest": comparison, "selected": selected},
        "test": test, "baselines": baselines, "model_check_met": bool(passes),
        "by_discipline_group": by_group,
        "feature_set_versions": versions,
        "competency_added_value": {**added, "relative_rmse_improvement": float(rel), "evidence": competency_evidence},
        "program_added_value": {**prog_added, "relative_rmse_improvement": float(prog_rel), "evidence": program_evidence},
        "shap": {"base_value": base_value, "global_importance": importance[:25],
                 "n_lower_exposure": int(sum(s["lower_exposure"] for s in comp_stats.values())),
                 "cutoff_sensitivity": cutoff_sensitivity},
        "curriculum_flags": flags,
        "sensitivity": {"seeds": seeds, "exposure_measures": labels, "mapping": mapping_sensitivity},
        "localization": localization,
        "runtime_seconds": round(time.time() - t0, 1),
    }
    (MODEL_DIR / "report.json").write_text(json.dumps(report, indent=1), encoding="utf-8")
    print(json.dumps({"test": test["selected"], "model_check_met": passes, "competency_evidence": competency_evidence,
                      "program_evidence": program_evidence,
                      "versions": {k: round(v["test"]["rmse"], 4) for k, v in versions.items()},
                      "n_lower_exposure": report["shap"]["n_lower_exposure"]}, indent=1))
    print(f"done in {report['runtime_seconds']}s")


def cross_val_score_rmse(pipe, X, y, folds):
    from sklearn.model_selection import cross_val_score
    return cross_val_score(pipe, X, y, cv=folds, scoring="neg_root_mean_squared_error")


if __name__ == "__main__":
    main()
