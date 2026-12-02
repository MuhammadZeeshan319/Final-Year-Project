"""
Step 8 - Model performance testing (WBS 4.3): how well, how reliably and how fast the deployed models work.

  1. REPRODUCIBILITY  retrain model A with the step-5 settings on the same data -> must equal the shipped model
  2. ACCURACY         repeated stratified 5-fold x 5 (step-5 protocol) for the deployed model A:
                      top-1/top-3, macro-F1, NDCG@3, log loss, Brier score, ECE + 95% intervals over the 25 folds
  3. PER FIELD        precision / recall / F1 and the confusion matrix (out-of-fold, first repeat)
  4. CALIBRATION      reliability of the top-1 probability (10 bins)
  5. ROBUSTNESS       top-3 accuracy when k answers are left blank (students skip questions)
  6. STABILITY        how often the top field changes when ONE agree/disagree answer moves one step
  7. FAIRNESS         top-1/top-3 by sex and by family income (SES quintile) - reported, not used by the model
  8. RETRIEVAL (RAG)  Hit@1/Hit@3/Recall@5/MRR for the program retriever (scripts/06_eval_retrieval.py)
  9. RESPONSE TIME    model-only inference and the three API endpoints, in-process (LLM off), p50/p95/p99

Usage: python scripts/08_model_performance.py           (~2 min; needs datasets/derived/hsls_prechoice.csv.gz)
       python scripts/08_model_performance.py --quick   (3-fold x 1, fewer timing runs)
Output: reports/08_model_performance.md, reports/08_model_performance.json, reports/figures/08_*.png
"""
import json
import os
import sys
import tempfile
import time
from datetime import date
from importlib import import_module
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.metrics import confusion_matrix, f1_score, log_loss, precision_recall_fscore_support
from sklearn.model_selection import RepeatedStratifiedKFold
from xgboost import XGBClassifier

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT / "scripts"), str(ROOT / "backend")]
os.environ.setdefault("EDUPATH_LLM", "off")              # timings and retrieval without an LLM
os.environ.setdefault("EDUPATH_EMBEDDINGS", "tfidf")     # the retriever the app ships with
os.environ.setdefault("DATABASE_URL", f"sqlite:///{(Path(tempfile.mkdtemp()) / 'perf.db').as_posix()}")
import questionnaire as Q  # noqa: E402

m05 = import_module("05_final_model")  # same xgb() settings and scores() as the final model
DATA = ROOT / "datasets" / "derived" / "hsls_prechoice.csv.gz"
REP, FIG, MOD = ROOT / "reports", ROOT / "reports" / "figures", ROOT / "models"
QUICK = "--quick" in sys.argv
FOLDS, REPEATS = (3, 1) if QUICK else (5, 5)
TIMING_RUNS = 50 if QUICK else 300
RNG = 42
LIKERT = ["science_person", "math_person", "science_useful", "math_useful", "math_confident"]


def ci(a):
    a = np.asarray(a, float)
    return {"mean": float(a.mean()), "lo": float(np.percentile(a, 2.5)), "hi": float(np.percentile(a, 97.5))}


def ece(P, y, bins=10):
    """Expected calibration error of the top-1 probability, plus the per-bin table for the reliability plot."""
    conf, pred = P.max(1), P.argmax(1)
    edges = np.linspace(0, 1, bins + 1)
    table, err = [], 0.0
    for lo, hi in zip(edges[:-1], edges[1:]):
        m = (conf > lo) & (conf <= hi)
        if m.any():
            acc, c = float((pred[m] == y[m]).mean()), float(conf[m].mean())
            err += m.mean() * abs(acc - c)
            table.append({"bin": f"{lo:.1f}-{hi:.1f}", "n": int(m.sum()), "confidence": c, "accuracy": acc})
    return float(err), table


def brier(P, y):
    onehot = np.eye(P.shape[1])[y]
    return float(((P - onehot) ** 2).sum(1).mean())


def answers_frame(h):
    """HSLS rows -> the backend's {question id: option label} answers (inverse of questionnaire.answers_to_hsls).
    Rows whose codes do not map back to one option for a question leave that question blank."""
    out = [dict() for _ in range(len(h))]
    for q in Q.QUESTIONS:
        cols = sorted({c for _, m in q["options"] for c in m})
        codes = h[cols].apply(pd.to_numeric, errors="coerce")
        for label, m in q["options"]:
            hit = np.ones(len(h), bool)
            for c, v in m.items():
                hit &= (codes[c] == v).values
            for i in np.flatnonzero(hit):
                out[i].setdefault(q["id"], label)  # first option wins (e.g. Biology/Chemistry/Physics share a code)
    return out


def main():
    FIG.mkdir(parents=True, exist_ok=True)
    if not DATA.exists():
        sys.exit(f"Missing {DATA}. Rebuild it with scripts/02_screen.py (see README).")
    h = pd.read_csv(DATA, low_memory=False)
    spec = json.load(open(MOD / "edupath_spec_A.json"))
    fields = spec["fields"]
    assert sorted(h.field.unique()) == fields, "dataset fields differ from the shipped model"
    y = h.field.map({f: i for i, f in enumerate(fields)}).values
    X = Q.design_matrix(h, spec)
    R = {"date": str(date.today()), "n": int(len(y)), "fields": fields,
         "protocol": f"repeated stratified {FOLDS}-fold x {REPEATS}, seed {RNG}"}
    print(f"n={len(y)}  features={X.shape[1]}  protocol={R['protocol']}")

    # 1. reproducibility ---------------------------------------------------------------------------
    shipped = XGBClassifier()
    shipped.load_model(MOD / "edupath_xgb_A.json")
    diff = float(np.abs(shipped.predict_proba(X) - m05.xgb().fit(X, y).predict_proba(X)).max())
    R["reproducibility"] = {"max_abs_probability_difference": diff, "identical": diff < 1e-6}
    print(f"1. reproducibility: max |p_shipped - p_retrained| = {diff:.2e}")

    # 2-4. accuracy, per field, calibration -----------------------------------------------------------
    cv = list(RepeatedStratifiedKFold(n_splits=FOLDS, n_repeats=REPEATS, random_state=RNG).split(X, y))
    per_fold = {k: [] for k in ("top1", "top3", "macroF1", "NDCG3", "logloss", "brier", "ece", "base_top1", "base_top3")}
    oof = np.zeros((len(y), len(fields)))  # out-of-fold probabilities from the FIRST repeat
    fold_models = []
    for i, (tr, te) in enumerate(cv):
        mdl = m05.xgb().fit(X[tr], y[tr])
        P = mdl.predict_proba(X[te])
        for k, v in m05.scores(P, mdl.classes_, y[te]).items():
            per_fold[k].append(v)
        per_fold["logloss"].append(log_loss(y[te], P, labels=range(len(fields))))
        per_fold["brier"].append(brier(P, y[te]))
        per_fold["ece"].append(ece(P, y[te])[0])
        b = m05.baseline(y[tr], y[te])
        per_fold["base_top1"].append(b["top1"]); per_fold["base_top3"].append(b["top3"])
        shares = np.tile(np.bincount(y[tr], minlength=len(fields)) / len(tr), (len(te), 1))  # predict field shares
        per_fold.setdefault("base_logloss", []).append(log_loss(y[te], shares, labels=range(len(fields))))
        per_fold.setdefault("base_brier", []).append(brier(shares, y[te]))
        if i < FOLDS:
            oof[te] = P
            fold_models.append((mdl, te))
        print(f"   fold {i + 1}/{len(cv)}", end="\r")
    R["accuracy"] = {k: ci(v) for k, v in per_fold.items()}
    pred = oof.argmax(1)
    p, r, f, s = precision_recall_fscore_support(y, pred, labels=range(len(fields)), zero_division=0)
    top3 = np.argsort(-oof, 1)[:, :3]
    R["per_field"] = [{"field": fields[j], "n": int(s[j]), "precision": float(p[j]), "recall": float(r[j]),
                       "f1": float(f[j]), "top3_recall": float((top3[y == j] == j).any(1).mean())}
                      for j in range(len(fields))]
    R["confusion"] = confusion_matrix(y, pred, labels=range(len(fields))).tolist()
    R["calibration"] = dict(zip(("ece", "bins"), ece(oof, y)))
    a = R["accuracy"]
    print(f"2. top1 {a['top1']['mean']:.3f}  top3 {a['top3']['mean']:.3f}  macroF1 {a['macroF1']['mean']:.3f}  "
          f"ECE {a['ece']['mean']:.3f}  (baseline top1 {a['base_top1']['mean']:.3f})")

    # 5. robustness to unanswered questions (out-of-fold models, first repeat) -------------------------
    ans = answers_frame(h)
    rng = np.random.default_rng(RNG)
    qids = [q["id"] for q in Q.QUESTIONS]
    robust = []
    for k in range(0, 7):
        hits = []
        for mdl, te in fold_models:
            rows = []
            for i in te:
                a_i = dict(ans[i])
                for qid in rng.choice(qids, size=k, replace=False):
                    a_i.pop(qid, None)
                rows.append(Q.answers_to_hsls(a_i))
            Pk = mdl.predict_proba(Q.design_matrix(pd.DataFrame(rows), spec))
            hits.append((np.argsort(-Pk, 1)[:, :3] == y[te][:, None]).any(1))
        robust.append({"blank_questions": k, "top3": float(np.concatenate(hits).mean())})
    R["robustness"] = robust
    print("5. robustness: " + "  ".join(f"{d['blank_questions']} blank -> {d['top3']:.3f}" for d in robust))

    # 6. stability under a one-step change of one agree/disagree answer -------------------------------
    steps = [o for o, _ in Q.QUESTIONS[[q["id"] for q in Q.QUESTIONS].index("math_person")]["options"]]
    flips, total = 0, 0
    sample = rng.choice(len(y), size=min(2000, len(y)), replace=False)
    base_rows, moved_rows = [], []
    for i in sample:
        for qid in LIKERT:
            if qid in ans[i]:
                j = steps.index(ans[i][qid])
                for nj in (j - 1, j + 1):
                    if 0 <= nj < len(steps):
                        moved = dict(ans[i]); moved[qid] = steps[nj]
                        base_rows.append(Q.answers_to_hsls(ans[i])); moved_rows.append(Q.answers_to_hsls(moved))
    P0 = shipped.predict_proba(Q.design_matrix(pd.DataFrame(base_rows), spec))
    P1 = shipped.predict_proba(Q.design_matrix(pd.DataFrame(moved_rows), spec))
    flips, total = int((P0.argmax(1) != P1.argmax(1)).sum()), len(P0)
    R["stability"] = {"one_step_changes": total, "top1_changed": flips, "share_changed": flips / total,
                      "top1_still_in_top3": float((np.argsort(-P1, 1)[:, :3] == P0.argmax(1)[:, None]).any(1).mean()),
                      "mean_abs_probability_shift": float(np.abs(P1 - P0).max(1).mean())}
    print(f"6. stability: top field changed in {flips}/{total} one-step changes ({flips / total:.1%})")

    # 6b. direction check: does Pre-Medical raise Medical & Health compared with each other group? -----------
    med = fields.index("Medical & Health")
    gq = next(q for q in Q.QUESTIONS if q["id"] == "inter_group")
    groups = [o for o, _ in gq["options"]]
    no_group = [{k: v for k, v in ans[i].items() if k != "inter_group"} for i in sample]

    def p_med(group, students):
        rows = [Q.answers_to_hsls({**s, "inter_group": group}) for s in students]
        return shipped.predict_proba(Q.design_matrix(pd.DataFrame(rows), spec))[:, med]
    pm = p_med("FSc Pre-Medical", no_group)
    R["direction_premedical"] = [{"compared_with": g, "share_premedical_higher": float((pm > p_med(g, no_group)).mean())}
                                 for g in groups if g != "FSc Pre-Medical"]
    print("6b. Pre-Medical raises Medical vs: " + "  ".join(f"{d['compared_with'].split(' (')[0]} {d['share_premedical_higher']:.1%}"
                                                          for d in R["direction_premedical"]))

    # 7. fairness (subgroups are NOT model inputs) -----------------------------------------------------
    groups = {"sex": ("X1SEX", {1: "male", 2: "female"}),
              "family income (SES quintile)": ("X1SESQ5", {1: "Q1 lowest", 2: "Q2", 3: "Q3", 4: "Q4", 5: "Q5 highest"})}
    R["fairness"] = {}
    for name, (col, labels) in groups.items():
        g = pd.to_numeric(h[col], errors="coerce").values
        R["fairness"][name] = [{"group": lab, "n": int((g == code).sum()),
                                "top1": float((pred[g == code] == y[g == code]).mean()),
                                "top3": float((top3[g == code] == y[g == code][:, None]).any(1).mean())}
                               for code, lab in labels.items() if (g == code).any()]
    print("7. fairness: " + "; ".join(f"{d['group']} top1 {d['top1']:.3f}" for d in R["fairness"]["sex"]))

    # 8. retrieval for program recommendation (RAG) ------------------------------------------------------
    m06 = import_module("06_eval_retrieval")
    rows, _ = m06.evaluate()
    R["retrieval"] = {"method": m06.rag.INDEX.name, "documents": len(m06.rag.DOCS),
                      "test_careers": len(rows["similarity only"]), "settings": m06.summarise(rows)}
    hard = R["retrieval"]["settings"]["answers only (hard)"]
    print(f"8. retrieval ({R['retrieval']['method']}): answers-only Hit@3 {hard['hit3']:.3f}  MRR {hard['mrr']:.3f}")

    # 9. response time ------------------------------------------------------------------------------------
    from fastapi.testclient import TestClient
    import main as app_main
    client = TestClient(app_main.app)
    student = {"career": "Software developer, IT or data scientist", "career_certain": "Fairly sure",
               "career_thought": "Somewhat", "education_plan": "Bachelor's degree (BS, BBA, BE, BSc)",
               "fav_subject": "Computer Science", "least_subject": "Biology", "science_person": "Disagree",
               "math_person": "Agree", "science_useful": "Disagree", "math_useful": "Agree",
               "math_confident": "Agree", "inter_group": "ICS (Computer Science)"}
    career = {"field": "CS & IT", "answers": {}, "inter_group": "ICS (Computer Science)", "profile": student}
    first = client.post("/career/step", json=career).json()["question"]
    career_done = dict(career)
    a_done = {}
    while True:
        step = client.post("/career/step", json={**career, "answers": a_done}).json()
        if step["done"]:
            break
        a_done[step["question"]["id"]] = step["question"]["options"][0]
    career_done["answers"] = a_done
    one_row = Q.design_matrix(pd.DataFrame([Q.answers_to_hsls(student)]), spec)

    def timed(fn):
        fn()  # warm-up
        t = []
        for _ in range(TIMING_RUNS):
            t0 = time.perf_counter(); fn(); t.append((time.perf_counter() - t0) * 1000)
        return {"runs": TIMING_RUNS, "p50_ms": float(np.percentile(t, 50)), "p95_ms": float(np.percentile(t, 95)),
                "p99_ms": float(np.percentile(t, 99)), "max_ms": float(np.max(t))}

    def ok(r):
        assert r.status_code == 200, r.text
        return r

    R["latency"] = {
        "model only (1 student, predict_proba)": timed(lambda: shipped.predict_proba(one_row)),
        "POST /predict-field (model + SHAP reasons)": timed(lambda: ok(client.post("/predict-field", json={"answers": student}))),
        "POST /career/step (next question)": timed(lambda: ok(client.post("/career/step", json={**career, "answers": {first["id"]: first["options"][0]}}))),
        "POST /programs/recommend (RAG, LLM off)": timed(lambda: ok(client.post("/programs/recommend", json={**career_done, "marks": 72}))),
    }
    R["latency_note"] = ("In-process (FastAPI TestClient), one request at a time, LLM off, on the development PC. "
                         "Network time is not included. LLM response times are in reports/07_rag_eval.md.")
    for k, v in R["latency"].items():
        print(f"9. {k:45s} p50 {v['p50_ms']:7.2f} ms  p95 {v['p95_ms']:7.2f} ms")

    json.dump(R, open(REP / "08_model_performance.json", "w"), indent=1)
    figures(R)
    write_md(R)
    print("\nSaved reports/08_model_performance.md/.json and reports/figures/08_*.png")


# ---------------------------------------------------------------- figures ---------------------------------------
SHORT = {"Medical & Health": "Medical", "Engineering & Tech": "Engineering", "CS & IT": "CS & IT",
         "Business": "Business", "Natural Sciences": "Nat. Sciences", "Social Sci/Law/Psych": "Social/Law/Psych",
         "Education/Humanities/Arts": "Edu/Hum/Arts"}


def figures(R):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    plt.rcParams.update({"font.size": 9, "axes.spines.top": False, "axes.spines.right": False})
    names = [SHORT.get(f, f) for f in R["fields"]]

    cm = np.array(R["confusion"], float)
    cmn = cm / cm.sum(1, keepdims=True)
    fig, ax = plt.subplots(figsize=(6.2, 5.2))
    im = ax.imshow(cmn, cmap="Blues", vmin=0, vmax=1)
    for i in range(len(names)):
        for j in range(len(names)):
            ax.text(j, i, f"{cmn[i, j]:.2f}", ha="center", va="center", fontsize=8,
                    color="white" if cmn[i, j] > 0.5 else "black")
    ax.set_xticks(range(len(names)), names, rotation=40, ha="right"); ax.set_yticks(range(len(names)), names)
    ax.set_xlabel("Predicted field (top-1)"); ax.set_ylabel("Actual field")
    ax.set_title("Confusion matrix (out-of-fold, row-normalised)")
    fig.colorbar(im, fraction=0.046); fig.tight_layout(); fig.savefig(FIG / "08_confusion.png", dpi=200); plt.close(fig)

    pf = R["per_field"]
    x = np.arange(len(pf))
    fig, ax = plt.subplots(figsize=(7, 3.6))
    ax.bar(x - 0.2, [d["recall"] for d in pf], 0.4, label="Top-1 recall", color="#3b6ea8")
    ax.bar(x + 0.2, [d["top3_recall"] for d in pf], 0.4, label="Top-3 recall", color="#9cc3e6")
    ax.set_xticks(x, [SHORT.get(d["field"], d["field"]) for d in pf], rotation=30, ha="right")
    ax.set_ylim(0, 1); ax.set_ylabel("Recall"); ax.legend(frameon=False); ax.set_title("Recall per field")
    fig.tight_layout(); fig.savefig(FIG / "08_per_field.png", dpi=200); plt.close(fig)

    b = R["calibration"]["bins"]
    fig, ax = plt.subplots(figsize=(4.2, 4))
    ax.plot([0, 1], [0, 1], "--", color="grey", lw=1, label="Perfect calibration")
    ax.plot([d["confidence"] for d in b], [d["accuracy"] for d in b], "o-", color="#3b6ea8", label="Model A")
    ax.set_xlabel("Predicted probability of top field"); ax.set_ylabel("Observed accuracy")
    ax.set_xlim(0, 1); ax.set_ylim(0, 1); ax.legend(frameon=False, loc="upper left")
    ax.set_title(f"Reliability (ECE {R['calibration']['ece']:.3f})")
    fig.tight_layout(); fig.savefig(FIG / "08_calibration.png", dpi=200); plt.close(fig)

    rb = R["robustness"]
    fig, ax = plt.subplots(figsize=(4.6, 3.4))
    ax.plot([d["blank_questions"] for d in rb], [d["top3"] for d in rb], "o-", color="#3b6ea8", label="Model A")
    ax.axhline(R["accuracy"]["base_top3"]["mean"], ls="--", color="grey", lw=1, label="Baseline (3 biggest fields)")
    ax.set_xlabel("Questions left blank (of 12)"); ax.set_ylabel("Top-3 accuracy"); ax.set_ylim(0.5, 0.85)
    ax.legend(frameon=False); ax.set_title("Robustness to unanswered questions")
    fig.tight_layout(); fig.savefig(FIG / "08_robustness.png", dpi=200); plt.close(fig)

    lt = R["latency"]
    labels = [k.split(" (")[0] for k in lt]
    fig, ax = plt.subplots(figsize=(6.4, 2.8))
    yy = np.arange(len(lt))
    ax.barh(yy - 0.2, [v["p50_ms"] for v in lt.values()], 0.4, label="p50", color="#3b6ea8")
    ax.barh(yy + 0.2, [v["p95_ms"] for v in lt.values()], 0.4, label="p95", color="#9cc3e6")
    ax.set_yticks(yy, labels); ax.invert_yaxis(); ax.set_xlabel("Milliseconds"); ax.legend(frameon=False)
    ax.set_title("Response time (in-process, LLM off)")
    fig.tight_layout(); fig.savefig(FIG / "08_latency.png", dpi=200); plt.close(fig)


# ---------------------------------------------------------------- markdown --------------------------------------
def write_md(R):
    a = R["accuracy"]
    f = lambda d: f"{d['mean']:.3f} [{d['lo']:.3f}-{d['hi']:.3f}]"  # noqa: E731
    L = [f"# Edu Path - model performance testing ({R['date']})", "",
         f"Deployed field model A (XGBoost, 12 questions), HSLS:09 n={R['n']}, {R['protocol']}. "
         "Values are mean [95% range over folds]. Produced by scripts/08_model_performance.py.", "",
         "## 1. Reproducibility",
         f"Retraining with the step-5 settings gives the shipped model: max probability difference "
         f"{R['reproducibility']['max_abs_probability_difference']:.1e} "
         f"({'identical' if R['reproducibility']['identical'] else 'NOT identical'}).", "",
         "## 2. Accuracy (held-out folds)", "", "| metric | model A | baseline |", "|---|---|---|",
         f"| top-1 accuracy | {f(a['top1'])} | {f(a['base_top1'])} |",
         f"| top-3 accuracy | {f(a['top3'])} | {f(a['base_top3'])} |",
         f"| macro-F1 | {f(a['macroF1'])} | |", f"| NDCG@3 | {f(a['NDCG3'])} | |",
         f"| log loss | {f(a['logloss'])} | {f(a['base_logloss'])} |", f"| Brier score | {f(a['brier'])} | {f(a['base_brier'])} |",
         f"| expected calibration error | {f(a['ece'])} | |", "",
         "## 3. Per field (out-of-fold, first repeat)", "",
         "| field | n | precision | recall | F1 | top-3 recall |", "|---|---|---|---|---|---|"]
    L += [f"| {d['field']} | {d['n']} | {d['precision']:.3f} | {d['recall']:.3f} | {d['f1']:.3f} | {d['top3_recall']:.3f} |"
          for d in R["per_field"]]
    L += ["", "## 4. Robustness to unanswered questions (top-3 accuracy)", "",
          "| blank questions | " + " | ".join(str(d["blank_questions"]) for d in R["robustness"]) + " |",
          "|---" * (len(R["robustness"]) + 1) + "|",
          "| top-3 | " + " | ".join(f"{d['top3']:.3f}" for d in R["robustness"]) + " |", "",
          "## 5. Stability",
          f"Moving one agree/disagree answer by one step changed the top field in "
          f"{R['stability']['top1_changed']} of {R['stability']['one_step_changes']} cases "
          f"({R['stability']['share_changed']:.1%}); the old top field stayed in the new top 3 in "
          f"{R['stability']['top1_still_in_top3']:.1%}.", "",
          "Direction check - share of students whose Medical & Health probability is higher with FSc Pre-Medical "
          "than with: " + ", ".join(f"{d['compared_with']} {d['share_premedical_higher']:.1%}"
                                    for d in R["direction_premedical"]) + ".", "",
          "## 6. Fairness (subgroups are not model inputs)", "", "| group | n | top-1 | top-3 |", "|---|---|---|---|"]
    for name, rows in R["fairness"].items():
        L += [f"| {name}: {d['group']} | {d['n']} | {d['top1']:.3f} | {d['top3']:.3f} |" for d in rows]
    rt = R["retrieval"]
    L += ["", f"## 7. Program retrieval (RAG) - {rt['method']}, {rt['documents']} documents, {rt['test_careers']} careers",
          "", "| setting | Hit@1 | Hit@3 | Recall@5 | MRR |", "|---|---|---|---|---|"]
    L += [f"| {k} | {v['hit1']:.3f} | {v['hit3']:.3f} | {v['recall5']:.3f} | {v['mrr']:.3f} |"
          for k, v in rt["settings"].items()]
    L += ["", "## 8. Response time", "", R["latency_note"], "", "| operation | p50 ms | p95 ms | p99 ms |", "|---|---|---|---|"]
    L += [f"| {k} | {v['p50_ms']:.2f} | {v['p95_ms']:.2f} | {v['p99_ms']:.2f} |" for k, v in R["latency"].items()]
    (REP / "08_model_performance.md").write_text("\n".join(L) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
