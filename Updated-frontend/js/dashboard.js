// Edu Path AI - student dashboard.
// Every number comes from the student's own saved data (localStorage, synced to the account) - nothing is invented:
//   ep_quiz / ep_result  questionnaire progress + the model's scores for all 7 fields
//   ep_career_<field>    career questions started per field      ep_career  best-fit career (+ its programs)
//   ep_shortlist         programs the student saved              /me/history  saved results (newest first)
// Journey order is the app's real order: profile -> field -> career -> program.

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const pct = (x) => `${Math.round(x * 100)}%`;
const enc = encodeURIComponent;

const user = EP.auth.user();
if (!user) location.replace("index.html?auth=login&next=dashboard.html");

const result = EP.store.get("ep_result");
const quiz = EP.store.get("ep_quiz");
const career = EP.store.get("ep_career");
const shortlist = EP.store.get("ep_shortlist") || [];
const topField = result?.result?.top_fields?.[0]?.field;
const careerField = career?.field || topField;

// short labels under the bars (backend keys)
const SHORT = {
  "Medical & Health": "Medical & Health", "Engineering & Tech": "Engineering", "CS & IT": "CS & IT", "Business": "Business",
  "Natural Sciences": "Natural Sciences", "Social Sci/Law/Psych": "Social Sci & Law", "Education/Humanities/Arts": "Education & Arts",
};

// account name, menus and log out: js/app-shell.js

// ---------- summary cards ----------
const totalQ = Object.keys(EP.Q).length;
const answered = Object.keys(quiz?.answers || {}).length;
const profilePct = result?.result ? 100 : Math.min(100, Math.round((answered / totalQ) * 100));
$("#st-profile").textContent = `${profilePct}%`;
$("#st-profile-sub").textContent = profilePct === 100 ? "Complete" : answered ? "In progress" : "Not started";
requestAnimationFrame(() => { $("#st-profile-bar").style.width = `${profilePct}%`; });

let explored = 0;
for (let i = 0; i < localStorage.length; i++) {
  const k = localStorage.key(i);
  if (/^ep_career_/.test(k) && Object.keys(EP.store.get(k)?.answers || {}).length) explored++;
}
$("#st-fields").textContent = explored;
$("#st-programs").textContent = shortlist.length;
if (careerField) $("#st-programs-link").href = `programs.html#${enc(careerField)}`;
if (career?.career) {
  $("#st-career").textContent = career.career;
  $("#st-career-sub").textContent = `${pct(career.match)} match · ${EP.field(career.field).name}`;
  $("#st-career-link").href = `field.html#${enc(career.field)}`;
} else if (topField) {
  $("#st-career-sub").textContent = `Answer the career questions in ${EP.field(topField).name}`;
  $("#st-career-link").href = `field.html#${enc(topField)}`;
}

// ---------- field match: the model's real probabilities, highest first ----------
function renderChart() {
  const box = $("#chart");
  const all = result?.result?.all_fields;
  if (!all) {
    $("#chart-chip").textContent = "Waiting for your answers";
    box.innerHTML = `<div class="dbx-chart-empty"><p><b>Your field match appears here</b>Answer 12 quick questions and the AI scores all 7 academic fields for you.</p>
      <a class="btn btn-mark" href="questionnaire.html">${answered ? "Continue the questions" : "Start the questions"} <svg class="btn-ic"><use href="#i-arrow"/></svg></a></div>`;
    return;
  }
  const rows = Object.keys(EP.FIELDS).filter((k) => k in all).map((k) => [k, all[k]]).sort((a, b) => b[1] - a[1]);
  const max = Math.max(0.2, Math.ceil((rows[0][1] + 0.05) * 10) / 10);   // headroom above the tallest bar
  box.innerHTML = `
    <ol class="dbx-bars" aria-label="Your fit for each field">
      ${rows.map(([k, v], i) => `<li class="${i < 3 ? "is-top" : ""}">
        <a href="field.html#${enc(k)}" title="Find your career in ${esc(EP.field(k).name)}">
          <span class="dbx-col"><b>${pct(v)}</b><i style="--h:${(v / max) * 100}%"></i></span>
          <span class="dbx-lbl">${esc(SHORT[k] || k)}</span>
        </a></li>`).join("")}
    </ol>
    <p class="dbx-legend"><span><i class="is-top"></i>Your top 3</span><span><i></i>Other fields</span><span>Click a field to find your career in it.</span></p>`;
}
renderChart();

// ---------- journey (derived from saved data only) ----------
const fieldName = topField ? EP.field(topField).name : "";
const stages = [
  { t: "Profile", d: "12 questions about you", done: !!result?.result,
    href: "questionnaire.html", next: answered ? "Finish your profile questions" : "Answer 12 quick questions" },
  { t: "Field", d: "Your top 3 of 7 fields", done: !!result?.result,
    href: "results.html", next: "See your recommended fields" },
  { t: "Career", d: fieldName ? `Careers in ${fieldName}` : "Careers inside your field", done: !!career?.career,
    href: topField ? `field.html#${enc(topField)}` : "fields.html", next: `Find your career${fieldName ? ` in ${fieldName}` : ""}` },
  { t: "Program", d: career?.career ? `Programs for ${career.career}` : "Degree programs for your career",
    done: !!career?.programs?.length && career.field === careerField,
    href: careerField ? `programs.html#${enc(careerField)}` : "programs.html", next: "Choose your degree programs" },
];
const cur = stages.findIndex((s) => !s.done);
$("#timeline").innerHTML = stages.map((s, i) => {
  const state = s.done ? "done" : i === cur ? "current" : "todo";
  const mark = s.done ? '<svg class="ic"><use href="#i-check"/></svg>' : i + 1;
  const title = s.done || i === cur ? `<a href="${s.href}">${esc(s.t)}</a>` : esc(s.t);
  return `<li class="${state}"><span class="dbx-dot">${mark}</span><div><b>${title}</b><small>${esc(s.d)}</small></div></li>`;
}).join("");

const stepNo = cur === -1 ? stages.length : cur + 1;
$("#j-step").textContent = cur === -1 ? "All done" : `Step ${stepNo} of ${stages.length}`;
if (cur === -1) {
  $("#next-step").textContent = "All 4 steps done";
  $("#next-title").textContent = career?.career ? `Check the skills you need to be a ${career.career}` : "Check the skills you need for your career";
  $("#next-go").href = career?.career_id ? `skill-gap.html?career=${enc(career.career_id)}` : "skill-gap.html";
} else {
  $("#next-step").textContent = `Next step · ${stepNo} of ${stages.length}`;
  $("#next-title").textContent = stages[cur].next;
  $("#next-go").href = stages[cur].href;
}

// ---------- recent saved results (database) ----------
function describe(a) {
  const first = (list) => (Array.isArray(list) && list.length ? list[0] : null);
  if (a.kind === "field") { const t = first(a.top_fields); return t && ["Field result", `${EP.field(t.field).name} · ${pct(t.probability)} fit`, "results.html"]; }
  if (a.kind === "career") {
    const c = first(a.careers), title = c?.title || c?.name || (typeof c === "string" ? c : "");
    return ["Career result", `${title || "Careers"}${a.field ? ` · ${EP.field(a.field).name}` : ""}`, a.field ? `field.html#${enc(a.field)}` : "history.html"];
  }
  if (a.kind === "programs") {
    const n = a.programs?.length || 0;
    return ["Programs", `${n} program${n === 1 ? "" : "s"}${a.top_career ? ` for ${a.top_career}` : ""}`, a.field ? `programs.html#${enc(a.field)}` : "history.html"];
  }
  if (a.kind === "skillgap") {
    const r = a.readiness == null ? "" : ` · ${Math.round(a.readiness <= 1 ? a.readiness * 100 : a.readiness)}% ready`;
    return ["Skill gap", `${a.career || "Your career"}${r}`, "skill-gap.html"];
  }
  return null;
}
fetch(`${EP.API}/me/history?limit=4`, { headers: EP.auth.headers() }).then((r) => (r.ok ? r.json() : [])).then((rows) => {
  const items = (Array.isArray(rows) ? rows : []).map((a) => [a, describe(a)]).filter(([, d]) => d).slice(0, 3);
  if (!items.length) return;
  $("#history").innerHTML = items.map(([a, [kind, text, href]]) => {
    const when = new Date(a.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short" });
    return `<li><a href="${href}"><span class="dbx-date">${esc(when)}</span><span><small>${esc(kind)}</small><b>${esc(text)}</b></span>
      <svg class="ic"><use href="#i-arrow"/></svg></a></li>`;
  }).join("");
}).catch(() => {});

// ---------- Start over: warn, then delete progress + history and go to the first questionnaire ----------
(function () {
  const dlg = $("#reset-dialog"), yes = $("#reset-yes"), err = $("#reset-err");
  if (!dlg) return;
  const close = () => { dlg.classList.remove("in"); setTimeout(() => dlg.close(), matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 160); };
  $("#db-reset").addEventListener("click", () => {
    err.hidden = true;
    dlg.showModal();
    requestAnimationFrame(() => dlg.classList.add("in"));
    $("#reset-cancel").focus();  // the safe choice is focused first
  });
  $("#reset-cancel").addEventListener("click", close);
  dlg.addEventListener("cancel", (e) => { e.preventDefault(); close(); });             // Esc
  dlg.addEventListener("click", (e) => { if (e.target === dlg) close(); });           // click on the dark backdrop
  yes.addEventListener("click", async () => {
    yes.disabled = true; yes.textContent = "Deleting…";
    try {
      await EP.auth.resetProgress();
      location.replace("questionnaire.html");
    } catch (ex) {
      err.textContent = ex.message || "Something went wrong. Please try again.";
      err.hidden = false;
      yes.disabled = false; yes.textContent = "Yes, delete and start over";
    }
  });
})();
