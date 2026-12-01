// Edu Path AI - Explore Fields + career stage.
//   fields.html            -> grid of the 7 fields
//   fields.html#<field>    -> adaptive career questions (POST /career/step) -> careers -> programs
// The backend decides everything; this page only renders and remembers answers.

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const pct = (x) => `${Math.round(x * 100)}%`;
const fieldResult = EP.store.get("ep_result");                       // from the field questionnaire
const interGroup = fieldResult?.answers?.inter_group || null;
const fitOf = (f) => fieldResult?.result?.all_fields?.[f];

function show(id) { ["view-grid", "view-field", "view-error"].forEach((v) => ($("#" + v).hidden = v !== id)); }
function fail(e) { $("#err-msg").textContent = `${e.message || e} (API: ${EP.API})`; show("view-error"); }

async function api(path, body) {
  // the login token goes with every call, so career answers and results are saved to the account
  const res = await fetch(`${EP.API}${path}`, body ? {
    method: "POST", headers: EP.auth.headers({ "Content-Type": "application/json" }), body: JSON.stringify(body),
  } : { headers: EP.auth.headers() });
  if (!res.ok) throw new Error(`Server replied ${res.status}: ${await res.text()}`);
  return res.json();
}

// ====================== MODE 1: grid ======================
async function renderGrid() {
  show("view-grid");
  document.title = "Explore Fields · Edu Path AI";
  let data;
  try { data = await api("/fields"); } catch (e) { return fail(e); }
  const top = fieldResult?.result?.top_fields?.[0]?.field;
  const cards = data.map((f) => {
    const m = EP.field(f.field), fit = fitOf(f.field);
    const hay = [m.name, ...f.careers, ...f.programs].join(" ").toLowerCase();
    return `<a class="card fcard ${f.field === top ? "is-top" : ""}" href="#${encodeURIComponent(f.field)}" data-hay="${esc(hay)}">
      ${f.field === top ? '<span class="top-badge">Your top match</span>' : ""}
      <div class="fcard-head"><span class="field-art sm tone-${m.tone}">${m.icon}</span>
        ${fit != null ? `<span class="fit">${pct(fit)} fit</span>` : ""}</div>
      <h2>${esc(m.name)}</h2>
      <p>${esc(m.desc)}</p>
      <div class="mini-label">Careers</div>
      <div class="chips-row">${f.careers.slice(0, 4).map((c) => `<span class="chip sm">${esc(c)}</span>`).join("")}${f.careers.length > 4 ? `<span class="chip sm ghost">+${f.careers.length - 4}</span>` : ""}</div>
      <span class="fcard-cta">Find my career <svg><use href="#i-arrow"/></svg></span>
    </a>`;
  });
  $("#field-grid").innerHTML = cards.join("");
  $("#search").oninput = (e) => {
    const t = e.target.value.trim().toLowerCase();
    document.querySelectorAll(".fcard").forEach((c) => (c.hidden = t && !c.dataset.hay.includes(t)));
  };
}

// ====================== MODE 2: career conversation ======================
let F = null;            // field key (backend name)
let state = null;        // { answers: {qid: label}, asked: [{id, text, answer}] }
const key = () => `ep_career_${F}`;
const save = () => EP.store.set(key(), state);

function renderSide() {
  const m = EP.field(F), fit = fitOf(F), extra = EP.extra(F);
  $("#field-side").innerHTML = `
    <span class="field-art tone-${m.tone}">${m.icon}</span>
    <h1>${esc(m.name)}</h1>
    ${fit != null ? `<div class="side-fit"><div class="ring sm go" style="--p:${Math.round(fit * 100)}"><span><b>${pct(fit)}</b><small>fit</small></span></div>
      <p class="muted small">From your field questionnaire</p></div>` : `<p class="muted small"><a href="questionnaire.html">Take the 2-minute quiz</a> to see your fit for this field.</p>`}
    <p class="muted">${esc(m.desc)}</p>
    <div class="mini-label">Typical programs</div>
    <ul class="side-list">${extra.programs.slice(0, 5).map((p) => `<li>${esc(p)}</li>`).join("")}</ul>
    ${interGroup ? `<p class="group-note">Your group: <b>${esc(EP.chip("inter_group", interGroup))}</b></p>` : ""}`;
}

function renderLive(careers) {
  const top = careers.slice(0, 5);
  $("#live-list").innerHTML = top.map((c, i) => `
    <div class="live-row ${i === 0 && careers[0].points > 0 ? "lead" : ""}">
      <div class="lbl"><span>${esc(c.title)}</span><b>${c.points > 0 ? pct(c.match) : "—"}</b></div>
      <span class="bar"><span class="bar-fill" style="width:${Math.round(c.match * 100)}%"></span></span>
    </div>`).join("");
}

function renderThread() {
  $("#thread").innerHTML = state.asked.map((a) => `
    <div class="msg ai"><span class="av"><svg><use href="#i-spark"/></svg></span><p>${esc(a.text)}</p></div>
    ${a.answer ? `<div class="msg me"><p>${esc(a.answer)}</p></div>` : ""}`).join("");
  $("#btn-undo").hidden = !state.asked.some((a) => a.answer);
}

async function step() {
  $("#answer-opts").innerHTML = "";
  $("#thinking").hidden = false;
  let r;
  try {
    r = await api("/career/step", { field: F, answers: state.answers, inter_group: interGroup,
      profile: fieldResult?.answers || {} });
  } catch (e) { return fail(e); }
  $("#thinking").hidden = true;
  renderLive(r.careers);
  const n = r.answered + (r.done ? 0 : 1);
  $("#convo-progress").textContent = r.done ? `Done — ${r.answered} questions` : `Question ${n} of up to ${r.max_questions}`;
  $("#convo-bar").style.width = `${Math.round((r.answered / r.max_questions) * 100)}%`;

  if (r.done) {
    $("#convo-bar").style.width = "100%";
    $("#src-note").textContent = "";
    renderThread();
    renderResult(r.result);
    return;
  }
  const q = r.question;
  // keep the asked-question history in sync (the last entry is the open question)
  if (!state.asked.length || state.asked[state.asked.length - 1].answer) state.asked.push({ id: q.id, text: q.text });
  else state.asked[state.asked.length - 1] = { id: q.id, text: q.text };
  save();
  renderThread();
  $("#src-note").innerHTML = q.source === "llm"
    ? `<svg><use href="#i-spark"/></svg>Question chosen and phrased by AI from our question bank`
    : `<svg><use href="#i-info"/></svg>From our curated question bank`;
  $("#answer-opts").innerHTML = q.options.map((o, i) =>
    `<button class="opt-pill" data-k="${i + 1}">${esc(o)}</button>`).join("");
  document.querySelectorAll(".opt-pill").forEach((b) => b.addEventListener("click", () => {
    state.answers[q.id] = b.textContent;
    state.asked[state.asked.length - 1].answer = b.textContent;
    save(); step();
  }));
  $("#thread").lastElementChild?.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

// "Because you answered" lines: the question (short) + the student's answer, so every reason makes sense
const reasonLines = (c) => c.reasons.filter((x) => x.points > 0).slice(0, 3)
  .map((x) => `<li><svg class="up"><use href="#i-check"/></svg><span><b>${esc(x.answer)}</b>
    <small>${esc(x.question)}</small></span></li>`).join("") || '<li class="muted">A mix of your answers.</li>';

function renderResult(res) {
  $("#answer-opts").innerHTML = "";
  const [c1, ...others] = res.careers;
  const pct = (x) => `${Math.round(x * 100)}%`;
  $("#result").innerHTML = `
    <article class="card career-top">
      <span class="rank-badge">1</span>
      <div class="ct-body">
        <span class="mini-label">Your best-fit career in ${esc(EP.field(F).name)}</span>
        <h2>${esc(c1.title)}</h2>
        <p class="muted">${esc(c1.desc)}</p>
      </div>
      <div class="ring lg go" style="--p:${Math.round(c1.match * 100)}"><span><b>${pct(c1.match)}</b><small>match</small></span></div>
      <div class="ct-why"><h3>Why this career - because you answered</h3><ul class="why-list">${reasonLines(c1)}</ul></div>
    </article>
    <div class="career-others">${others.map((c, i) => `
      <article class="card career-small"><span class="rank-badge">${i + 2}</span>
        <h3>${esc(c.title)}</h3><p class="muted small">${esc(c.desc)}</p>
        <div class="lbl-row"><span>Match</span><b>${pct(c.match)}</b></div>
        <span class="bar"><span class="bar-fill" style="width:${Math.round(c.match * 100)}%"></span></span>
      </article>`).join("")}</div>

    <article class="card next-q">
      <span class="q-icon small"><svg><use href="#i-spark"/></svg></span>
      <div><h3>Want to see the skills required to be a ${esc(c1.title)}?</h3>
        <p class="muted">Check which skills you already have and get a plan for the rest.</p></div>
      <a class="btn btn-outline" href="skill-gap.html?career=${encodeURIComponent(c1.id)}">Yes, show me the skills <svg><use href="#i-arrow"/></svg></a>
    </article>
    <article class="card next-q primary">
      <span class="q-icon small"><svg><use href="#i-book"/></svg></span>
      <div><h3>Want to find degree programs that lead to ${esc(c1.title)}?</h3>
        <p class="muted">A few quick questions about how you like to study, then we match programs to you.</p></div>
      <a class="btn btn-primary" href="programs.html#${encodeURIComponent(F)}">Explore Degree Programs <svg><use href="#i-arrow"/></svg></a>
    </article>

    <div class="result-actions">
      <a class="link-btn" href="dashboard.html">Go to my dashboard</a>
      <button class="link-btn" id="btn-restart"><svg style="width:15px;height:15px;vertical-align:-2px"><use href="#i-retry"/></svg> Start the career questions again</button>
    </div>`;
  $("#result").hidden = false;
  $("#btn-restart").addEventListener("click", restart);

  // remembered for the dashboard, skill gap and program pages
  const prev = EP.store.get("ep_career");
  EP.store.set("ep_career", { field: F, career: c1.title, career_id: c1.id, match: c1.match,
    programs: prev?.field === F && prev?.career === c1.title ? prev.programs || [] : [], at: new Date().toISOString() });

  const sec = new URLSearchParams(location.search).get("section");
  document.querySelector(sec === "career" ? "#convo" : "#result")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function restart() {
  state = { answers: {}, asked: [] }; save();
  $("#result").hidden = true; $("#result").innerHTML = "";
  step();
}

$("#btn-undo").addEventListener("click", () => {
  // drop the open question (if any) and the last answer, then ask again
  if (state.asked.length && !state.asked[state.asked.length - 1].answer) state.asked.pop();
  const last = state.asked.pop();
  if (last) delete state.answers[last.id];
  save();
  $("#result").hidden = true;
  step();
});

document.addEventListener("keydown", (e) => {
  if ($("#view-field").hidden || e.target.closest("input")) return;
  const k = parseInt(e.key, 10);
  if (k >= 1 && k <= 9) document.querySelector(`.opt-pill[data-k="${k}"]`)?.click();
});

function renderField(f) {
  F = f;
  if (!EP.FIELDS[F]) { location.hash = ""; return; }
  show("view-field");
  document.title = `${EP.field(F).name} · Edu Path AI`;
  state = EP.store.get(key()) || { answers: {}, asked: [] };
  $("#result").hidden = true;
  renderSide();
  step();
}

// ====================== router ======================
function route() {
  const f = decodeURIComponent(location.hash.slice(1));
  // no field = the public Explore Fields page (site header, no left menu); a field = Career Recommendation (app page)
  document.documentElement.classList.toggle("explore-mode", !f);
  if (f) renderField(f); else renderGrid();
  window.scrollTo({ top: 0 });
}
window.addEventListener("hashchange", route);
route();
