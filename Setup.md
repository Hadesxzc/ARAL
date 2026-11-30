# ARAL

**ARAL: A Machine Learning-Based System for Automation Vulnerability Assessment and Upskilling Recommendation for Filipino Graduates**
BS Computer Science thesis prototype, University of Saint Louis Tuguegarao.
Gasmen, Ignacio, Maddara, Tarayao.

ARAL estimates the share of a graduate's working time spent on tasks a large language model could speed up (automation vulnerability: exposure, not job loss), explains the estimate with SHAP, ranks competency gaps, and recommends courses from a curated catalog.

## What is real and what is simulated

| Part | Status |
| --- | --- |
| O*NET 27.2 task statements and Eloundou et al. human / GPT-4 exposure labels | Real, from `github.com/openai/GPTs-are-GPTs` (`backend/data/raw/`) |
| O*NET to PSOC 2022 links | Prototype mapping of 55 of 456 unit groups, with 4 disputed links logged (`data/reference/mapping_log.json`). PSOC codes still need checking against the PSA list |
| Competency checklists | CMO common outcomes (split into can-do items), 8 program outcomes per program, and the 10 WEF 2025 emerging skills. CMO references are still unverified |
| 30 programs | Provisional list until the CHED data request returns program-level graduate counts |
| POARD survey responses | **Simulated** (`pipeline/simulate_poard.py`). Swap in the real survey export with the same columns |
| Course catalog | 18 curated entries with real links. Other competencies have provider-search placeholders that the UI marks as not yet curated |

## Pipeline (proposal, Objectives 1 and 2)

From `backend/`:

```bash
python -m pipeline.reference       # programs, checklists, PSOC occupations + tasks, catalog
python -m pipeline.simulate_poard  # POARD: score V = Σ w·e, screening rules, task shares
python -m pipeline.train           # 80/20 split, 5-fold CV, RF vs ridge vs HGB, baselines,
                                   # 3 feature-set versions, SHAP, curriculum flags, sensitivity
python -m pytest -q                # unit, API, and model tests (Objective 4)
```

`pipeline.train` writes `model/aral_model.joblib` and `model/report.json` (shown on the Model page).
On the simulated data, the selection rule currently picks **ridge regression**: its CV RMSE is lower than Random Forest's and the 95% CI of the difference excludes zero. The app explains predictions with whichever model the rule selects.

## Run

Backend (Python 3.11, `backend/.venv`):

```powershell
cd backend
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python -m uvicorn main:app --port 8080
```

Frontend (run from PowerShell; Git Bash rewrites `BASE_PATH=/` into a Windows path):

```powershell
cd artifacts\aral
$env:PORT = "3000"; $env:BASE_PATH = "/"
# optional, if the backend is not on 8080:
# $env:API_TARGET = "http://127.0.0.1:8765"
pnpm run dev
```

Open http://localhost:3000. API docs: http://localhost:8080/docs.

## Environment (backend/.env)

| Variable | Purpose |
| --- | --- |
| `GEMINI_API_KEY` | Enables Gemini course selection (paid tier per the proposal). Without it, every gap uses the fallback list |
| `GEMINI_MODEL` | Model id, default `gemini-2.5-flash`. Set this to the model named in the proposal once it is available |
| `ALLOWED_ORIGINS` | Comma-separated frontend origins for CORS, default localhost:3000 |
| `ARAL_RATE_LIMIT` | Assessments per client per 10 minutes, default 20 |

## Pages

ARAL opens as an app with a sidebar.

- `/` Assessment workspace. Degree, job and skill ratings sit on the left. The result updates live on the right: the share of the work week AI could speed up, a typical week for the job, what raised or lowered the result, the skills to work on, and recommended courses at the end. A consent dialog appears on first visit
- `/jobs` every job group with its result and task mix; select a job to see its tasks
- `/programs` every degree program with its average result, where its graduates work, and curriculum flags
- `/model` for researchers: Objective 2 validation outputs
- `/method` for researchers: method summary

Graduate-facing screens use plain language ("AI can do / AI can help / Needs a person", percentage points). Research terms such as SHAP, PSOC codes and E0/E1/E2 stay on the Model and Method pages.

The live result calls `POST /api/preview` (no Gemini call; unrated skills count as 3). "Get my courses" calls `POST /api/assessments`, which needs a complete checklist and returns the recommendations. Nothing is stored.

## Layout

```
backend/
  aral/       encoding, explain (SHAP grouping), gaps, search, recommend, assess, api
  pipeline/   reference, simulate_poard, train
  data/raw/   Eloundou et al. files       data/reference/  generated reference JSON
  model/      aral_model.joblib, report.json
  tests/
artifacts/aral/   React + TypeScript frontend
```
