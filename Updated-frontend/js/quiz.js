// Edu Path AI - questionnaire flow: intro -> questions -> review -> loading -> results.html
// Questions come from the backend (GET /questions); answers are sent to POST /predict-field.

const $ = (s) => document.querySelector(s);
const SAVE_KEY = "ep_quiz";
let QUESTIONS = [];          // backend questions, sorted by EP.ORDER
let state = { answers: {}, pos: 0 };

// ---------- screens ----------
function show(id) {
  document.querySelectorAll(".screen").forEach((s) => (s.hidden = s.id !== id));
  window.scrollTo({ top: 0, behavior: "smooth" });
}
function save() { EP.store.set(SAVE_KEY, state); }

// ---------- question logic ----------
const isSkipped = (q) => Object.entries(q.skip_if || {}).some(([k, v]) => state.answers[k] === v);
const visible = () => QUESTIONS.filter((q) => !isSkipped(q));
// the favourite subject can't also be the least favourite one (tested: model accuracy unchanged)
const optionsFor = (q) => (q.id === "least_subject" ? q.options.filter((o) => o !== state.answers.fav_subject) : q.options);

function current() {
  const vis = visible();
  state.pos = Math.max(0, Math.min(state.pos, vis.length - 1));
  return { q: vis[state.pos], vis };
}

function renderStepper(q) {
  const order = EP.SECTIONS.map((s) => s.id);
  const curIdx = order.indexOf(q.group);
  $("#stepper").innerHTML = EP.SECTIONS.map((s, i) => {
    const cls = i < curIdx ? "done" : i === curIdx ? "active" : "";
    const mark = i < curIdx ? '<svg><use href="#i-check"/></svg>' : i + 1;
    return `<li class="${cls}"><span class="dot">${mark}</span><span class="lbl">${s.label}</span></li>`;
  }).join("");
}

function renderQuestion() {
  const { q, vis } = current();
  const meta = EP.Q[q.id] || {};
  renderStepper(q);
  const n = vis.length, i = state.pos + 1;
  $("#progress-fill").style.width = `${Math.round((state.pos / n) * 100)}%`;
  const secsLeft = (n - state.pos) * 10;
  const timeTxt = secsLeft <= 60 ? "less than a minute left" : `about ${Math.ceil(secsLeft / 60)} minutes left`;
  $("#progress-text").textContent = `Question ${i} of ${n} · ${timeTxt}`;

  $("#q-icon").textContent = meta.icon || "❓";
  $("#q-title").textContent = meta.title || q.text;
  $("#q-hint").textContent = meta.hint || "";

  const opts = optionsFor(q);
  const many = opts.length > 6;
  const box = $("#q-options");
  box.className = many ? "tiles" : "rows";
  box.setAttribute("aria-label", meta.title || q.text);
  box.innerHTML = "";
  opts.forEach((opt, k) => {
    const o = EP.opt(q.id, opt);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "opt" + (state.answers[q.id] === opt ? " selected" : "") + (o.sub ? " opt-soft" : "");
    btn.setAttribute("role", "radio");
    btn.setAttribute("aria-checked", String(state.answers[q.id] === opt));
    btn.dataset.key = k + 1;
    btn.innerHTML = `<span class="opt-icon">${o.icon || "•"}</span>
      <span class="opt-text"><span class="opt-label">${o.label || opt}</span>${o.sub ? `<small>${o.sub}</small>` : ""}</span>
      <span class="opt-check"><svg><use href="#i-check"/></svg></span>`;
    btn.addEventListener("click", () => choose(q, opt, btn));
    box.appendChild(btn);
  });

  // milestone message
  const ms = $("#milestone");
  const half = Math.floor(n / 2);
  ms.hidden = !(state.pos === half || state.pos === n - 1);
  ms.textContent = state.pos === n - 1 ? "Last question" : "Halfway there";

  $("#btn-back").disabled = false;
  renderChips();
}

function choose(q, opt, btn) {
  state.answers[q.id] = opt;
  // answers to now-skipped questions are dropped so they are never sent
  QUESTIONS.forEach((x) => { if (isSkipped(x)) delete state.answers[x.id]; });
  // changing the favourite to the subject already picked as least favourite clears the least favourite
  if (q.id === "fav_subject" && state.answers.least_subject === opt) delete state.answers.least_subject;
  save();
  document.querySelectorAll("#q-options .opt").forEach((b) => {
    b.classList.toggle("selected", b === btn);
    b.setAttribute("aria-checked", String(b === btn));
  });
  renderChips();
  setTimeout(next, 280);
}

function next() {
  const { vis } = current();
  if (state.pos >= vis.length - 1) { renderReview(); show("screen-review"); return; }
  state.pos += 1; save(); renderQuestion();
}
function back() {
  if (state.pos === 0) { show("screen-intro"); return; }
  state.pos -= 1; save(); renderQuestion();
}
function goTo(qid) {
  const idx = visible().findIndex((q) => q.id === qid);
  if (idx >= 0) { state.pos = idx; save(); renderQuestion(); show("screen-quiz"); }
}

// ---------- profile chips ----------
function renderChips() {
  const box = $("#profile-chips");
  const answered = QUESTIONS.filter((q) => state.answers[q.id] && !isSkipped(q));
  if (!answered.length) { box.innerHTML = '<p class="muted small">Your answers will appear here.</p>'; return; }
  box.innerHTML = "";
  answered.forEach((q) => {
    const a = state.answers[q.id];
    const chip = document.createElement("span");
    chip.className = "chip";
    chip.innerHTML = `<span>${EP.opt(q.id, a).icon || ""}</span><span>${EP.chip(q.id, a)}</span>
      <button type="button" aria-label="Change ${EP.Q[q.id]?.short || q.id}"><svg><use href="#i-x"/></svg></button>`;
    chip.querySelector("button").addEventListener("click", () => {
      delete state.answers[q.id]; save(); goTo(q.id);
    });
    box.appendChild(chip);
  });
}

// ---------- review ----------
function renderReview() {
  const groups = EP.SECTIONS.map((s) => {
    const qs = visible().filter((q) => q.group === s.id);
    const chips = qs.map((q) => {
      const a = state.answers[q.id];
      return a
        ? `<button class="chip chip-btn" data-q="${q.id}" title="Edit: ${EP.Q[q.id]?.short || q.id}">${EP.chip(q.id, a)}</button>`
        : `<button class="chip chip-btn chip-empty" data-q="${q.id}">Not answered: ${EP.Q[q.id]?.short || q.id}</button>`;
    }).join("");
    return `<div class="review-group">
      <header><span class="q-icon small">${s.icon}</span><h2>${s.label}</h2>
        <button class="edit" data-q="${qs[0]?.id}" aria-label="Edit ${s.label}"><svg><use href="#i-edit"/></svg></button></header>
      <div class="chips">${chips}</div></div>`;
  }).join("");
  $("#review-groups").innerHTML = groups;
  document.querySelectorAll("#review-groups [data-q]").forEach((b) => b.addEventListener("click", () => goTo(b.dataset.q)));
}

// ---------- a new field result starts a new journey ----------
// The previous attempt's career answers, chosen career and program answers belong to the OLD field result, so
// they are cleared here (they stay in the database and in My History). The next steps then start fresh instead
// of showing the old career. Saved programs (shortlist) are kept.
function newJourney() {
  const keys = [];
  for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
  keys.filter((k) => /^ep_career(_.+)?$/.test(k) || k === "ep_progprefs").forEach((k) => EP.store.del(k));
}

// ---------- submit ----------
async function submit() {
  show("screen-loading");
  const steps = [...document.querySelectorAll("#load-steps li")];
  steps.forEach((li) => (li.className = ""));
  const tick = (k) => steps.forEach((li, j) => (li.className = j < k ? "done" : j === k ? "active" : ""));
  tick(0);
  const minDelay = new Promise((r) => setTimeout(r, 1600));
  setTimeout(() => tick(1), 550);
  setTimeout(() => tick(2), 1100);
  try {
    const answers = {};
    visible().forEach((q) => { if (state.answers[q.id]) answers[q.id] = state.answers[q.id]; });
    const res = await fetch(`${EP.API}/predict-field`, {
      method: "POST", headers: EP.auth.headers({ "Content-Type": "application/json" }), body: JSON.stringify({ answers }),
    });
    if (!res.ok) throw new Error(`Server replied ${res.status}: ${await res.text()}`);
    const data = await res.json();
    await minDelay;
    tick(3);
    // only CHANGED answers start a new journey; re-submitting the same answers keeps careers and programs
    const before = EP.store.get("ep_result")?.answers;
    if (!before || JSON.stringify(before) !== JSON.stringify(answers)) newJourney();
    EP.store.set("ep_result", { answers, result: data, at: new Date().toISOString() });
    setTimeout(() => (window.location.href = "profile.html"), 300);   // stage 1 -> your profile, then fields
  } catch (e) {
    showError(e);
  }
}

function showError(e) {
  $("#error-msg").textContent = "Please check your connection and try again.";
  show("screen-error");
}

// ---------- keyboard: 1-9 to answer, Backspace to go back ----------
document.addEventListener("keydown", (e) => {
  if ($("#screen-quiz").hidden || e.target.closest("input, textarea")) return;
  const k = parseInt(e.key, 10);
  if (k >= 1 && k <= 9) document.querySelector(`#q-options .opt[data-key="${k}"]`)?.click();
  if (e.key === "Backspace") { e.preventDefault(); back(); }
});

// ---------- init ----------
async function init() {
  try {
    const res = await fetch(`${EP.API}/questions`);
    if (!res.ok) throw new Error(`Server replied ${res.status}`);
    const qs = await res.json();
    const rank = (id) => { const i = EP.ORDER.indexOf(id); return i < 0 ? 99 : i; };
    QUESTIONS = qs.sort((a, b) => rank(a.id) - rank(b.id));
  } catch (e) {
    showError(e);
    return;
  }
  $("#intro-count").textContent = `${QUESTIONS.length} quick questions`;
  const saved = EP.store.get(SAVE_KEY);
  if (saved && saved.answers && Object.keys(saved.answers).length) {
    state = saved;
    $("#btn-resume").hidden = false;
  }
  // from My Profile: ?review=1 shows the saved answers, ?edit=<question id> opens that question.
  // Starts from the answers in progress, else the last submitted ones - nothing is lost.
  const params = new URLSearchParams(location.search);
  if (params.has("review") || params.has("edit")) {
    if (!Object.keys(state.answers).length) {
      const last = EP.store.get("ep_result")?.answers;
      if (last) { state = { answers: { ...last }, pos: 0 }; save(); }
    }
    if (Object.keys(state.answers).length) {
      if (params.has("edit") && visible().some((q) => q.id === params.get("edit"))) { goTo(params.get("edit")); return; }
      renderReview(); show("screen-review"); return;
    }
  }
  show("screen-intro");
}

$("#btn-start").addEventListener("click", () => { state = { answers: {}, pos: 0 }; save(); renderQuestion(); show("screen-quiz"); });
$("#btn-resume").addEventListener("click", () => { renderQuestion(); show("screen-quiz"); });
$("#btn-back").addEventListener("click", back);
$("#btn-skip").addEventListener("click", () => { const { q } = current(); delete state.answers[q.id]; save(); next(); });
$("#btn-submit").addEventListener("click", submit);
$("#btn-retry").addEventListener("click", init);
init();
