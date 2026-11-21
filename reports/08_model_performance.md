# Edu Path - model performance testing (2026-11-22)

Deployed field model A (XGBoost, 12 questions), HSLS:09 n=10585, repeated stratified 5-fold x 5, seed 42. Values are mean [95% range over folds]. Produced by scripts/08_model_performance.py.

## 1. Reproducibility
Retraining with the step-5 settings gives the shipped model: max probability difference 0.0e+00 (identical).

## 2. Accuracy (held-out folds)

| metric | model A | baseline |
|---|---|---|
| top-1 accuracy | 0.505 [0.487-0.527] | 0.252 [0.252-0.252] |
| top-3 accuracy | 0.798 [0.787-0.812] | 0.573 [0.573-0.573] |
| macro-F1 | 0.468 [0.449-0.490] | |
| NDCG@3 | 0.675 [0.662-0.692] | |
| log loss | 1.392 [1.353-1.425] | 1.852 [1.851-1.852] |
| Brier score | 0.645 [0.625-0.661] | 0.833 [0.833-0.833] |
| expected calibration error | 0.026 [0.016-0.037] | |

## 3. Per field (out-of-fold, first repeat)

| field | n | precision | recall | F1 | top-3 recall |
|---|---|---|---|---|---|
| Business | 1590 | 0.442 | 0.444 | 0.443 | 0.802 |
| CS & IT | 395 | 0.449 | 0.276 | 0.342 | 0.463 |
| Education/Humanities/Arts | 1811 | 0.538 | 0.612 | 0.573 | 0.829 |
| Engineering & Tech | 1460 | 0.545 | 0.532 | 0.538 | 0.760 |
| Medical & Health | 2666 | 0.520 | 0.647 | 0.577 | 0.923 |
| Natural Sciences | 1298 | 0.454 | 0.310 | 0.368 | 0.745 |
| Social Sci/Law/Psych | 1365 | 0.496 | 0.384 | 0.433 | 0.709 |

## 4. Robustness to unanswered questions (top-3 accuracy)

| blank questions | 0 | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|---|
| top-3 | 0.770 | 0.761 | 0.756 | 0.741 | 0.733 | 0.723 | 0.706 |

## 5. Stability
Moving one agree/disagree answer by one step changed the top field in 1477 of 15425 cases (9.6%); the old top field stayed in the new top 3 in 99.3%.

Direction check - share of students whose Medical & Health probability is higher with FSc Pre-Medical than with: FSc Pre-Engineering 98.0%, ICS (Computer Science) 96.8%, I.Com (Commerce) 90.5%, FA / Humanities / Arts 98.9%.

## 6. Fairness (subgroups are not model inputs)

| group | n | top-1 | top-3 |
|---|---|---|---|
| sex: male | 4856 | 0.459 | 0.760 |
| sex: female | 5727 | 0.545 | 0.833 |
| family income (SES quintile): Q1 lowest | 963 | 0.476 | 0.772 |
| family income (SES quintile): Q2 | 1212 | 0.521 | 0.800 |
| family income (SES quintile): Q3 | 1741 | 0.502 | 0.791 |
| family income (SES quintile): Q4 | 2206 | 0.504 | 0.793 |
| family income (SES quintile): Q5 highest | 3736 | 0.507 | 0.815 |

## 7. Program retrieval (RAG) - TF-IDF (word + bigram), 48 documents, 43 careers

| setting | Hit@1 | Hit@3 | Recall@5 | MRR |
|---|---|---|---|---|
| similarity only | 0.953 | 1.000 | 1.000 | 0.977 |
| hybrid (app) | 1.000 | 1.000 | 1.000 | 1.000 |
| answers only (hard) | 0.791 | 0.953 | 0.895 | 0.881 |

## 8. Response time

In-process (FastAPI TestClient), one request at a time, LLM off, on the development PC. Network time is not included. LLM response times are in reports/07_rag_eval.md.

| operation | p50 ms | p95 ms | p99 ms |
|---|---|---|---|
| model only (1 student, predict_proba) | 0.55 | 0.72 | 2.12 |
| POST /predict-field (model + SHAP reasons) | 23.35 | 26.50 | 32.35 |
| POST /career/step (next question) | 4.23 | 5.39 | 8.37 |
| POST /programs/recommend (RAG, LLM off) | 5.07 | 5.80 | 6.32 |
