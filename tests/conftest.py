"""
Shared set-up for the model performance tests (WBS 4.3).

Run from the project root:   python -m pytest              (everything, ~1 min)
                             python -m pytest -m "not slow" (skip the cross-validated accuracy tests)
The accuracy tests need datasets/derived/hsls_prechoice.csv.gz (git-ignored; rebuild with scripts/02_screen.py)
and are skipped when it is missing. Every other test only needs the repository.
"""
import json
import os
import sys
import tempfile
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
# Tests must never touch a real database, LLM or downloaded embedding model.
os.environ["DATABASE_URL"] = f"sqlite:///{(Path(tempfile.mkdtemp()) / 'tests.db').as_posix()}"
os.environ["EDUPATH_LLM"] = "off"
os.environ["EDUPATH_EMBEDDINGS"] = "tfidf"
for p in ("src", "backend", "scripts"):
    if str(ROOT / p) not in sys.path:
        sys.path.insert(0, str(ROOT / p))

import questionnaire as Q  # noqa: E402

DATA = ROOT / "datasets" / "derived" / "hsls_prechoice.csv.gz"


@pytest.fixture(scope="session")
def spec():
    return json.load(open(ROOT / "models" / "edupath_spec_A.json"))


@pytest.fixture(scope="session")
def model():
    from xgboost import XGBClassifier
    m = XGBClassifier()
    m.load_model(ROOT / "models" / "edupath_xgb_A.json")
    return m


@pytest.fixture(scope="session")
def predict(model, spec):
    """answers dict -> {field: probability}, through the exact encoding the API uses."""
    def run(answers):
        X = Q.design_matrix(pd.DataFrame([Q.answers_to_hsls(answers)]), spec)
        return dict(zip(spec["fields"], model.predict_proba(X)[0].astype(float)))
    return run


@pytest.fixture(scope="session")
def hsls(spec):
    if not DATA.exists():
        pytest.skip(f"dataset not available ({DATA.relative_to(ROOT)})")
    h = pd.read_csv(DATA, low_memory=False)
    y = h.field.map({f: i for i, f in enumerate(spec["fields"])}).values
    return h, Q.design_matrix(h, spec), y


@pytest.fixture(scope="session")
def client():
    from fastapi.testclient import TestClient
    import main
    return TestClient(main.app)


def top(probs, n=1):
    return [f for f, _ in sorted(probs.items(), key=lambda kv: -kv[1])[:n]]


def percentile_ms(samples, q):
    return float(np.percentile(np.asarray(samples) * 1000, q))
