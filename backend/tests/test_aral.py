"""
Automated unit, API, and model tests (proposal, Objective 4):
input encoding, occupation search, prediction endpoint, SHAP output, gap ranking,
catalog check, and fallback path.

Run:  python -m pytest -q   (from backend/)
"""
import math

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from aral import recommend, store
from aral.api import app
from aral.encoding import NA_CONSTANT, PREFIX, AralEncoder, record_from_assessment
from aral.gaps import rank_gaps

client = TestClient(app)


@pytest.fixture(autouse=True)
def no_gemini(monkeypatch):
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)


def full_ratings(program_id, value=3):
    return {c["id"]: value for c in store.reference()["checklists"][program_id]}


# -- encoding --------------------------------------------------------------------------
def _frame():
    rows = []
    for i in range(12):
        rows.append({"program_id": "a" if i % 2 else "b", "psoc_code": "2411" if i < 6 else "4222",
                     f"{PREFIX}x": float(i % 5 + 1), f"{PREFIX}y": np.nan if i % 2 else 3.0})
    rows.append({"program_id": "a", "psoc_code": "2512", f"{PREFIX}x": 2.0, f"{PREFIX}y": np.nan})
    return pd.DataFrame(rows)


def test_rare_and_unseen_occupations_use_sub_major_group():
    enc = AralEncoder().fit(_frame())
    assert enc.occupation_group("2411") == "2411"
    assert enc.occupation_group("2512") == "SM25"      # 1 respondent, pooled
    assert enc.occupation_group("2513") == "SM25"      # never seen


def test_not_applicable_is_not_coded_as_zero():
    df = _frame()
    enc = AralEncoder(na_strategy="constant").fit(df)
    Xe = enc.transform(df)
    names = list(enc.feature_names_)
    y_col, na_col = names.index(f"{PREFIX}y"), names.index("na__y")
    assert Xe[1, y_col] == NA_CONSTANT and Xe[1, na_col] == 1
    assert Xe[0, y_col] == 3.0 and Xe[0, na_col] == 0
    ridge = AralEncoder(na_strategy="mean").fit(df).transform(df)
    assert ridge[1, y_col] == pytest.approx(3.0)


def test_assessment_record_marks_unrated_competencies_as_missing():
    X = record_from_assessment("p", "2411", {"x": 4}, ["x", "y"])
    assert X.loc[0, f"{PREFIX}x"] == 4 and math.isnan(X.loc[0, f"{PREFIX}y"])


# -- occupation search -----------------------------------------------------------------
def test_search_tolerates_misspelling_and_word_order():
    codes = [r["code"] for r in client.get("/api/occupations/search", params={"q": "call centre agnet"}).json()]
    assert "4222" in codes[:2]
    codes = [r["code"] for r in client.get("/api/occupations/search", params={"q": "nurse staff"}).json()]
    assert codes[0] == "2221"


def test_search_returns_at_most_five():
    assert len(client.get("/api/occupations/search", params={"q": "engineer"}).json()) <= 5


def test_browse_reaches_unit_groups():
    tree = client.get("/api/occupations/browse").json()
    units = [u for m in tree for s in m["sub_majors"] for u in s["unit_groups"]]
    assert len(units) == len(store.reference()["occupations"])


# -- prediction endpoint ---------------------------------------------------------------
def test_assessment_returns_score_explanation_gaps():
    r = client.post("/api/assessments", json={"program_id": "bs-accountancy", "psoc_code": "4311",
                                              "ratings": full_ratings("bs-accountancy", 2)})
    assert r.status_code == 200, r.text
    body = r.json()
    assert 0 <= body["score"] <= 1
    ex = body["explanation"]
    total = ex["base_value"] + ex["program"] + ex["occupation"] + sum(c["shap"] for c in ex["competencies"]) \
        + ex["not_applicable_items"]
    assert total == pytest.approx(body["score"], abs=0.02)   # SHAP adds up (clip aside)
    assert all(g["rating"] <= 2 for g in body["gaps"])


def test_incomplete_checklist_is_rejected():
    ratings = full_ratings("bs-nursing")
    ratings.pop(next(iter(ratings)))
    r = client.post("/api/assessments", json={"program_id": "bs-nursing", "psoc_code": "2221", "ratings": ratings})
    assert r.status_code == 422


@pytest.mark.parametrize("payload", [
    {"program_id": "bs-astrology", "psoc_code": "2221", "ratings": {}},
    {"program_id": "bs-nursing", "psoc_code": "9999", "ratings": {}},
    {"program_id": "bs-nursing", "psoc_code": "22A1", "ratings": {}},
])
def test_unknown_inputs_are_rejected(payload):
    assert client.post("/api/assessments", json=payload).status_code == 422


def test_out_of_range_rating_is_rejected():
    ratings = full_ratings("bs-nursing")
    ratings[next(iter(ratings))] = 6
    r = client.post("/api/assessments", json={"program_id": "bs-nursing", "psoc_code": "2221", "ratings": ratings})
    assert r.status_code == 422


# -- gap ranking -----------------------------------------------------------------------
def test_gap_rule():
    stats = {"a": {"lower_exposure": True, "mean_shap_high": -0.02},
             "b": {"lower_exposure": True, "mean_shap_high": -0.01},
             "c": {"lower_exposure": False, "mean_shap_high": -0.05},
             "d": {"lower_exposure": True, "mean_shap_high": -0.02}}
    ratings = {"a": 1, "b": 2, "c": 1, "d": 3}
    shap = {"a": 0.03, "b": 0.00, "c": 0.04, "d": 0.05}
    gaps = rank_gaps(ratings, shap, stats)
    assert [g["id"] for g in gaps] == ["a", "b"]          # c not lower-exposure, d above cutoff
    assert gaps[0]["impact"] == pytest.approx(0.05)


# -- catalog check and fallback --------------------------------------------------------
def _gap(cid="wef_ai_big_data"):
    return [{"id": cid, "label": "AI and big data", "rating": 1}]


def test_fallback_when_no_api_key():
    out = recommend.recommend(_gap(), "BS Accountancy", "Accountants")
    assert out[0]["source"] == "fallback" and out[0]["courses"]


@pytest.fixture
def with_key(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")


def test_unknown_course_ids_are_rejected(monkeypatch, with_key):
    monkeypatch.setattr(recommend, "_ask_gemini", lambda *a: {"recommendations": [
        {"gap_id": "wef_ai_big_data", "courses": [{"course_id": "made-up-course", "reason": "x"},
                                                  {"course_id": "c-ai-everyone", "reason": "Fits"}]}]})
    before = recommend.COUNTERS["rejected_ids"]
    out = recommend.recommend(_gap(), "BS Accountancy", "Accountants")
    assert out[0]["source"] == "gemini"
    assert [c["id"] for c in out[0]["courses"]] == ["c-ai-everyone"]
    assert recommend.COUNTERS["rejected_ids"] == before + 1


def test_course_from_another_gap_is_rejected(monkeypatch, with_key):
    monkeypatch.setattr(recommend, "_ask_gemini", lambda *a: {"recommendations": [
        {"gap_id": "wef_ai_big_data", "courses": [{"course_id": "c-sustain", "reason": "x"}]}]})
    out = recommend.recommend(_gap(), "BS Accountancy", "Accountants")
    assert out[0]["source"] == "fallback"


def test_timeout_falls_back(monkeypatch, with_key):
    import httpx

    def boom(*a):
        raise httpx.ReadTimeout("slow")
    monkeypatch.setattr(recommend, "_ask_gemini", boom)
    out = recommend.recommend(_gap(), "BS Accountancy", "Accountants")
    assert out[0]["source"] == "fallback"


def test_every_competency_has_a_fallback_course():
    ref = store.reference()
    assert all(ref["catalog_by_competency"].get(cid) for cid in ref["competency_ids"])


# -- model report ----------------------------------------------------------------------
def test_report_has_baselines_and_versions():
    r = client.get("/api/model/report").json()
    assert set(r["baselines"]) == {"training_mean", "occupation_mean", "ridge"}
    assert set(r["feature_set_versions"]) == {"program_and_occupation", "program_and_competencies",
                                              "occupation_and_competencies", "all_features"}
    assert r["program_added_value"]["evidence"] in {"weak", "supported"}


# -- live preview and explorers -------------------------------------------------------
def test_preview_fills_unrated_items_and_skips_recommendations():
    r = client.post("/api/preview", json={"program_id": "bs-nursing", "psoc_code": "2221",
                                          "ratings": {"wef_ai_big_data": 1}})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["preview"] and body["recommendations"] == []
    assert "wef_ai_big_data" not in body["assumed"] and len(body["assumed"]) > 10


def test_explorers():
    occ = client.get("/api/occupations").json()
    assert len(occ) == len(store.reference()["occupations"])
    assert all(abs(sum(o["mix"].values()) - 1) < 1e-6 for o in occ)
    assert client.get("/api/occupations/4222").json()["code"] == "4222"
    p = client.get("/api/programs/bs-nursing/summary").json()
    assert all(o["n"] >= 5 for o in p["occupations"])     # small groups are pooled
    assert len(client.get("/api/program-stats").json()) == 30
