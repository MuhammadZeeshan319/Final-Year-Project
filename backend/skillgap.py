"""
Skill Gap Analysis: the student's own skills (name + level) vs what a career needs.

  1. MATCH     every entered skill is matched to the catalog by name or alias ("cpp" = C++, "ms excel" = Excel),
               with a small typo tolerance; unknown skills are kept and reported, never dropped silently
  2. COMPARE   each requirement of the career -> strong (level met) / improve (have it, level too low) / missing
               "any of" requirements (a programming language) use the student's best matching skill
  3. SCORE     readiness = sum(weight x credit) / sum(weight); weight core 3, important 2, helpful 1;
               credit = min(your level / required level, 1), 0 if missing
  4. PLAN      start now (core gaps) -> next (important gaps) -> later (helpful gaps), each with a learning tip
  5. FIT       the same score for every career, to show which careers the student's skills already fit best
  6. SUMMARY   the LLM writes a short personal summary from these computed facts only; rule-based text if it
               is off or its answer fails validation. The numbers never come from the LLM.
"""
import difflib
import re

from career_bank import BANK
from skill_catalog import GROUPS, LEVELS, REQUIRE, SKILLS
import llm

WEIGHT = {"core": 3, "important": 2, "helpful": 1}
ORDER = {"core": 0, "important": 1, "helpful": 2}
PHASES = [("core", "Start now"), ("important", "Next"), ("helpful", "Later")]
MAX_SKILLS = 10  # a focused list; the page enforces the same limit
# every career must be fully reachable within the limit (an 'any of' requirement needs only one skill)
assert all(len(r) <= MAX_SKILLS for r in REQUIRE.values()), "a career lists more requirements than MAX_SKILLS"

CAREERS = {cid: {"id": cid, "title": c["title"], "field": f, "desc": c["desc"]}
           for f, b in BANK.items() for cid, c in b["careers"].items()}


# ---------------- 1. matching names to catalog skills ----------------
def _key(text):
    t = str(text).lower().strip()
    t = t.replace("c++", "cpp").replace("c#", "csharp").replace(".net", "dotnet").replace("node.js", "nodejs")
    t = re.sub(r"[^a-z0-9+#/ ]+", " ", t)
    return " ".join(t.split())


ALIAS = {}
for _sid, _s in SKILLS.items():
    for _name in [_s["name"], *_s["aliases"]]:
        k = _key(_name)
        assert ALIAS.get(k, _sid) == _sid, f"alias {_name!r} used by both {ALIAS.get(k)} and {_sid}"
        ALIAS[k] = _sid
_FUZZY = [k for k in ALIAS if len(k) >= 5]  # short names (c, r, js, ai) must match exactly


def match_skill(text):
    """Catalog id for a typed skill name, or None. Exact name/alias first, then close spelling ('pyhton')."""
    k = _key(text)
    if not k:
        return None
    if k in ALIAS:
        return ALIAS[k]
    if len(k) >= 5:
        close = difflib.get_close_matches(k, _FUZZY, n=1, cutoff=0.8)
        if close:
            return ALIAS[close[0]]
    return None


def clean_skills(skills):
    """[{name, level}] from the browser -> (matched {skill_id: level}, display names {skill_id: typed name}, unknown names).
    Duplicates keep the highest level."""
    have, typed, unknown = {}, {}, []
    for s in skills[:MAX_SKILLS]:
        name, level = " ".join(str(s.get("name", "")).split())[:60], int(s.get("level", 1))
        if not name:
            continue
        sid = match_skill(name)
        if sid is None:
            if name.lower() not in {u.lower() for u in unknown}:
                unknown.append(name)
            continue
        if level > have.get(sid, 0):
            have[sid], typed[sid] = level, name
    return have, typed, unknown


# ---------------- 2-3. compare and score ----------------
def _req_view(r):
    if r["skill"] in GROUPS:
        g = GROUPS[r["skill"]]
        return {"id": r["skill"], "name": g["name"], "category": "Technical", "options": [SKILLS[m]["name"] for m in g["members"]],
                "tip": r["tip"] or g["tip"]}
    s = SKILLS[r["skill"]]
    return {"id": r["skill"], "name": s["name"], "category": s["category"], "options": None, "tip": r["tip"] or s["tip"]}


def compare(career_id, have):
    """One row per requirement of the career with the student's best matching skill and a status."""
    rows = []
    for r in REQUIRE[career_id]:
        v = _req_view(r)
        members = GROUPS[r["skill"]]["members"] if r["skill"] in GROUPS else [r["skill"]]
        best = max(members, key=lambda m: have.get(m, 0))
        lvl = have.get(best, 0)
        status = "strong" if lvl >= r["level"] else "improve" if lvl else "missing"
        rows.append({**v, "importance": r["importance"], "required_level": r["level"],
                     "required_label": LEVELS[r["level"]], "your_level": lvl, "your_label": LEVELS.get(lvl),
                     "matched": SKILLS[best]["name"] if lvl else None, "status": status,
                     "credit": min(lvl / r["level"], 1.0)})
    return rows


def readiness(rows):
    total = sum(WEIGHT[r["importance"]] for r in rows)
    return round(sum(WEIGHT[r["importance"]] * r["credit"] for r in rows) / total, 3) if total else 0.0


def label(score):
    return "Getting started" if score < 0.4 else "On your way" if score < 0.7 else "Almost ready" if score < 0.9 else "Ready"


def _covered(career_id):
    out = set()
    for r in REQUIRE[career_id]:
        out.update(GROUPS[r["skill"]]["members"] if r["skill"] in GROUPS else [r["skill"]])
    return out


# ---------------- 6. summaries ----------------
def _names(rows, n=3):
    return [r["matched"] if r["options"] and r["matched"] else r["name"] for r in rows[:n]]


def _join(items):
    return items[0] if len(items) == 1 else ", ".join(items[:-1]) + " and " + items[-1]


def rule_summary(title, score, rows):
    strong = [r for r in rows if r["status"] == "strong"]
    gaps = sorted([r for r in rows if r["status"] != "strong"], key=lambda r: (ORDER[r["importance"]], r["status"] != "missing"))
    parts = [f"You are {round(score * 100)}% ready to start on the path to {title}."]
    if strong:
        parts.append(f"Your strongest skills for it are {_join(_names(strong))}.")
    core = [r for r in gaps if r["importance"] == "core"]
    if core:
        parts.append(f"Focus first on {_join(_names(core))}: these are core skills for this career.")
    elif gaps:
        parts.append(f"You already meet every core skill; next, work on {_join(_names(gaps))}.")
    else:
        parts.append("You meet every skill on this list. Keep building projects and experience.")
    return " ".join(parts)


def ai_summary(title, score, rows, extras):
    """Short personal summary written by the LLM from the computed facts. None if off or invalid."""
    facts = [f"Career: {title}", f"Readiness: {round(score * 100)}% ({label(score)})"]
    for r in rows:
        you = f"has {r['matched']} at {r['your_label']}" if r["your_level"] else "does not have it"
        facts.append(f"- {r['name']} ({r['importance']}, needs {r['required_label']}): student {you} -> {r['status']}")
    if extras:
        facts.append("Other skills the student has: " + ", ".join(extras))
    return llm.summarize_skill_gap(facts)


# ---------------- the analysis ----------------
def analyze(career_id, skills, use_ai=True):
    if career_id not in REQUIRE:
        raise ValueError(f"Unknown career {career_id!r}")
    have, typed, unknown = clean_skills(skills)
    career = CAREERS[career_id]
    rows = compare(career_id, have)
    score = readiness(rows)

    gaps = sorted([r for r in rows if r["status"] != "strong"],
                  key=lambda r: (ORDER[r["importance"]], r["status"] != "missing", -r["required_level"]))
    plan = []
    for imp, title in PHASES:
        items = [{"name": r["name"], "status": r["status"], "your_label": r["your_label"], "required_label": r["required_label"],
                  "options": r["options"], "tip": r["tip"]} for r in gaps if r["importance"] == imp]
        if items:
            plan.append({"phase": title, "importance": imp, "items": items})

    # skills the student has that this career does not list: where else they count
    covered = _covered(career_id)
    extras = []
    for sid, lvl in have.items():
        if sid in covered:
            continue
        used_by = [CAREERS[c]["title"] for c in REQUIRE if sid in _covered(c)][:3]
        extras.append({"name": SKILLS[sid]["name"], "typed": typed[sid], "level": LEVELS[lvl], "useful_for": used_by})

    fit = []
    if have:
        for cid in REQUIRE:
            rr = compare(cid, have)
            fit.append({"id": cid, "title": CAREERS[cid]["title"], "field": CAREERS[cid]["field"], "readiness": readiness(rr),
                        "strong": sum(r["status"] == "strong" for r in rr), "total": len(rr)})
        fit.sort(key=lambda x: (-x["readiness"], x["title"]))
        fit = [f for f in fit if f["readiness"] > 0][:5]

    summary, source = None, "rules"
    if use_ai and have:
        summary = ai_summary(career["title"], score, rows, [e["name"] for e in extras])
        source = "ai" if summary else "rules"
    if not summary:
        summary = rule_summary(career["title"], score, rows) if have else \
            f"Add the skills you already have to see how ready you are for {career['title']}."

    counts = {k: sum(r["status"] == k for r in rows) for k in ("strong", "improve", "missing")}
    return {
        # the first four keys are what the dashboard, history, admin page and database views read
        "career": career["title"], "career_id": career_id, "readiness": score,
        "todo": [r["name"] for r in gaps],
        "field": career["field"], "label": label(score), "counts": counts,
        "requirements": [{k: v for k, v in r.items() if k != "credit"} for r in rows],
        "plan": plan, "extras": extras, "unknown": unknown, "best_fit": fit,
        "summary": summary, "summary_source": source,
        "skills": [{"name": typed[sid], "skill": SKILLS[sid]["name"], "level": lvl} for sid, lvl in have.items()],
    }


def options():
    """What the page needs to build the form: careers with their requirements, and the catalog for suggestions."""
    careers = []
    for cid, c in CAREERS.items():
        careers.append({**c, "requirements": [{**{k: v for k, v in _req_view(r).items() if k != "tip"},
                                               "importance": r["importance"], "required_level": r["level"],
                                               "required_label": LEVELS[r["level"]]} for r in REQUIRE[cid]]})
    catalog = sorted(({"name": s["name"], "category": s["category"]} for s in SKILLS.values()), key=lambda s: s["name"].lower())
    return {"careers": careers, "catalog": catalog, "levels": [{"value": k, "label": v} for k, v in LEVELS.items()],
            "note": "Skill lists are curated guidance (not verified) for starting each career path. Levels are self-assessed."}
