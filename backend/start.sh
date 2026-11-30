#!/usr/bin/env bash
# Build the reference data, simulate POARD, and train the model if needed, then serve the API.
set -e
cd "$(dirname "${BASH_SOURCE[0]}")"
PY="${PYTHON:-python3}"

if [ ! -f data/reference/occupations.json ]; then
  "$PY" -m pipeline.reference
fi
if [ ! -f data/poard.csv ] || [ ! -f data/poard_task_shares.csv ]; then
  "$PY" -m pipeline.simulate_poard
fi
if [ ! -f model/aral_model.joblib ]; then
  echo "Training (about 2 minutes)..."
  "$PY" -m pipeline.train
fi

exec "$PY" -m uvicorn main:app --host 0.0.0.0 --port "${PORT:-8080}"
