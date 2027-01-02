// Edu Path AI - career stage of one field (field.html#<field>).
//   adaptive career questions (POST /career/step) -> careers -> programs.  The list of fields is fields.html.
// The backend decides everything; this page only renders and remembers answers.

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const pct = (x) => `${Math.round(x * 100)}%`;
const fieldResult = EP.store.get("ep_result");                       // from the field questionnaire
const interGroup = fieldResult?.answers?.inter_group || null;
const fitOf = (f) => fieldResult?.result?.all_fields?.[f];

function show(id) { ["view-field", "view-error"].forEach((v) => ($("#" + v).hidden = v !== id)); }
function fail() { $("#err-msg").textContent = "Please check your connection and try again."; show("view-error"); }

async function api(path, body) {
  // the login token goes with every call, so career answers and results are saved to the account
  const res = await fetch(`${EP.API}${path}`, body ? {
    method: "POST", headers: EP.auth.headers({ "Content-Type": "application/json" }), body: JSON.stringify(body),
  } : { headers: EP.auth.headers() });
  if (!res.ok) throw new Error(`Server replied ${res.status}: ${await res.text()}`);
  return res.json();
}

// ====================== MODE 2: career conversation ======================
let F = null;            // field key (backend name)
let state = null;        // { answers: {qid: label}, asked: [{id, text, answer}] }
const key = () => `ep_career_${F}`;
const save = () => EP.store.set(key(), state);

const ICON = {
  "Medical & Health": "f-med", "Engineering & Tech": "f-eng", "CS & IT": "f-cs", "Business": "f-bus",
  "Natural Sciences": "f-sci", "Social Sci/Law/Psych": "f-soc", "Education/Humanities/Arts": "f-art",
};
function renderSide() {
  const m = EP.field(F), fit = fitOf(F);
  $("#cr-head").innerHTML = `
    <div>
      <h1 class="cr-title"><span class="fr-ic"><svg class="ic"><use href="#${ICON[F] || "i-cap"}"/></svg></span>${esc(m.name)}</h1>
      <p>Answer a few questions to find the careers that fit you.</p>
    </div>
    ${fit != null ? `<span class="fr-saved">${pct(fit)} field fit</span>` : ""}`;
}

function renderLive(careers) {
  const top = careers.slice(0, 5);
  $("#live-list").innerHTML = top.map((c, i) => `
    <div class="live-row ${i === 0 && careers[0].points > 0 ? "lead" : ""}">
      <div class="lbl"><span>${esc(c.title)}</span><b>${c.points > 0 ? pct(c.match) : "—"}</b></div>
      <span class="fr-bar"><i style="width:${Math.round(c.match * 100)}%"></i></span>
    </div>`).join("");
}

function renderThread() {
  $("#thread").innerHTML = state.asked.map((a) => `
    <div class="msg ai"><p>${esc(a.text)}</p></div>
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
  $("#convo-progress").textContent = r.done ? `Done · ${r.answered} questions` : `Question ${n} of up to ${r.max_questions}`;
  $("#convo-bar").style.width = `${Math.round((r.answered / r.max_questions) * 100)}%`;

  if (r.done) {
    $("#convo-bar").style.width = "100%";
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
  $("#answer-opts").innerHTML = q.options.map((o, i) =>
    `<button class="opt-pill" data-k="${i + 1}">${esc(o)}</button>`).join("");
  document.querySelectorAll(".opt-pill").forEach((b) => b.addEventListener("click", () => {
    state.answers[q.id] = b.textContent;
    state.asked[state.asked.length - 1].answer = b.textContent;
    save(); step();
  }));
  $("#thread").lastElementChild?.scrollIntoView({ block: "nearest", behavior: "smooth" });
}

function renderResult(res) {
  $("#answer-opts").innerHTML = "";
  $("#cr-grid").hidden = true;
  const [c1, ...others] = res.careers;
  const m = EP.field(F);
  $("#result").innerHTML = `
    <div class="cr-result">
      <article class="fr-best">
        <div class="fr-best-top"><span class="fr-ic lg"><svg class="ic"><use href="#i-brief"/></svg></span><span class="fr-badge">Best match</span></div>
        <h2>${esc(c1.title)}</h2>
        <p class="fr-desc">${esc(c1.desc)}</p>
        <div class="fr-fit"><b>${pct(c1.match)}</b><span>match</span></div>
        <span class="fr-bar"><i style="width:${Math.round(c1.match * 100)}%"></i></span>
        <div class="cr-next">
          <span class="btn btn-line btn-lg is-soon" aria-disabled="true">Degree programs <em>Coming soon</em></span>
          <span class="btn btn-line btn-lg is-soon" aria-disabled="true">Skill check <em>Coming soon</em></span>
        </div>
      </article>
      <section class="pg-card cr-others">
        <h2>Other careers in ${esc(m.name)}</h2>
        <ol>${[...others].sort((a, b) => b.match - a.match).map((c) => `<li><span class="cr-name"><b>${esc(c.title)}</b><small>${esc(c.desc)}</small></span>
          <span class="fr-bar"><i style="width:${Math.round(c.match * 100)}%"></i></span><b class="cr-pct">${pct(c.match)}</b></li>`).join("")}</ol>
      </section>
    </div>
    <div class="fr-actions">
      <a class="btn btn-line" href="dashboard.html">My dashboard</a>
      <button class="btn btn-line" id="btn-undo2"><svg><use href="#i-back"/></svg>Change last answer</button>
      <button class="btn btn-line" id="btn-restart"><svg><use href="#i-retry"/></svg>Start again</button>
    </div>`;
  $("#result").hidden = false;
  $("#btn-restart").addEventListener("click", restart);
  $("#btn-undo2").addEventListener("click", () => $("#btn-undo").click());

  // remembered for the dashboard, skill gap and program pages
  const prev = EP.store.get("ep_career");
  EP.store.set("ep_career", { field: F, career: c1.title, career_id: c1.id, match: c1.match,
    programs: prev?.field === F && prev?.career === c1.title ? prev.programs || [] : [], at: new Date().toISOString() });

  // first finished career result: the short research survey must be answered (js/survey.js)
  EP.survey?.require(F);
}

function restart() {
  state = { answers: {}, asked: [] }; save();
  $("#result").hidden = true; $("#result").innerHTML = ""; $("#cr-grid").hidden = false;
  step();
}

$("#btn-undo").addEventListener("click", () => {
  // drop the open question (if any) and the last answer, then ask again
  if (state.asked.length && !state.asked[state.asked.length - 1].answer) state.asked.pop();
  const last = state.asked.pop();
  if (last) delete state.answers[last.id];
  save();
  $("#result").hidden = true; $("#cr-grid").hidden = false;
  step();
});

document.addEventListener("keydown", (e) => {
  if ($("#view-field").hidden || e.target.closest("input")) return;
  const k = parseInt(e.key, 10);
  if (k >= 1 && k <= 9) document.querySelector(`.opt-pill[data-k="${k}"]`)?.click();
});

function renderField(f) {
  F = f;
  if (!EP.FIELDS[F]) { location.replace("fields.html"); return; }
  show("view-field");
  document.title = `${EP.field(F).name} · Edu Path AI`;
  state = EP.store.get(key()) || { answers: {}, asked: [] };
  $("#result").hidden = true; $("#cr-grid").hidden = false;
  renderSide();
  step();
}

// ====================== router ======================
// field.html#<field>:
//   no field / unknown field        -> fields.html (the list of fields)
//   logged out                      -> log in first, then back to this field
//   no field questionnaire yet      -> questionnaire.html (careers build on the field result)
//   field already finished          -> its saved result is shown (renderField restores it; "Start again" is there)
//   otherwise                       -> the career questions for this field
function route() {
  const f = decodeURIComponent(location.hash.slice(1));
  if (!f || !EP.FIELDS[f]) { location.replace("fields.html"); return; }
  if (!EP.auth.user()) { location.replace(`index.html?auth=login&next=${encodeURIComponent("field.html" + location.hash)}`); return; }
  if (!fieldResult?.result) { location.replace("questionnaire.html"); return; }
  renderField(f);
  window.scrollTo({ top: 0 });
}
window.addEventListener("hashchange", route);
route();
