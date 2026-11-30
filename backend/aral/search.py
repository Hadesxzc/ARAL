"""
Occupation search. The index holds each PSOC unit group's title and example titles plus the
titles of the O*NET occupations linked to it. Fuzzy matching tolerates misspellings and
changes in word order; the best five unit groups are returned.
"""
from __future__ import annotations

from functools import lru_cache

from rapidfuzz import fuzz, process, utils

from aral.store import reference

MIN_SCORE = 75
LIMIT = 5


@lru_cache(maxsize=1)
def _index() -> tuple[list[str], list[str]]:
    texts, codes = [], []
    for o in reference()["occupations"]:
        for t in [o["title"], *o["examples"], *(x["title"] for x in o["onet"])]:
            texts.append(t)
            codes.append(o["code"])
    return texts, codes


def summarize(o: dict) -> dict:
    return {
        "code": o["code"],
        "title": o["title"],
        "sub_major": o["sub_major"],
        "major": o["major"],
        "examples": o["examples"],
        "onet": [x["title"] for x in o["onet"]],
    }


def search(query: str) -> list[dict]:
    query = query.strip()
    if len(query) < 2:
        return []
    texts, codes = _index()
    hits = process.extract(query, texts, scorer=fuzz.WRatio, processor=utils.default_process, limit=40)
    best: dict[str, float] = {}
    for _, score, i in hits:
        if score >= MIN_SCORE and score > best.get(codes[i], 0):
            best[codes[i]] = score
    ranked = sorted(best.items(), key=lambda kv: kv[1], reverse=True)[:LIMIT]
    occ = reference()["occupation_by_code"]
    return [summarize(occ[c]) | {"match": round(s)} for c, s in ranked]


def browse() -> list[dict]:
    majors: dict[str, dict] = {}
    for o in reference()["occupations"]:
        m = majors.setdefault(o["major"]["code"], {**o["major"], "sub_majors": {}})
        s = m["sub_majors"].setdefault(o["sub_major"]["code"], {**o["sub_major"], "unit_groups": []})
        s["unit_groups"].append(summarize(o))
    out = []
    for m in sorted(majors.values(), key=lambda x: x["code"]):
        m["sub_majors"] = sorted(m["sub_majors"].values(), key=lambda x: x["code"])
        out.append(m)
    return out
