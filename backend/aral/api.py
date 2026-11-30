"""
ARAL HTTP API (FastAPI).

Security controls from the proposal: the Gemini key stays on the backend, assessment
requests are rate-limited, inputs are validated against fixed lists and ranges, CORS accepts
only the configured frontend origins, and assessments are processed in memory and never
stored. Logs keep counts only.
"""
from __future__ import annotations

import os
import time
from collections import defaultdict, deque

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from aral import assess, explore, search, store
from aral.recommend import COUNTERS

RATE_LIMIT = int(os.environ.get("ARAL_RATE_LIMIT", "20"))   # full assessments (with Gemini) per window
PREVIEW_LIMIT = int(os.environ.get("ARAL_PREVIEW_LIMIT", "600"))  # live previews (no Gemini) per window
RATE_WINDOW_S = 600

app = FastAPI(title="ARAL API", version="2.0.0",
              description="Automation vulnerability assessment and upskilling recommendation for Filipino graduates")
origins = [o.strip() for o in os.environ.get(
    "ALLOWED_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000,http://localhost:5173").split(",") if o.strip()]
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["GET", "POST"], allow_headers=["Content-Type"])

_hits: dict[tuple[str, str], deque] = defaultdict(deque)


def _rate_limit(request: Request, bucket: str = "assess", limit: int = RATE_LIMIT) -> None:
    ip = request.client.host if request.client else "unknown"
    now = time.monotonic()
    q = _hits[(bucket, ip)]
    while q and now - q[0] > RATE_WINDOW_S:
        q.popleft()
    if len(q) >= limit:
        raise HTTPException(429, "Too many requests from this connection. Try again in a few minutes.")
    q.append(now)


class AssessmentIn(BaseModel):
    program_id: str = Field(max_length=80)
    psoc_code: str = Field(pattern=r"^\d{4}$")
    ratings: dict[str, int]


@app.get("/api/health")
def health():
    m = store.model()
    return {"status": "ok", "model": m["kind"], "simulated_data": m["simulated"]}


@app.get("/api/programs")
def programs():
    return [{"id": p["id"], "name": p["name"], "discipline_group": p["discipline_group"]}
            for p in store.reference()["programs"]]


@app.get("/api/programs/{program_id}/checklist")
def checklist(program_id: str):
    ref = store.reference()
    if program_id not in ref["program_by_id"]:
        raise HTTPException(404, "Unknown degree program")
    items = ref["checklists"][program_id]
    return {
        "program": ref["program_by_id"][program_id],
        "sections": [
            {"kind": k, "items": [{"id": c["id"], "label": c["label"], "statement": c.get("statement")}
                                  for c in items if c["kind"] == k]}
            for k in ("program", "common", "emerging")
        ],
    }


@app.get("/api/occupations/search")
def occupation_search(q: str = ""):
    return search.search(q[:80])


@app.get("/api/occupations/browse")
def occupation_browse():
    return search.browse()


@app.get("/api/occupations")
def occupation_list():
    return explore.occupations()


@app.get("/api/occupations/{code}")
def occupation_detail(code: str):
    o = explore.occupation(code)
    if not o:
        raise HTTPException(404, "Unknown PSOC unit group")
    return o


@app.get("/api/programs/{program_id}/summary")
def program_summary(program_id: str):
    p = explore.program(program_id)
    if not p:
        raise HTTPException(404, "Unknown degree program")
    return p


@app.get("/api/program-stats")
def program_stats():
    return explore.programs()


@app.post("/api/preview")
def preview(body: AssessmentIn, request: Request):
    """Live estimate while the checklist is being filled. Unrated items count as 3. No Gemini call."""
    _rate_limit(request, "preview", PREVIEW_LIMIT)
    try:
        return assess.run(body.program_id, body.psoc_code, body.ratings, preview=True)
    except assess.InvalidInput as exc:
        raise HTTPException(422, str(exc))


@app.post("/api/assessments")
def create_assessment(body: AssessmentIn, request: Request):
    _rate_limit(request)
    try:
        return assess.run(body.program_id, body.psoc_code, body.ratings)
    except assess.InvalidInput as exc:
        raise HTTPException(422, str(exc))


@app.get("/api/model/report")
def model_report():
    r = store.report()
    ref = store.reference()
    r = dict(r)
    r["programs"] = [{"id": p["id"], "name": p["name"], "cmo_reference": p["cmo_reference"],
                      "cmo_reference_verified": p["cmo_reference_verified"]} for p in ref["programs"]]
    return r


@app.get("/api/ops/counters")
def counters():
    """Counts for functional testing and the pilot. Holds no user inputs."""
    return dict(COUNTERS)
