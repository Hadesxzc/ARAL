"""
Upskilling recommendations.

For each assessment the backend sends Gemini the ranked gaps, the degree program, the PSOC
occupation title (never the free-text job title), and the catalog entries tagged to those
gaps. Gemini picks up to three courses per gap and explains each choice in fixed JSON.
Every returned course ID is checked against the entries that were sent; unknown IDs are
rejected. On an error, a timeout (15 s), a quota error, or a gap with no valid course, the
gap is filled from the static fallback mapping and marked as such.

Only counts are kept: requests, rejected IDs, fallback events, errors. No user inputs.
"""
from __future__ import annotations

import json
import logging
import os
from collections import Counter

import httpx

from aral.store import reference

log = logging.getLogger("aral.recommend")
COUNTERS: Counter = Counter()

TIMEOUT_S = 15
PER_GAP = 3
GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"


def _public(entry: dict) -> dict:
    return {k: entry[k] for k in ("id", "title", "provider", "url", "cost", "curated")}


def fallback(gap_id: str) -> list[dict]:
    return [_public(e) | {"reason": None} for e in reference()["catalog_by_competency"].get(gap_id, [])[:PER_GAP]]


def _ask_gemini(gaps: list[dict], program: str, occupation: str, entries: dict[str, list[dict]]) -> dict:
    key = os.environ.get("GEMINI_API_KEY")
    if not key:
        raise RuntimeError("no_api_key")
    model = os.environ.get("GEMINI_MODEL", "gemini-2.5-flash")
    payload = {
        "degree_program": program,
        "occupation": occupation,
        "skill_gaps": [{"gap_id": g["id"], "competency": g["label"], "self_rating": g["rating"]} for g in gaps],
        "catalog": {gid: [{"course_id": e["id"], "title": e["title"], "provider": e["provider"], "cost": e["cost"]}
                          for e in lst] for gid, lst in entries.items()},
    }
    prompt = (
        "You recommend online courses to a Filipino college graduate. For each skill gap, choose up to "
        f"{PER_GAP} courses ONLY from catalog[gap_id], ordered from most to least useful for this graduate's "
        "degree program and occupation. Explain each choice in one plain sentence of at most 30 words. "
        "Do not invent courses. Reply with JSON only, in this shape: "
        '{"recommendations":[{"gap_id":"...","courses":[{"course_id":"...","reason":"..."}]}]}\n\n'
        + json.dumps(payload, ensure_ascii=False)
    )
    body = {"contents": [{"parts": [{"text": prompt}]}],
            "generationConfig": {"responseMimeType": "application/json", "temperature": 0.2}}
    r = httpx.post(GEMINI_URL.format(model=model), json=body, timeout=TIMEOUT_S,
                   headers={"x-goog-api-key": key})
    if r.status_code == 429:
        raise RuntimeError("quota")
    r.raise_for_status()
    text = r.json()["candidates"][0]["content"]["parts"][0]["text"]
    return json.loads(text)


def _checked_choices(data: dict, entries: dict[str, list[dict]]) -> dict[str, list[dict]]:
    """Keep only course IDs that were sent for that gap; count the rest as rejected."""
    chosen = {}
    for block in data.get("recommendations", []):
        gid = block.get("gap_id")
        if gid not in entries:
            continue
        allowed = {e["id"]: e for e in entries[gid]}
        courses = []
        for c in block.get("courses", [])[:PER_GAP]:
            cid = c.get("course_id")
            if cid not in allowed:
                COUNTERS["rejected_ids"] += 1
                continue
            reason = str(c.get("reason") or "")[:300] or None
            courses.append(_public(allowed[cid]) | {"reason": reason})
        if courses:
            chosen[gid] = courses
    return chosen


def recommend(gaps: list[dict], program: str, occupation: str) -> list[dict]:
    """gaps: [{id, label, rating}] already ranked. Returns one block per gap."""
    if not gaps:
        return []
    ref = reference()
    entries = {g["id"]: ref["catalog_by_competency"].get(g["id"], []) for g in gaps}
    COUNTERS["requests"] += 1
    chosen: dict[str, list[dict]] = {}
    if not os.environ.get("GEMINI_API_KEY"):
        COUNTERS["no_api_key"] += 1
    else:
        try:
            chosen = _checked_choices(_ask_gemini(gaps, program, occupation, entries), entries)
        except Exception as exc:  # error, timeout, quota, malformed JSON
            COUNTERS["errors"] += 1
            COUNTERS[f"error_{type(exc).__name__}"] += 1
            log.warning("recommendation request failed: %s", type(exc).__name__)

    out = []
    for g in gaps:
        if g["id"] in chosen:
            out.append({"gap_id": g["id"], "source": "gemini", "courses": chosen[g["id"]]})
        else:
            COUNTERS["fallback_events"] += 1
            out.append({"gap_id": g["id"], "source": "fallback", "courses": fallback(g["id"])})
    return out
