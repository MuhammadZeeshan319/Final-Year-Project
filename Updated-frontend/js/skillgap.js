// Edu Path AI - Skill Gap Analysis.
// Target career's core skills (GET /skills) vs the student's self-ratings -> readiness, gap, action plan,
// and the careers the student is already closest to. Ratings are shared across careers by skill name
// (localStorage ep_skill_levels: 0 not yet, 1 learning, 2 confident); unrated skills start from the
// questionnaire evidence (e.g. "confident in maths" -> Maths = confident).

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const LEVELS = [
  { v: 0, label: "Not yet" }, { v: 1, label: "Learning" }, { v: 2, label: "Confident" },
];
const profile = EP.store.get("ep_result")?.answers || {};
let CAREERS = [], current = null;

const levels = () => EP.store.get("ep_skill_levels") || {};
const suggested = (s) => Object.entries(s.evidence || {}).some(([q, ok]) => ok.includes(profile[q]));
const levelOf = (s, L = levels()) => (s.name in L ? L[s.name] : suggested(s) ? 2 : 0);
const readiness = (c, L = levels()) => c.skills.reduce((a, s) => a + levelOf(s, L), 0) / (2 * c.skills.length);

// save to the account's history: one entry per career, updated while the ratings change
let _gapTimer;
function saveGap(gap, ratings) {
  if (!EP.auth.token()) return;
  clearTimeout(_gapTimer);
  _gapTimer = setTimeout(() => {
    fetch(`${EP.API}/me/history`, { method: "POST", headers: EP.auth.headers({ "Content-Type": "application/json" }),
      body: JSON.stringify({ kind: "skillgap", inputs: { career_id: gap.career_id, ratings }, result: gap }) }).catch(() => {});
  }, 1200);
}

function pickDefault() {
  const q = new URLSearchParams(location.search).get("career");
  if (q && CAREERS.some((c) => c.id === q)) return q;
  const gap = EP.store.get("ep_skillgap");
  if (gap?.career_id && CAREERS.some((c) => c.id === gap.career_id)) return gap.career_id;
  const career = EP.store.get("ep_career");
  const byTitle = career && CAREERS.find((c) => c.title === career.career);
  if (byTitle) return byTitle.id;
  const topField = EP.store.get("ep_result")?.result?.top_fields?.[0]?.field;
  return (CAREERS.find((c) => c.field === topField) || CAREERS[0]).id;
}

function fillSelect() {
  const byField = {};
  CAREERS.forEach((c) => (byField[c.field] = byField[c.field] || []).push(c));
  $("#career-select").innerHTML = Object.entries(byField).map(([f, cs]) =>
    `<optgroup label="${esc(EP.field(f).name)}">${cs.map((c) =>
      `<option value="${esc(c.id)}">${esc(c.title)}</option>`).join("")}</optgroup>`).join("");
  $("#career-select").addEventListener("change", (e) => select(e.target.value));
}

function select(id) {
  current = CAREERS.find((c) => c.id === id);
  $("#career-select").value = id;
  const mine = EP.store.get("ep_career")?.career === current.title;
  $("#career-hint").textContent = mine ? "Your best-fit career from Explore Fields" : current.desc;
  history.replaceState(null, "", `?career=${encodeURIComponent(id)}`);
  render();
}

function render() {
  const L = levels(), c = current;
  const items = c.skills.map((s) => ({ ...s, level: levelOf(s, L), fromAnswers: !(s.name in L) && suggested(s) }));
  const r = readiness(c, L), pct = Math.round(r * 100);

  // readiness
  $("#ready-ring").style.setProperty("--p", pct);
  $("#ready-ring").classList.add("go");
  $("#ready-pct").textContent = `${pct}%`;
  const [label, desc] = r < 0.4 ? ["Getting started", "Most skills for this career are still ahead of you - that's normal before university."]
    : r < 0.75 ? ["On your way", "You already have a good base. Focus on the gaps below."]
    : ["Ready to start", "You have most of the core skills. Keep them sharp and go deeper."];
  $("#ready-label").textContent = `${label} - ${c.title}`;
  $("#ready-desc").textContent = desc;
  [0, 1, 2].forEach((v) => {
    const n = items.filter((s) => s.level === v).length;
    $(`#n${v}`).textContent = `${n} ${["not yet", "learning", "confident"][v]}`;
  });

  // rating rows
  $("#skill-rows").innerHTML = items.map((s, i) => `
    <div class="sk-row">
      <div class="sk-name"><b>${esc(s.name)}</b>${s.fromAnswers ? '<small>from your answers</small>' : ""}</div>
      <div class="seg" role="radiogroup" aria-label="${esc(s.name)}">
        ${LEVELS.map((l) => `<button type="button" role="radio" aria-checked="${s.level === l.v}"
          class="lv${l.v} ${s.level === l.v ? "on" : ""}" data-i="${i}" data-v="${l.v}">${l.label}</button>`).join("")}
      </div>
    </div>`).join("");
  document.querySelectorAll(".seg button").forEach((b) => b.addEventListener("click", () => {
    const L2 = levels();
    L2[items[+b.dataset.i].name] = +b.dataset.v;
    EP.store.set("ep_skill_levels", L2);
    render();
  }));

  // action plan: not-yet first, then learning
  const plan = [...items.filter((s) => s.level === 0), ...items.filter((s) => s.level === 1)];
  $("#plan").innerHTML = plan.length ? plan.map((s) => `
    <li class="${s.level === 0 ? "p0" : "p1"}">
      <span class="when">${s.level === 0 ? "Start now" : "Keep practising"}</span>
      <div><b>${esc(s.name)}</b><p>${esc(s.tip)}</p></div>
    </li>`).join("")
    : '<li class="done"><div><b>No gaps left on this list.</b><p>You rated yourself confident in every core skill. Go deeper, or check another career.</p></div></li>';

  // remember for the dashboard, and in My History
  const gap = { career: c.title, career_id: c.id, readiness: r, todo: plan.map((s) => s.name) };
  EP.store.set("ep_skillgap", gap);
  saveGap(gap, Object.fromEntries(items.map((s) => [s.name, s.level])));

  // careers you're closest to (all fields, same ratings)
  const ranked = CAREERS.map((x) => ({ x, r: readiness(x, L) })).sort((a, b) => b.r - a.r).slice(0, 6);
  $("#closest").innerHTML = ranked.map(({ x, r: rr }) => `
    <button class="close-row ${x.id === c.id ? "cur" : ""}" data-id="${esc(x.id)}">
      <span class="lbl"><span><b>${esc(x.title)}</b><small>${esc(EP.field(x.field).name)}</small></span><em>${Math.round(rr * 100)}%</em></span>
      <span class="bar"><span class="bar-fill" style="width:${Math.round(rr * 100)}%"></span></span>
    </button>`).join("");
  document.querySelectorAll(".close-row").forEach((b) => b.addEventListener("click", () => {
    select(b.dataset.id); window.scrollTo({ top: 0, behavior: "smooth" });
  }));
}

(async function init() {
  try {
    const r = await fetch(`${EP.API}/skills`);
    if (!r.ok) throw new Error(`Server replied ${r.status}`);
    const data = await r.json();
    CAREERS = data.careers;
    $("#sg-note").textContent = `${data.note} Saved only in this browser.`;
  } catch (e) {
    document.querySelectorAll(".dash-center, .dash-right").forEach((el) => (el.hidden = true));
    $("#sg-err-msg").textContent = `${e.message || e} (API: ${EP.API})`;
    $("#sg-error").hidden = false;
    return;
  }
  fillSelect();
  select(pickDefault());
})();
