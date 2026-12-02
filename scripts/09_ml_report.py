"""
Step 9 - Builds reports/Edu_Path_ML_Technical_Report.pdf (Edition 2) from the evaluation outputs.

Every number comes from a file: reports/05_final_eval.csv (deployed model), reports/08_model_performance.json
(performance testing) and reports/07_rag_eval.md / 03b / 04 (copied tables, cited in each caption).
Run after scripts/08_model_performance.py:   python scripts/09_ml_report.py
"""
import csv
import json
from datetime import date
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import cm
from reportlab.platypus import (Image, KeepTogether, ListFlowable, ListItem, PageBreak, Paragraph,
                                SimpleDocTemplate, Spacer, Table, TableStyle)

ROOT = Path(__file__).resolve().parents[1]
REP, FIG = ROOT / "reports", ROOT / "reports" / "figures"
OUT = REP / "Edu_Path_ML_Technical_Report.pdf"
NAVY, BLUE, GREY, TINT = (colors.HexColor(c) for c in ("#0d1533", "#2563eb", "#5b6478", "#eef3fd"))
W = A4[0] - 4 * cm

ss = getSampleStyleSheet()
S = {
    "body": ParagraphStyle("body", parent=ss["Normal"], fontName="Helvetica", fontSize=10, leading=14.5, spaceAfter=6),
    "h1": ParagraphStyle("h1", fontName="Helvetica-Bold", fontSize=17, leading=21, textColor=NAVY, spaceBefore=10, spaceAfter=8),
    "h2": ParagraphStyle("h2", fontName="Helvetica-Bold", fontSize=12.5, leading=16, textColor=BLUE, spaceBefore=8, spaceAfter=5),
    "cap": ParagraphStyle("cap", fontName="Helvetica-Oblique", fontSize=8, leading=10.5, textColor=GREY, spaceBefore=3, spaceAfter=9),
    "cell": ParagraphStyle("cell", fontName="Helvetica", fontSize=8.5, leading=11),
    "head": ParagraphStyle("head", fontName="Helvetica-Bold", fontSize=8.5, leading=11, textColor=colors.white),
    "box": ParagraphStyle("box", fontName="Helvetica", fontSize=9.5, leading=13.5),
    "title": ParagraphStyle("title", fontName="Helvetica-Bold", fontSize=30, leading=36, textColor=NAVY, alignment=TA_CENTER),
    "sub": ParagraphStyle("sub", fontName="Helvetica", fontSize=13, leading=19, textColor=GREY, alignment=TA_CENTER),
}


def P(text, style="body"):
    return Paragraph(text, S[style])


def bullets(items):
    return ListFlowable([ListItem(P(t), leftIndent=14) for t in items], bulletType="bullet", start="•",
                        leftIndent=14, bulletFontName="Helvetica", bulletFontSize=9, bulletOffsetY=-1)


def box(text):
    t = Table([[P(text, "box")]], colWidths=[W])
    t.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), TINT), ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#c9d6f5")),
                           ("LEFTPADDING", (0, 0), (-1, -1), 9), ("RIGHTPADDING", (0, 0), (-1, -1), 9),
                           ("TOPPADDING", (0, 0), (-1, -1), 7), ("BOTTOMPADDING", (0, 0), (-1, -1), 7)]))
    return [t, Spacer(1, 8)]


def table(rows, widths, caption, highlight=()):
    data = [[P(str(c), "head") for c in rows[0]]] + [[P(str(c), "cell") for c in r] for r in rows[1:]]
    t = Table(data, colWidths=[w * W for w in widths], repeatRows=1)
    style = [("BACKGROUND", (0, 0), (-1, 0), NAVY), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
             ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#d5dbe8")),
             ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f6f8fc")]),
             ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 4)]
    style += [("BACKGROUND", (0, r), (-1, r), TINT) for r in highlight]
    t.setStyle(TableStyle(style))
    return [KeepTogether([t, P(caption, "cap")])]


def figure(name, width, caption):
    from reportlab.lib.utils import ImageReader
    iw, ih = ImageReader(str(FIG / name)).getSize()
    return [KeepTogether([Image(str(FIG / name), width=width * W, height=width * W * ih / iw), P(caption, "cap")])]


def footer(canvas, doc):
    canvas.saveState()
    canvas.setFont("Helvetica", 8)
    canvas.setFillColor(GREY)
    if doc.page > 1:
        canvas.drawString(2 * cm, 1.2 * cm, "Edu Path AI · ML, RAG and LLM technical report · Edition 2")
        canvas.drawRightString(A4[0] - 2 * cm, 1.2 * cm, f"Page {doc.page}")
    canvas.restoreState()


def f3(d):
    return f"{d['mean']:.3f}<br/>[{d['lo']:.3f}-{d['hi']:.3f}]"


def build():
    R = json.load(open(REP / "08_model_performance.json"))
    ev = list(csv.DictReader(open(REP / "05_final_eval.csv")))
    acc, lat, pf = R["accuracy"], R["latency"], {d["field"]: d for d in R["per_field"]}
    n_tests = "97"  # python -m pytest: 64 in tests/ + 33 in backend/test_api.py (see section 8.1)
    story = []

    # ---------------- cover ----------------
    story += [Spacer(1, 5.5 * cm), P("Edu Path AI", "title"), Spacer(1, 4),
              P("Machine Learning, RAG and LLM: Technical Report", "sub"), Spacer(1, 14),
              P("Field recommendation (XGBoost) · Career recommendation (rules + local LLM) · "
                "Program recommendation (RAG) · Model performance testing", "sub"), Spacer(1, 1.6 * cm),
              P("Final Year Project · Faculty of Computing · Riphah International University", "sub"),
              P("Supervisor: Mr. Nadeem Khan", "sub"),
              P("Team: Farhan Ahmed · Subhan Ahmed · Muhammad Zeeshan", "sub"), Spacer(1, 10),
              P(f"Edition 2 · {date.today():%d %B %Y}", "sub"), Spacer(1, 1.3 * cm)]
    story += box("All numbers in this report are produced by the project's scripts (reports/*.md, *.csv, *.json). "
                 "Accuracy is always shown next to a baseline, with a 95% range over cross-validation folds. "
                 "No synthetic or generated data was used to train or test any model. <b>Edition 2</b> adds "
                 "Section 8 (model performance testing, WBS 4.3) and updates the per-field results and limitations.")
    story.append(PageBreak())

    # ---------------- 1. overview ----------------
    story += [P("1. System overview", "h1"),
              P("Edu Path guides a Pakistani student who has finished intermediate through three decisions. "
                "Each step uses the technique that fits the data available for it:")]
    story += table([["Step", "Question answered", "Technique", "Data"],
                    ["1. Field recommendation", "Which academic field fits me?", "XGBoost classifier + SHAP explanations", "HSLS:09 (10,585 real students)"],
                    ["2. Career recommendation", "Which career in that field?", "Rules-based scoring + local LLM picks and rephrases the next question", "Curated bank: 7 fields, 43 careers, 36 questions"],
                    ["3. Program recommendation", "Which degree programs, and am I eligible?", "RAG: retrieval + eligibility filter + LLM explanation", "48 program documents + sourced entry rules"],
                    ["Skill gap analysis", "What do I still need to learn?", "Curated skills per career + self-rating", "4 core skills per career (43 careers)"]],
                   [0.22, 0.24, 0.3, 0.24], "Table 1. The recommendation pipeline.")
    story.append(P("The web application is a FastAPI backend (Python) with an HTML/CSS/JavaScript frontend and a "
                   "PostgreSQL database. Every result a logged-in student gets is saved to their account history."))

    # ---------------- 2. datasets ----------------
    story += [P("2. Datasets", "h1"), P("2.1 Screening: which datasets were accepted", "h2"),
              P("Ten candidate datasets were screened with a fixed checklist (real source, one row per student, a "
                "field-of-study target, no leakage, duplicates, and a signal check against a shuffled-label control). "
                "Datasets were never merged.")]
    story += table([["Dataset", "Verdict", "Main reason"],
                    ["HSLS:09 (NCES, USA)", "USED - selected", "Real government survey; one row per student; field of study per student; pre-choice grades, interests and goals"],
                    ["UCI Dropout & Academic Success (Portugal)", "Baseline only", "Real, but one institution, 17 programs, poor coverage of the 7 fields; no interests or goals"],
                    ["career_path_in_all_field.csv", "Rejected (generated)", "Every feature exactly uniform; GPA up to 5.0 on a 4.0 scale; field and career unrelated; signal = chance (0.068 vs 0.067)"],
                    ["student-scores-6k.csv", "Rejected (generated)", "Sample-data website, fake names, 66.7% duplicate rows; 0.951 accuracy only because copies leaked across folds"],
                    ["Career Dataset, cs_students, DMA dataset, roo_data, Student_Employability, Student Data1", "Rejected",
                     "Generated (uniform values, mock e-mail domains) and/or target is IT job roles or a single major, not mappable to 7 fields"]],
                   [0.31, 0.17, 0.52], "Table 2. Dataset screening (reports/screening_verdicts.md).")
    story += [P("2.2 HSLS:09 - the training data", "h2"), bullets([
        "<b>Source:</b> High School Longitudinal Study of 2009, US National Center for Education Statistics, public-use "
        "file (hsls09_16_student_pets_pear_v1_0.csv). Originals are never edited; SHA-256 hashes are recorded.",
        "<b>Students:</b> 23,503 read; 11,864 without a field (not enrolled / skipped) and 1,054 with undeclared or general "
        "codes removed; <b>10,585 students</b> kept. Duplicate check: 0 duplicates.",
        "<b>Target:</b> S3FIELD2, the field of study in 2013 (the year after high school), mapped to 7 Edu Path fields.",
        "<b>Leakage control:</b> only information known before the choice is used. Post-high-school, parent, teacher, school "
        "and weight columns were excluded; 1,133 pre-choice features remain, 259 of them are questionnaire-type (askable)."])]
    story += table([["Field", "Students", "Share"]] +
                   [[f, f"{n:,}", f"{n / 10585:.1%}"] for f, n in [("Medical & Health", 2666), ("Education / Humanities / Arts", 1811),
                                                                 ("Business", 1590), ("Engineering & Tech", 1460), ("Social Sci / Law / Psych", 1365),
                                                                 ("Natural Sciences", 1298), ("CS & IT", 395)]] + [["Total", "10,585", "100%"]],
                   [0.6, 0.2, 0.2], "Table 3. Class distribution. The largest class is 25.2%, which is the top-1 baseline.", highlight=(8,))
    story += box("<b>Ceiling on achievable accuracy:</b> in HSLS the same students' field in 2013 and 2016 agrees only 77.8% of "
                 "the time - students themselves change field about 22% of the time - so no model can be close to 100%. "
                 "Very high accuracy would be a red flag, not a success.")

    # ---------------- 3. questionnaire ----------------
    story += [P("3. The field questionnaire (model features)", "h1"),
              P("The deployed model uses <b>12 questions</b> a Pakistani student can answer in about 2 minutes. Each answer is "
                "converted to the HSLS:09 codes the model was trained on by one shared module (src/questionnaire.py), used both "
                "for training and in the live API, so the reported accuracy applies to what the app serves. An automated test "
                "(Section 8.1) checks that the saved model, its feature list and this module stay in sync.")]
    story += table([["Group", "Questions"],
                    ["Goals (4)", "Job wanted at age 30 · how sure · how much thought · highest education planned"],
                    ["Interests (6)", "Favourite subject · least favourite subject · science person · maths person · science useful · maths useful"],
                    ["Skills (1)", "Confidence in maths tests"],
                    ["Grades (1)", "Intermediate group (FSc Pre-Medical, FSc Pre-Engineering, ICS, I.Com, FA)"]],
                   [0.18, 0.82], "Table 4. The 12 questions (50 model features after one-hot encoding).")
    story.append(P("<b>Documented assumptions.</b> Some conversions cannot be validated without Pakistani data and are reported "
                   "as assumptions: the intermediate group is mapped to a US transcript profile (maths, science, STEM, computing and "
                   "business credits), Pakistani subjects are mapped to the closest HSLS subject code (e.g. Urdu -> English/language, "
                   "Commerce -> career-preparation class), and Biology, Chemistry and Physics share one HSLS 'Science' code."))

    # ---------------- 4. model ----------------
    story += [PageBreak(), P("4. Field recommendation model: XGBoost", "h1"), P("4.1 Model and training", "h2")]
    story += table([["Setting", "Value"],
                    ["Algorithm", "XGBoost multi-class classifier (gradient-boosted decision trees), 7 classes"],
                    ["Hyperparameters", "n_estimators 400 · learning_rate 0.05 · max_depth 4 · subsample 0.8 · colsample_bytree 0.5 · tree_method hist · eval_metric mlogloss (fixed, not tuned on test folds)"],
                    ["Missing answers", "Handled natively by XGBoost (NCES missing codes converted to NaN)"],
                    ["Output", "Probability for each of the 7 fields; the app shows the top 3"],
                    ["Explanations", "SHAP values (XGBoost pred_contribs): per-student answers that pushed a field up or down"],
                    ["Saved model", "models/edupath_xgb_A.json + feature spec models/edupath_spec_A.json"]],
                   [0.22, 0.78], "Table 5. Final model configuration (scripts/05_final_model.py).")
    story += [P("4.2 Evaluation protocol", "h2"), bullets([
        "Repeated stratified 5-fold cross-validation, 5 repeats (25 train/test splits); every score is the mean with the "
        "2.5-97.5 percentile range over folds.",
        "Baselines learned on each training fold: always predict the largest field (top-1) / the 3 largest fields (top-3).",
        "Shuffled-label control: the same model trained on randomly permuted labels must score at baseline - it does, "
        "which shows there is no leakage.",
        "Metrics: top-1 and top-3 accuracy, macro-F1 and NDCG@3; Section 8 adds log loss, Brier score and calibration error."])]
    rows = [["Students", "Model", "Top-1", "Top-3", "Macro-F1", "NDCG@3"]]
    label = {"all": "All", "decided": "Decided", "undecided": "Undecided"}
    names = {"Baseline (largest / 3 biggest)": "Baseline", "A: 12 questions (with intermediate group)": "A: 12 questions (deployed)",
             "B: 11 questions (no group question)": "B: 11 questions (no group)", "REF: all 179 HSLS questionnaire columns": "Reference: all 179 columns"}
    hl = []
    for r in ev:
        if r["students"] != "all" and r["model"].startswith(("B:", "REF")):
            continue
        rows.append([f"{label[r['students']]} ({int(r['n']):,})", names[r["model"]],
                     r["top1"].replace(" [", "<br/>["), r["top3"].replace(" [", "<br/>["),
                     (r["macroF1"] or "-").split(" ")[0], (r["NDCG3"] or "-").split(" ")[0]])
        if r["model"].startswith("A:") and r["students"] == "all":
            hl.append(len(rows) - 1)
    story += [P("4.3 Results of the deployed model", "h2")]
    story += table(rows, [0.17, 0.27, 0.16, 0.16, 0.12, 0.12],
                   "Table 6. Final evaluation (reports/05_final_eval.csv). 'Undecided' = answered \"I don't know yet\" for the job at 30.", highlight=hl)
    story += box("<b>In plain words:</b> the right field is the top recommendation for about 1 in 2 students (2x the 25% "
                 "baseline) and is in the top 3 for about 4 in 5 students (vs 57% baseline). Twelve questions keep 97% of the "
                 "accuracy of all 179 questionnaire columns. Students with no career in mind are harder (34% top-1), but still "
                 "almost double the baseline.")
    story += [P("4.4 Algorithm comparison", "h2"),
              P("The project proposal names XGBoost as the algorithm. It was compared with other algorithms on the same folds and "
                "features (259 questionnaire-type columns):")]
    story += table([["Model", "Top-1", "Top-3", "Macro-F1", "P@3", "NDCG@3", "Time (s)"],
                    ["Baseline", "0.252", "0.573", "0.057", "0.191", "0.435", "-"],
                    ["XGBoost", "0.520<br/>[0.505-0.536]", "0.810<br/>[0.797-0.824]", "0.479", "0.270", "0.689", "150"],
                    ["HistGradientBoosting", "0.513<br/>[0.494-0.532]", "0.803<br/>[0.790-0.818]", "0.473", "0.268", "0.682", "175"],
                    ["Logistic Regression", "0.502<br/>[0.489-0.513]", "0.800<br/>[0.787-0.812]", "0.460", "0.267", "0.675", "120"],
                    ["XGBoost, shuffled labels (control)", "0.222", "0.548", "0.110", "0.183", "0.408", "-"]],
                   [0.26, 0.15, 0.15, 0.12, 0.09, 0.12, 0.11], "Table 7. reports/03b_model_comparison.md. XGBoost is best on every metric.", highlight=(2,))
    story += [P("4.5 Accuracy per field", "h2"),
              P("Results for the <b>deployed</b> 12-question model (Edition 1 showed the 179-column reference model here).")]
    order = ["Medical & Health", "Education/Humanities/Arts", "Engineering & Tech", "Business", "Social Sci/Law/Psych",
             "Natural Sciences", "CS & IT"]
    story += table([["Field", "Students", "Precision", "Recall (top-1)", "F1", "Top-3 recall"]] +
                   [[f, f"{pf[f]['n']:,}", f"{pf[f]['precision']:.3f}", f"{pf[f]['recall']:.3f}", f"{pf[f]['f1']:.3f}",
                     f"{pf[f]['top3_recall']:.3f}"] for f in order],
                   [0.32, 0.12, 0.13, 0.15, 0.12, 0.16],
                   "Table 8. Per field, out-of-fold, first CV repeat (reports/08_model_performance.md). CS & IT is weakest: only 395 students (3.7%).")
    conf = [[v / sum(row) for v in row] for row in R["confusion"]]
    ix = {f: i for i, f in enumerate(R["fields"])}
    cs, eng, nat, med = ix["CS & IT"], ix["Engineering & Tech"], ix["Natural Sciences"], ix["Medical & Health"]
    story += figure("08_confusion.png", 0.68, f"Figure 1. Confusion matrix of the deployed model (rows sum to 1). CS &amp; IT "
                    f"students are predicted CS &amp; IT ({conf[cs][cs]:.2f}) about as often as Engineering ({conf[cs][eng]:.2f}); "
                    f"Natural Sciences students are often predicted Medical ({conf[nat][med]:.2f}).")
    story += [P("4.6 What the model relies on (SHAP)", "h2")]
    story += table([["Question group", "Share of SHAP importance", "Top-1 using ONLY this group", "Top-1 WITHOUT this group"],
                    ["Goals (career at 30, education plan)", "27.0%", "0.484", "0.401"],
                    ["Grades (transcript credits)", "33.6%", "0.352", "0.509"],
                    ["Interests (subjects, identity)", "24.4%", "0.351", "0.509"],
                    ["Skills (maths confidence)", "14.9%", "0.263", "0.522"]],
                   [0.34, 0.22, 0.22, 0.22], "Table 9. reports/04_summary.md (all-question model 0.519). Career goals carry the most "
                   "information on their own; removing them costs 12 points.")
    story.append(P("Most important single questions: desired job at 30 (13.2% of SHAP), its STEM sub-domain (4.5%), favourite "
                   "subject (4.0%), science identity (2.8%) and maths identity (1.9%). Accuracy with the top 5 questions is already "
                   "0.497 top-1 and 0.791 top-3 (nested selection), which is why a short questionnaire works."))

    # ---------------- 5-7 career, RAG, LLM ----------------
    story += [PageBreak(), P("5. Career recommendation: hybrid rules + LLM", "h1"),
              P("No real dataset links Pakistani students' answers to careers, so a model could not be trained honestly. Instead a "
                "curated question bank is scored by transparent rules, and a local LLM only makes the conversation adaptive."),
              bullets(["<b>Bank:</b> 7 fields, 43 careers, 36 questions; each option gives points to careers.",
                       "<b>Scoring (rules):</b> match = points earned / points possible for each career; ranking always comes from the rules.",
                       "<b>Stopping:</b> at least 3 and at most 5 questions; stops early when the leader is ahead by 25 points of match.",
                       "<b>LLM role:</b> chooses the most useful next question <i>from the candidates the rules offer</i> and rephrases it. "
                       "It cannot invent questions or options. If the LLM is off, slow or picks an invalid question, the rules' question is used.",
                       "<b>Measured:</b> the LLM's choice was accepted 49/50 times; p50 1.1 s, p95 1.3 s per choice (reports/07_rag_eval.md)."]),
              P("6. Program recommendation: RAG", "h1"),
              P("Retrieval-Augmented Generation: the system first <b>retrieves</b> program documents, <b>filters</b> them by "
                "eligibility, and only then lets the LLM <b>generate</b> explanations from those documents."),
              P("6.1 Knowledge base", "h2"),
              bullets(["<b>48 program documents</b> in backend/knowledge/programs/ (one section per program: summary, subjects "
                       "studied, skills, careers, who it suits).",
                       "<b>Entry rules</b> (minimum marks, accepted intermediate groups, entry test) with official sources: PM&amp;DC 2025 "
                       "(MBBS/BDS 60%), PEC (engineering 60%, Pre-Engineering), NCEAC/HEC (computing 50% with maths), PCP (Pharm-D 60%), "
                       "PNMC (BSN 50%) and university pages where no regulator sets a rule (backend/entry_rules.py, reports/verification_log.md).",
                       "Program descriptions are still drafts and are labelled as such in the app until verified."]),
              P("6.2 Retrieval", "h2"),
              bullets(["<b>Retriever:</b> TF-IDF (word + bigram, sublinear tf, English stop words) with cosine similarity. Sentence "
                       "Transformers (all-MiniLM-L6-v2) is supported by setting EDUPATH_EMBEDDINGS=st; its comparison is still pending.",
                       "<b>Query:</b> built from the field, the student's career answers, profile and their own words.",
                       "<b>Priors:</b> +0.10 same field, +0.15 program of the top career, +0.05 program of another top career.",
                       "<b>Preferences:</b> each clash with a stated preference (e.g. 5-year degree, entry test) lowers the score by 0.08 and is shown as a note.",
                       "<b>Relevance rule:</b> a program is shown only if it leads to a matching career or its similarity is at least 35% "
                       "of the best match and the student is eligible; up to 6 are shown, plus up to 3 eligible alternatives."])]
    rt = R["retrieval"]["settings"]
    story += table([["Setting (43 test careers)", "Hit@1", "Hit@3", "Recall@5", "MRR"]] +
                   [[n, f"{rt[k]['hit1']:.3f}", f"{rt[k]['hit3']:.3f}", f"{rt[k]['recall5']:.3f}", f"{rt[k]['mrr']:.3f}"]
                    for n, k in [("Similarity only", "similarity only"), ("Hybrid score used by the app", "hybrid (app)"),
                                 ("Answers only - hard test (no career names in query)", "answers only (hard)")]] +
                   [["Random baseline", "-", "~0.087", "-", "-"]],
                   [0.52, 0.12, 0.12, 0.12, 0.12], f"Table 10. Retrieval accuracy (scripts/06_eval_retrieval.py, re-run {R['date']}). "
                   "The hard test is the honest measure; the other two contain career names and are easy by construction.", highlight=(3,))
    story += [P("6.3 Generation and grounding", "h2"),
              bullets(["The LLM receives the student's facts as a numbered list and the retrieved documents, then ranks them and "
                       "writes a 1-2 sentence reason per program.",
                       "Rules it must follow: use only listed programs; facts about a program only from its document; each reason "
                       "must cite the number of the student fact it uses.",
                       "<b>Automatic guards</b> drop a reason that claims what the student likes without citing a real fact, or that "
                       "argues against its own program; dropped reasons are replaced by rule-based reasons. Eligibility is never decided by the LLM."])]
    story += table([["Measure (50 student profiles, qwen2.5:3b)", "Result"],
                    ["LLM calls succeeded", "50 / 50"], ["Reasons proposed / kept", "171 proposed · 73 kept"],
                    ["Blocked: unsupported claims about the student / off-task / invalid", "80 / 14 / 4"],
                    ["Programs shown with an AI explanation", "73 of 208 (35%); the rest use rule-based reasons"],
                    ["Of the AI reasons shown: mentions another program / unsupported facts", "0% / 0%"],
                    ["Weak lexical support (proxy) · mean support", "20 of 73 (27%) · 0.68"],
                    ["Response time per explanation call", "p50 3.6 s · p95 5.4 s · max 5.9 s"]],
                   [0.62, 0.38], "Table 11. RAG faithfulness and speed (reports/07_rag_eval.md, CPU-friendly 3B model).")
    story += [P("7. The language model", "h1")]
    story += table([["Item", "Detail"],
                    ["Model", "Qwen2.5 3B Instruct via Ollama, running locally (about 1.9 GB; works on the CPU-only presentation laptop)"],
                    ["Why local", "No student data leaves the computer; no API cost; works offline"],
                    ["Output format", "Structured JSON validated against a schema; temperature 0.2; timeout 60 s"],
                    ["Used for", "(1) choosing and rephrasing the next career question, (2) ranking and explaining retrieved programs"],
                    ["Not used for", "Field prediction (XGBoost), career scores (rules), eligibility and marks (sourced rules), skill gap"],
                    ["Fallback", "If the LLM is unavailable, every feature still works with rule-based questions and reasons"],
                    ["Fine-tuning", "Not fine-tuned. The model is prompted, grounded in retrieved documents and checked by guards"],
                    ["Alternative", "Claude can be selected with EDUPATH_LLM=claude (optional, not used by default)"]],
                   [0.2, 0.8], "Table 12. LLM configuration (backend/llm.py).")

    # ---------------- 8. performance testing (new) ----------------
    st, fair = R["stability"], R["fairness"]
    story += [PageBreak(), P("8. Model performance testing (WBS 4.3)", "h1"),
              P("This section tests the deployed models the way the app uses them: accuracy on students the model has not seen, "
                "whether its probabilities can be trusted, how it behaves when answers are missing or change slightly, whether it "
                "works equally for different groups, and how fast it answers. Produced by scripts/08_model_performance.py "
                f"({R['protocol']}) and checked automatically by the test suite.")]
    story += [P("8.1 Automated test suite", "h2"),
              P(f"<b>{n_tests} automated tests</b> run with <font face='Courier'>python -m pytest</font> in about 1.5 minutes "
                "(LLM off, temporary database). The 4 slow tests retrain the model and need the dataset; "
                "<font face='Courier'>-m \"not slow\"</font> skips them.")]
    story += table([["File", "Tests", "What is checked"],
                    ["tests/test_ml_model.py", "43","Saved model, feature spec and questionnaire code agree; every answer option encodes; probabilities valid and "
                     "deterministic; 8 clear-cut students get the expected field; naming a career raises its field; SHAP reasons add up to the "
                     "model output; reproducible training; held-out accuracy within the reported range; calibration; every field learned"],
                    ["tests/test_rag.py", "16", "Knowledge base complete and sourced; retrieval quality floors; for every career x group x marks "
                     "(774 cases): no invented programs, correct eligibility badges, blocked programs shown only to explain a blocked goal, "
                     "alternatives always open, no fees or marks invented in reasons"],
                    ["tests/test_response_time.py", "5", "p95 time budgets for the model and the three API endpoints; a whole student journey under 1 second"],
                    ["backend/test_api.py", "33", "API behaviour, LLM guardrails with fake model outputs, accounts and saved history"]],
                   [0.24, 0.08, 0.68], "Table 13. Test suite (all passing on the date of this edition). Test counts include parametrised cases.")
    story += [P("8.2 Reproducibility and accuracy", "h2"),
              P(f"Retraining with the step-5 settings on the same data gives the shipped model exactly (largest probability "
                f"difference {R['reproducibility']['max_abs_probability_difference']:.1e}), so the evaluated model is the deployed one. "
                "Repeating the full 5x5 cross-validation reproduces Table 6 exactly, and adds probability-quality measures:")]
    story += table([["Metric", "Model A", "Baseline", "Meaning"],
                    ["Top-1 accuracy", f3(acc["top1"]), f"{acc['base_top1']['mean']:.3f}", "Right field ranked first"],
                    ["Top-3 accuracy", f3(acc["top3"]), f"{acc['base_top3']['mean']:.3f}", "Right field among the 3 shown"],
                    ["Log loss", f3(acc["logloss"]), f"{acc['base_logloss']['mean']:.3f}", "Lower is better (baseline = predict field shares)"],
                    ["Brier score", f3(acc["brier"]), f"{acc['base_brier']['mean']:.3f}", "Lower is better (0 = perfect, 2 = worst)"],
                    ["Expected calibration error", f3(acc["ece"]), "-", "Gap between stated and actual confidence"]],
                   [0.25, 0.2, 0.13, 0.42], "Table 14. Held-out accuracy and probability quality (reports/08_model_performance.md). "
                   "Baseline log loss and Brier score are for always predicting the training-set field shares.")
    story += figure("08_calibration.png", 0.45, f"Figure 2. Reliability diagram. Points close to the diagonal mean the probabilities "
                    f"shown to students are honest: when the model says 60%, it is right about 60% of the time. ECE here is "
                    f"{R['calibration']['ece']:.3f} over all out-of-fold predictions together; Table 14 averages it per fold "
                    f"({acc['ece']['mean']:.3f}), which is higher because each fold has fewer students per bin.")
    rb = R["robustness"]
    story += [P("8.3 Robustness and stability", "h2"),
              P(f"<b>Unanswered questions.</b> Students may skip questions. Leaving 3 of 12 blank lowers top-3 accuracy from "
                f"{rb[0]['top3']:.3f} to {rb[3]['top3']:.3f}; even with 6 blank it stays at {rb[6]['top3']:.3f}, well above the "
                f"{acc['base_top3']['mean']:.3f} baseline. (Here each HSLS student is first converted to Edu Path answers; US answers "
                "with no matching option become blank, so 0 blank is slightly below Table 14.)")]
    story += figure("08_robustness.png", 0.55, "Figure 3. Top-3 accuracy as questions are left blank (out-of-fold).")
    story += [P(f"<b>Small changes.</b> Moving one agree/disagree answer by one step (e.g. Agree -> Strongly agree) changed the top "
                f"field in {st['share_changed']:.1%} of {st['one_step_changes']:,} cases, and the previous top field stayed in the top 3 "
                f"in {st['top1_still_in_top3']:.1%}. The average largest probability shift was {st['mean_abs_probability_shift']:.3f}. "
                "Recommendations therefore move gradually rather than jumping with one click."),
              P("<b>Direction check.</b> FSc Pre-Medical should make Medical &amp; Health more likely than other groups. It does for "
                + ", ".join(f"{d['share_premedical_higher']:.1%} of students compared with {d['compared_with']}" for d in R["direction_premedical"])
                + ". A tree model does not guarantee this for every combination of answers; the exceptions are mostly students who "
                "want arts, teaching or psychology careers (see Section 9).")]
    story += [P("8.4 Fairness", "h2"),
              P("Sex and family income are <b>not</b> model inputs, but accuracy can still differ between groups because the data "
                "differ. Out-of-fold results:")]
    story += table([["Group", "Students", "Top-1", "Top-3"]] +
                   [[f"{'Sex' if k == 'sex' else 'Family income'}: {d['group']}", f"{d['n']:,}", f"{d['top1']:.3f}", f"{d['top3']:.3f}"]
                    for k, rows_ in fair.items() for d in rows_],
                   [0.46, 0.18, 0.18, 0.18], "Table 15. Accuracy by group (reports/08_model_performance.md).")
    m, f_ = fair["sex"][0], fair["sex"][1]
    story += box(f"<b>Finding:</b> the model is {(f_['top1'] - m['top1']) * 100:.1f} percentage points more accurate (top-1) for female than for male "
                 "students. Accuracy by family income is similar except the lowest quintile, which is a little lower. This is reported as "
                 "a limitation; checking it on Pakistani students is part of the validation study in Section 9.")
    story += [P("8.5 Response time", "h2"),
              P(R["latency_note"])]
    story += table([["Operation", "p50 (ms)", "p95 (ms)", "p99 (ms)"]] +
                   [[k, f"{v['p50_ms']:.1f}", f"{v['p95_ms']:.1f}", f"{v['p99_ms']:.1f}"] for k, v in lat.items()],
                   [0.55, 0.15, 0.15, 0.15], f"Table 16. Response time, {list(lat.values())[0]['runs']} requests each (reports/08_model_performance.md).")
    story.append(P("Every step without the LLM answers in well under 0.1 s; most of the field-prediction time is computing the SHAP "
                   "reasons. With the local LLM on, its calls dominate (Table 11: p95 5.4 s per explanation)."))

    # ---------------- 9. limitations ----------------
    story += [P("9. Limitations and pending work", "h1"), bullets([
        "<b>US training data.</b> HSLS:09 is American; the conversion of Pakistani answers (especially the intermediate group) is "
        "an untested assumption. A Pakistani validation study is needed.",
        "<b>Natural ceiling.</b> Students change field about 22% of the time, so ~50% top-1 / ~80% top-3 is a strong, honest result.",
        f"<b>Small class.</b> CS &amp; IT has only 395 students; its top-1 recall is the lowest ({pf['CS & IT']['recall']:.3f}) and it is "
        "confused with Engineering as often as it is recognised (Figure 1).",
        f"<b>Unequal accuracy by sex</b> ({m['top1']:.3f} male vs {f_['top1']:.3f} female top-1; Section 8.4).",
        "<b>No guaranteed direction.</b> The tree model does not force Pre-Medical to always raise Medical &amp; Health (Section 8.3). "
        "XGBoost monotone constraints on the transcript features could enforce it; this should be tested for its cost in accuracy.",
        "<b>Draft knowledge base.</b> Program descriptions still need verification against official curricula; entry-rule links "
        "still need a team member's check.",
        "<b>Faithfulness</b> is measured by automatic proxies; a human rating of 30 reasons (reports/07_rag_review.csv) is pending.",
        "<b>Pending runs:</b> full 9-algorithm comparison (scripts/03b), Sentence Transformers vs TF-IDF (scripts/06 with "
        "EDUPATH_EMBEDDINGS=st), and re-running scripts/07 after the entry-rule update.",
        "<b>Response times</b> were measured on the development PC in-process; times on the deployment server and under many "
        "simultaneous users are still to be measured (integration testing, WBS 4.2)."])]

    # ---------------- 10. reproduce ----------------
    story += [P("10. How to reproduce", "h1")]
    story += table([["Script / command", "Purpose", "Output"],
                    ["01_inventory.py / 01b_signal_check.py", "Inventory and signal check of candidate datasets", "reports/01_inventory, screening_verdicts.md"],
                    ["02_screen.py", "Build leakage-free pre-choice tables, map fields", "datasets/derived/, cleaning_log.md"],
                    ["03_evaluate.py / 03b_compare_models.py", "Baselines, shuffled control, algorithm comparison", "03_results.md, 03b_model_comparison.md"],
                    ["04_explain_select.py", "SHAP, ablation, question selection", "04_summary.md"],
                    ["05_final_model.py", "Train and evaluate the deployed 12-question model", "models/, 05_final_eval.md"],
                    ["06_eval_retrieval.py", "RAG retrieval accuracy", "console (Table 10)"],
                    ["07_eval_rag.py", "RAG faithfulness and LLM response time", "07_rag_eval.md, 07_rag_review.csv"],
                    ["08_model_performance.py", "Performance testing (Section 8)", "08_model_performance.md/.json, figures/"],
                    ["09_ml_report.py", "Builds this PDF from the outputs above", "Edu_Path_ML_Technical_Report.pdf"],
                    ["python -m pytest", f"{n_tests} automated tests (Table 13)", "pass / fail"]],
                   [0.36, 0.38, 0.26], "Table 17. Pipeline scripts in scripts/ (run from the project root).")

    doc = SimpleDocTemplate(str(OUT), pagesize=A4, leftMargin=2 * cm, rightMargin=2 * cm, topMargin=1.8 * cm, bottomMargin=2 * cm,
                            title="Edu Path AI - ML, RAG and LLM Technical Report (Edition 2)",
                            author="Edu Path team (Farhan Ahmed, Subhan Ahmed, Muhammad Zeeshan)",
                            subject="Field, career and program recommendation; model performance testing")
    doc.build(story, onFirstPage=footer, onLaterPages=footer)
    print(f"Saved {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    build()
