// Edu Path AI - Program Recommendation.   programs.html#<field>
// 1. career context (from the career stage)  2. program profile: marks + 5 questions + optional own words
// 3. RAG: POST /programs/recommend -> retrieve from the knowledge base, check eligibility, LLM explains.
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const pct = (x) => `${Math.round(x * 100)}%`;
const fieldResult = EP.store.get("ep_result");
const interGroup = fieldResult?.answers?.inter_group || null;
const SL = "ep_shortlist";
const VIEWS = ["view-none", "view-q", "view-summary", "view-loading", "view-results", "view-error"];
const show = (id) => VIEWS.forEach((v) => ($("#" + v).hidden = v !== id));

let F = null, careerState = null, career = null, QUESTIONS = [], steps = [], pos = 0;
let profile = { marks: null, prefs: {}, free_text: "" };

async function api(path, body) {
  const res = await fetch(`${EP.API}${path}`, body ? { method: "POST", headers: EP.auth.headers({ "Content-Type": "application/json" }), body: JSON.stringify(body) } : { headers: EP.auth.headers() });
  if (!res.ok) throw new Error(`Server replied ${res.status}: ${await res.text()}`);
  return res.json();
}
function fail(e) { $("#err-msg").textContent = `${e.message || e} (API: ${EP.API})`; show("view-error"); }

// ---------- context ----------
function renderHead() {
  const m = EP.field(F);
  $("#prog-head").innerHTML = `
    <span class="field-art sm tone-${m.tone}">${m.icon}</span>
    <div><span class="eyebrow sm">Program Recommendation</span>
      <h1>Degree programs for ${career ? esc(career.career) : esc(m.name)}</h1>
      <p class="muted">${career ? `Your career match in ${esc(m.name)} (${pct(career.match)}). ` : ""}<a class="link-btn" href="fields.html#${encodeURIComponent(F)}">Change career</a></p></div>`;
}

// ---------- questions ----------
function buildSteps() {
  steps = [
    { id: "marks", text: "What percentage did you get (or expect) in intermediate?", hint: "Used to check each program's usual minimum marks.", kind: "marks" },
    ...QUESTIONS.map((q) => ({ ...q, kind: "choice", hint: HINTS[q.id] || "" })),
    { id: "free_text", text: "Anything specific you'd like to study? (optional)", hint: "In your own words - e.g. \"I want to work with AI in healthcare\". This is used to search programs too.", kind: "text" },
  ];
}
const HINTS = {
  years: "Some degrees (MBBS, LLB, B.Arch, Pharm-D, DPT) take 5 years.",
  entry_test: "MBBS/BDS need MDCAT, engineering usually ECAT, LLB the LAT.",
  style: "Some programs are lab or studio based; others are more theory and research.",
  priority: "This guides which programs we search for first.",
  after: "Helps us match programs to your plans.",
};

function renderQ() {
  const s = steps[pos], n = steps.length;
  $("#pq-step").textContent = `Question ${pos + 1} of ${n}`;
  $("#pq-bar").style.width = `${Math.round((pos / n) * 100)}%`;
  $("#pq-title").textContent = s.text;
  $("#pq-hint").textContent = s.hint;
  $("#pq-skip").hidden = s.kind !== "text";
  $("#pq-back").disabled = pos === 0;
  const body = $("#pq-body");
  if (s.kind === "marks") {
    body.innerHTML = `<form class="pq-inline" id="pq-form"><span class="pct-box big"><input id="pq-marks" type="number" min="33" max="100" step="0.1"
      inputmode="decimal" placeholder="e.g. 78" value="${profile.marks ?? ""}" required><b>%</b></span>
      <button class="btn btn-primary" type="submit">Next <svg><use href="#i-arrow"/></svg></button></form>
      <p class="err" id="pq-err" hidden></p>`;
    $("#pq-marks").focus();
    $("#pq-form").onsubmit = (e) => {
      e.preventDefault();
      const v = parseFloat($("#pq-marks").value);
      if (Number.isNaN(v) || v < 33 || v > 100) { $("#pq-err").textContent = "Enter a percentage between 33 and 100."; $("#pq-err").hidden = false; return; }
      profile.marks = Math.round(v * 10) / 10; EP.store.set("ep_marks", profile.marks); next();
    };
  } else if (s.kind === "choice") {
    body.innerHTML = `<div class="rows">${s.options.map((o, i) => `<button class="opt ${profile.prefs[s.id] === o ? "selected" : ""}" data-k="${i + 1}">
      <span class="opt-text"><span class="opt-label">${esc(o)}</span></span><span class="opt-check"><svg><use href="#i-check"/></svg></span></button>`).join("")}</div>`;
    body.querySelectorAll(".opt").forEach((b, i) => b.onclick = () => {
      profile.prefs[s.id] = s.options[i];
      body.querySelectorAll(".opt").forEach((x) => x.classList.toggle("selected", x === b));
      setTimeout(next, 220);
    });
  } else {
    body.innerHTML = `<form class="pq-inline" id="pq-form"><input class="pq-text" id="pq-text" maxlength="500" value="${esc(profile.free_text)}"
      placeholder="e.g. I like drawing and want to make video games">
      <button class="btn btn-primary" type="submit">Next <svg><use href="#i-arrow"/></svg></button></form>`;
    $("#pq-text").focus();
    $("#pq-form").onsubmit = (e) => { e.preventDefault(); profile.free_text = $("#pq-text").value.trim(); next(); };
  }
}
function next() { if (pos < steps.length - 1) { pos += 1; renderQ(); } else { saveProfile(); renderSummary(); } }
$("#pq-back").onclick = () => { if (pos > 0) { pos -= 1; renderQ(); } };
$("#pq-skip").onclick = () => { profile.free_text = ""; next(); };

function saveProfile() { EP.store.set("ep_progprefs", { field: F, prefs: profile.prefs, free_text: profile.free_text }); }

// ---------- summary ----------
function renderSummary() {
  const chips = [
    interGroup && ["Intermediate group", EP.chip("inter_group", interGroup)],
    profile.marks != null && ["Marks", `${profile.marks}%`],
    career && ["Career goal", career.career],
    ...QUESTIONS.filter((q) => profile.prefs[q.id]).map((q) => [SHORT[q.id], profile.prefs[q.id]]),
    profile.free_text && ["In your words", profile.free_text],
  ].filter(Boolean);
  $("#profile-chips").innerHTML = chips.map(([k, v]) => `<div class="pchip"><small>${esc(k)}</small><b>${esc(v)}</b></div>`).join("");
  show("view-summary");
}
const SHORT = { years: "Study length", entry_test: "Entry test", style: "Learning style", priority: "Most important", after: "After graduating" };
$("#btn-edit").onclick = () => { pos = 0; renderQ(); show("view-q"); };

// ---------- run RAG ----------
$("#btn-run").onclick = async () => {
  show("view-loading");
  const lis = [...document.querySelectorAll("#load-steps li")];
  const tick = (k) => lis.forEach((li, j) => (li.className = j < k ? "done" : j === k ? "active" : ""));
  tick(0); const t1 = setTimeout(() => tick(1), 700), t2 = setTimeout(() => tick(2), 1400);
  try {
    const [r] = await Promise.all([api("/programs/recommend", {
      field: F, answers: careerState.answers, inter_group: interGroup, profile: fieldResult?.answers || {},
      marks: profile.marks, prefs: profile.prefs, free_text: profile.free_text || null,
    }), new Promise((ok) => setTimeout(ok, 1800))]);
    clearTimeout(t1); clearTimeout(t2); tick(3);
    renderResults(r);
  } catch (e) { fail(e); }
};

const ELIG = {
  eligible: ["ok", "Fits your group"], conditional: ["warn", "Extra courses may be needed"],
  not_usual: ["no", "Not usual for your group"], unknown: ["neutral", "Check the requirement"],
};

// shortlist of THIS field (saved in its journey in the database); ep_shortlist keeps every field's picks for the dashboard
let fieldShortlist = [];
function saveShortlist(list) {
  fieldShortlist = list;
  fetch(`${EP.API}/me/journeys/${encodeURIComponent(F)}/shortlist`, { method: "PUT",
    headers: EP.auth.headers({ "Content-Type": "application/json" }), body: JSON.stringify({ programs: list }) }).catch(() => {});
}

function renderResults(res) {
  const shortlist = new Set(fieldShortlist);
  const row = (p) => {
    const [cls, txt] = p.eligibility === "below_marks" ? ["no", `Below usual minimum (${p.min_pct}%)`] : (ELIG[p.eligibility] || ELIG.unknown);
    const on = shortlist.has(p.name);
    const meta = [`${p.years} years`, `usual minimum ${p.min_pct}%`, p.test && `entry test: ${p.test}`].filter(Boolean).map(esc).join(" · ");
    const cross = p.field !== F ? `<span class="xfield">${esc(EP.field(p.field).name)}</span>` : "";
    const src = p.reason_source === "llm"
      ? `<span class="why-src ai"><svg><use href="#i-spark"/></svg>AI explanation</span>`
      : `<span class="why-src"><svg><use href="#i-search"/></svg>Matched by search</span>`;
    return `<div class="prog">
      <div class="prog-main"><strong>${p.rank ? `${p.rank}. ` : ""}${esc(p.name)} ${cross}</strong>
        <p class="prog-why">${esc(p.reason)} ${src}</p>
        ${(p.pref_notes || []).map((n) => `<p class="pref-note"><svg><use href="#i-warn"/></svg>${esc(n)}</p>`).join("")}
        <small>${meta}</small>
        <details><summary>What you'll study</summary>
          <p>${esc(p.doc.summary)}</p><p><b>Subjects:</b> ${esc(p.doc.studies)}</p><p><b>Careers:</b> ${esc(p.doc.careers)}</p>
          <p class="doc-src">Source: ${p.doc.verified ? `verified ${esc(p.doc.verified)}` : "draft description - not yet verified"}</p></details>
      </div>
      <span class="elig ${cls}">${txt}</span>
      <button class="sl ${on ? "on" : ""}" data-p="${esc(p.name)}" aria-pressed="${on}" aria-label="Shortlist ${esc(p.name)}"><svg><use href="#${on ? "i-check" : "i-plus"}"/></svg></button>
    </div>`;
  };
  const r = res.retrieval || {};
  $("#view-results").innerHTML = `
    <article class="card programs">
      <header class="sec-head"><span class="q-icon small"><svg><use href="#i-book"/></svg></span>
        <div><h2>Programs for you</h2><p class="muted">Matched to your career, profile and eligibility.</p></div>
        <span class="counter" id="sl-count"></span></header>
      ${res.notice ? `<div class="notice"><svg><use href="#i-info"/></svg><p>${esc(res.notice)}</p></div>` : ""}
      <div id="prog-list">${res.programs.map(row).join("")}</div>
      ${res.alternatives?.length ? `<div class="alt"><h3>Related programs open to you</h3>
        <p class="muted small">Not your closest match, but usually open to your group and marks.</p>${res.alternatives.map(row).join("")}</div>` : ""}
    </article>
    <article class="card rag-box">
      <h3><svg><use href="#i-spark"/></svg>How these were chosen (RAG)</h3>
      <ol>
        <li><b>Retrieve:</b> searched ${r.n_documents || "?"} program documents with your profile (${esc(r.method || "")}).</li>
        <li><b>Filter:</b> checked each program against your group${profile.marks != null ? ` and ${profile.marks}%` : ""}, study length and entry-test answers.</li>
        <li><b>Generate:</b> ${res.llm?.enabled ? `a local AI model (${esc(res.llm.model)}) explained the retrieved programs, using only their documents and your answers.` : `AI explanations are off right now (${esc(res.llm?.detail || "")}) - reasons come from rules.`}</li>
      </ol>
      <p class="fine"><svg><use href="#i-info"/></svg>${esc(res.note || "")} Program descriptions are drafts until verified against official sources.</p>
    </article>
    <div class="result-actions">
      <a class="btn btn-primary btn-lg" href="dashboard.html">Go to my dashboard <svg><use href="#i-arrow"/></svg></a>
      <button class="btn btn-outline btn-lg" id="btn-again"><svg><use href="#i-edit"/></svg> Edit my profile</button>
    </div>`;
  show("view-results");
  const paint = () => { $("#sl-count").textContent = `${res.programs.filter((p) => shortlist.has(p.name)).length} shortlisted`; };
  paint();
  document.querySelectorAll(".sl").forEach((b) => b.onclick = () => {
    const p = b.dataset.p; shortlist.has(p) ? shortlist.delete(p) : shortlist.add(p);
    const on = shortlist.has(p);
    saveShortlist([...shortlist]);
    const all = new Set(EP.store.get(SL) || []);
    on ? all.add(p) : all.delete(p);
    EP.store.set(SL, [...all]);
    b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on));
    b.querySelector("use").setAttribute("href", on ? "#i-check" : "#i-plus"); paint();
  });
  $("#btn-again").onclick = () => renderSummary();
  if (career) EP.store.set("ep_career", { ...career, programs: res.programs.map((p) => p.name) });
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// ---------- start ----------
(async function init() {
  const saved = EP.store.get("ep_career");
  F = decodeURIComponent(location.hash.slice(1)) || saved?.field || fieldResult?.result?.top_fields?.[0]?.field;
  if (!F || !EP.FIELDS[F]) { show("view-none"); return; }
  careerState = EP.store.get(`ep_career_${F}`);
  career = saved?.field === F ? saved : null;
  // this field's saved journey (database): its career, program answers, recommendation and shortlist
  let journey = null;
  try { journey = await api(`/me/journeys/${encodeURIComponent(F)}`); } catch { /* nothing saved for this field yet */ }
  if (!career && journey?.career_done && journey.career) {  // the career found for THIS field, even if another field came later
    career = { field: F, career: journey.career.title, career_id: journey.career.id, match: journey.career.match };
  }
  if (!careerState?.answers && journey?.career_answers) careerState = { answers: journey.career_answers, asked: [] };
  fieldShortlist = journey?.shortlist || [];
  renderHead();
  if (!career || !careerState?.answers || !Object.keys(careerState.answers).length) {
    $("#none-link").href = `fields.html#${encodeURIComponent(F)}`; show("view-none"); return;
  }
  try { QUESTIONS = await api("/programs/questions"); } catch (e) { fail(e); return; }
  buildSteps();
  const pp = EP.store.get("ep_progprefs");
  profile.marks = typeof EP.store.get("ep_marks") === "number" ? EP.store.get("ep_marks") : null;
  if (pp?.field === F) { profile.prefs = pp.prefs || {}; profile.free_text = pp.free_text || ""; }
  // its own program answers, and the recommendation already made for the same career answers - shown again
  const inp = journey?.program_inputs;
  if (inp) {
    profile.prefs = inp.prefs || {}; profile.free_text = inp.free_text || "";
    if (typeof inp.marks === "number") profile.marks = inp.marks;
  }
  const a = careerState.answers, b = journey?.career_answers || {};
  const sameCareer = Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => a[k] === b[k]);
  if (journey?.program_result && sameCareer) { renderResults(journey.program_result); return; }
  const complete = profile.marks != null && QUESTIONS.every((q) => profile.prefs[q.id]);
  if (complete) renderSummary(); else { pos = 0; renderQ(); show("view-q"); }
})();
window.addEventListener("hashchange", () => location.reload());
