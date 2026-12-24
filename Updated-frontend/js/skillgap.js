// Edu Path AI - Skill Gap Analysis.
// The student adds the skills they have (typed or picked, each Beginner / Intermediate / Advanced). The backend
// (POST /skillgap/analyze, backend/skillgap.py) compares them with the target career's required skills and returns
// readiness, each requirement's status, a plan, the careers the skills fit best and a summary.
// Nothing is analysed until the student clicks "Analyse my skills": the backend then returns the results (with the
// AI summary when the AI is on) and saves them to the account's history. Editing skills afterwards marks the results
// as out of date until the button is clicked again. The skill list is kept in ep_myskills (synced to the account).

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const LEVELS = ["Beginner", "Intermediate", "Advanced"];
const IMP = { core: "Core", important: "Important", helpful: "Helpful" };
const STATUS = { strong: "Strong", improve: "Improve", missing: "Missing" };
const MAX = 10;  // same limit as the backend (skillgap.MAX_SKILLS)

let OPTS = null, current = null, last = null, seq = 0;
let closeSuggestions = () => {};  // set by setupAutocomplete()
const mySkills = () => EP.store.get("ep_myskills") || [];
const saveSkills = (list) => EP.store.set("ep_myskills", list);
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

// ---------------- career choice ----------------
function pickDefault() {
  const ids = new Set(OPTS.careers.map((c) => c.id));
  const q = new URLSearchParams(location.search).get("career");
  if (ids.has(q)) return q;
  const gap = EP.store.get("ep_skillgap");
  if (ids.has(gap?.career_id)) return gap.career_id;
  const best = EP.store.get("ep_career");
  const byTitle = best && OPTS.careers.find((c) => c.title === best.career);
  if (byTitle) return byTitle.id;
  const topField = EP.store.get("ep_result")?.result?.top_fields?.[0]?.field;
  return (OPTS.careers.find((c) => c.field === topField) || OPTS.careers[0]).id;
}

function fillSelect() {
  const byField = {};
  OPTS.careers.forEach((c) => (byField[c.field] = byField[c.field] || []).push(c));
  $("#career-select").innerHTML = Object.entries(byField).map(([f, cs]) =>
    `<optgroup label="${esc(EP.field(f).name)}">${cs.map((c) => `<option value="${esc(c.id)}">${esc(c.title)}</option>`).join("")}</optgroup>`).join("");
  $("#career-select").addEventListener("change", (e) => select(e.target.value));
}

function select(id) {
  current = OPTS.careers.find((c) => c.id === id);
  $("#career-select").value = id;
  $("#career-select").dispatchEvent(new Event("ep:sync"));  // update the themed dropdown's label
  $("#sg-career-name").textContent = current.title;
  const mine = EP.store.get("ep_career")?.career === current.title;
  $("#career-hint").textContent = mine ? "Your best-fit career" : EP.field(current.field).name;
  history.replaceState(null, "", `?career=${encodeURIComponent(id)}`);
  last = null;        // results belong to one career: switching clears them until Analyse is clicked
  showResult(null);
  renderSkills();
}

// ---------------- the student's skills ----------------
function renderSkills() {
  const list = mySkills(), unknown = new Set((last?.unknown || []).map((u) => u.toLowerCase()));
  const counted = Object.fromEntries((last?.skills || []).map((s) => [s.name.toLowerCase(), s.skill]));
  const as = (n) => { const c = counted[n.toLowerCase()]; return c && !same(c, n) ? `<small class="ok">Counted as ${esc(c)}</small>` : ""; };
  const full = list.length >= MAX;
  $("#sk-count").textContent = `${list.length} / ${MAX}`;
  $("#sk-count").classList.toggle("full", full);
  $("#sk-empty").hidden = list.length > 0;
  // list full: the input and suggestions switch off until a skill is removed
  const input = $("#sk-input");
  input.disabled = full;
  input.placeholder = full ? `You've added ${MAX} skills. Remove one to add another.` : "Type a skill, e.g. Python, Excel, Biology";
  $("#sk-add button").disabled = full;
  if (full) { closeSuggestions(); if (document.activeElement === input) input.blur(); }
  const tooMany = list.length > MAX;  // saved before the limit existed
  if (tooMany) { $("#sk-hint").textContent = `Only your first ${MAX} skills are analysed. Remove ${list.length - MAX} to include the rest.`; $("#sk-hint").hidden = false; }
  $("#sk-list").innerHTML = list.map((s, i) => `
    <li class="sk-item ${unknown.has(s.name.toLowerCase()) ? "unknown" : ""}">
      <div class="sk-name"><b>${esc(s.name)}</b>${unknown.has(s.name.toLowerCase()) ? '<small>Not in our skill list yet, so it does not count toward readiness</small>' : as(s.name)}</div>
      <div class="seg" role="radiogroup" aria-label="${esc(s.name)} level">
        ${LEVELS.map((l, k) => `<button type="button" role="radio" aria-checked="${s.level === k + 1}" class="lv${k} ${s.level === k + 1 ? "on" : ""}"
          data-i="${i}" data-v="${k + 1}">${l}</button>`).join("")}
      </div>
      <button type="button" class="sk-remove" data-del="${i}" aria-label="Remove ${esc(s.name)}"><svg class="ic"><use href="#i-close"/></svg></button>
    </li>`).join("");
  renderSuggest();
}

function addSkill(raw, level = 1) {
  const name = raw.replace(/\s+/g, " ").trim();
  const hint = (t) => { $("#sk-hint").textContent = t; $("#sk-hint").hidden = !t; };
  if (!name) return hint("");
  if (/[<>]/.test(name) || name.length > 60) return hint("Use a short skill name without < or >.");
  const list = mySkills();
  if (list.some((s) => same(s.name, name))) return hint(`${name} is already in your list.`);
  if (list.length >= MAX) return hint(`You can add up to ${MAX} skills. Remove one to add another.`);
  hint("");
  saveSkills([...list, { name, level }]);
  renderSkills();
  liveUpdate();
}

$("#sk-add").addEventListener("submit", (e) => {
  e.preventDefault();
  addSkill($("#sk-input").value);
  $("#sk-input").value = "";
  $("#sk-input").focus();
});

// ---------------- themed suggestion list for the skill box (replaces the browser's own <datalist>) ----------------
function setupAutocomplete() {
  const input = $("#sk-input"), box = $("#sk-ac");
  let active = -1, closing = null;
  const opts = () => [...box.querySelectorAll(".fs-opt")];

  function build() {
    const q = input.value.trim().toLowerCase(), added = mySkills();
    const free = OPTS.catalog.filter((s) => !added.some((a) => same(a.name, s.name)));
    let html;
    if (!q) {  // empty box: everything, grouped by category
      html = ["Technical", "Academic", "Creative", "Professional"].map((cat) => {
        const list = free.filter((s) => s.category === cat);
        return list.length ? `<li class="fs-group" role="presentation">${cat}</li>` +
          list.map((s) => `<li class="fs-opt" role="option" data-name="${esc(s.name)}">${esc(s.name)}</li>`).join("") : "";
      }).join("");
    } else {    // typing: names that start with the text first, then names that contain it
      const hit = free.filter((s) => s.name.toLowerCase().includes(q))
        .sort((a, b) => (b.name.toLowerCase().startsWith(q) - a.name.toLowerCase().startsWith(q)) || a.name.localeCompare(b.name))
        .slice(0, 12);
      html = hit.map((s) => {
        const i = s.name.toLowerCase().indexOf(q);
        const name = `${esc(s.name.slice(0, i))}<mark>${esc(s.name.slice(i, i + q.length))}</mark>${esc(s.name.slice(i + q.length))}`;
        return `<li class="fs-opt" role="option" data-name="${esc(s.name)}"><span>${name}</span><em>${s.category}</em></li>`;
      }).join("") || `<li class="fs-empty" role="presentation">Press Enter to add “${esc(input.value.trim())}”</li>`;
    }
    box.innerHTML = html;
    opts().forEach((li, k) => (li.id = `sk-ac-${k}`));
    setActive(q ? 0 : -1);
  }
  function setActive(i) {
    const all = opts();
    active = all.length ? Math.max(-1, Math.min(i, all.length - 1)) : -1;
    all.forEach((li, k) => { li.classList.toggle("active", k === active); li.setAttribute("aria-selected", k === active); });
    if (active >= 0) { input.setAttribute("aria-activedescendant", all[active].id); all[active].scrollIntoView({ block: "nearest" }); }
    else input.removeAttribute("aria-activedescendant");
  }
  function open() {
    build();
    clearTimeout(closing); closing = null;
    box.hidden = false;
    input.setAttribute("aria-expanded", "true");
    requestAnimationFrame(() => box.classList.add("in"));
  }
  function close() {
    if (box.hidden || closing) return;
    box.classList.remove("in");
    input.setAttribute("aria-expanded", "false");
    closing = setTimeout(() => { box.hidden = true; closing = null; }, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 160);
  }
  closeSuggestions = close;
  function pick(li) {
    addSkill(li.dataset.name);
    input.value = "";
    build();  // stay open so several skills can be added in a row
    input.focus();
  }

  input.addEventListener("focus", open);
  input.addEventListener("click", () => { if (box.hidden || closing) open(); });  // reopen after Esc while still focused
  input.addEventListener("input", () => (box.hidden || closing ? open() : build()));
  input.addEventListener("keydown", (e) => {
    const all = opts();
    if (e.key === "ArrowDown") { e.preventDefault(); if (box.hidden) open(); else setActive(active + 1 >= all.length ? 0 : active + 1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive(active <= 0 ? all.length - 1 : active - 1); }
    else if (e.key === "Enter" && !box.hidden && all[active]) { e.preventDefault(); pick(all[active]); }
    else if (e.key === "Escape") close();
    else if (e.key === "Tab") close();
  });
  box.addEventListener("pointerdown", (e) => e.preventDefault());  // keep focus in the box
  box.addEventListener("mousemove", (e) => { const li = e.target.closest(".fs-opt"); if (li) setActive(opts().indexOf(li)); });
  box.addEventListener("click", (e) => { const li = e.target.closest(".fs-opt"); if (li) pick(li); });
  document.addEventListener("pointerdown", (e) => { if (!e.target.closest(".sk-combo")) close(); });
}
$("#sk-list").addEventListener("click", (e) => {
  const lv = e.target.closest("[data-v]"), del = e.target.closest("[data-del]");
  const list = mySkills();
  if (lv) list[+lv.dataset.i].level = +lv.dataset.v;
  else if (del) { list.splice(+del.dataset.del, 1); if (list.length <= MAX) $("#sk-hint").hidden = true; }
  else return;
  saveSkills(list);
  renderSkills();
  liveUpdate();
});

// suggestions: this career's required skills (for "any of" requirements, each option) not added yet
function renderSuggest() {
  if (!current) return;
  const have = mySkills(), matched = new Set((last?.skills || []).map((s) => s.skill.toLowerCase()));
  const has = (n) => have.some((s) => same(s.name, n)) || matched.has(n.toLowerCase());
  // an "any of" requirement already met by one option (e.g. C++ for "A programming language") needs no more chips
  const met = new Set(last?.career_id === current.id ? last.requirements.filter((q) => q.status !== "missing").map((q) => q.id) : []);
  const chips = [];
  current.requirements.filter((r) => !met.has(r.id))
    .forEach((r) => (r.options || [r.name]).forEach((n) => { if (!has(n) && !chips.includes(n)) chips.push(n); }));
  $("#sk-suggest-box").hidden = !chips.length || mySkills().length >= MAX;
  $("#sk-suggest").innerHTML = chips.map((n) => `<button type="button" class="sk-chip" data-add="${esc(n)}">+ ${esc(n)}</button>`).join("");
}
$("#sk-suggest").addEventListener("click", (e) => { const c = e.target.closest("[data-add]"); if (c) addSkill(c.dataset.add); });

// ---------------- analysis (runs when the button is clicked) ----------------
const BTN_IDLE = "Analyse my skills", BTN_AGAIN = "Analyse again";
function setButton(text, busy = false) {
  const btn = $("#sk-analyse");
  btn.lastChild.textContent = text;
  btn.classList.toggle("loading", busy);
  btn.disabled = busy || !mySkills().length;
}

// skills edited after an analysis: keep the results on screen but say they are out of date
function liveUpdate() {
  const shown = !$("#sg-result").hidden;
  $("#sg-stale").hidden = !shown;
  setButton(shown ? BTN_AGAIN : BTN_IDLE);
  if (!mySkills().length) { last = null; showResult(null); }
}

async function analyse() {
  if (!mySkills().length) return;
  const id = ++seq;
  setButton("Analysing your skills…", true);
  $("#sg-result").classList.add("is-loading");
  $("#sk-hint").hidden = mySkills().length <= MAX;
  try {
    const r = await fetch(`${EP.API}/skillgap/analyze`, {
      method: "POST", headers: EP.auth.headers({ "Content-Type": "application/json" }),
      body: JSON.stringify({ career_id: current.id, skills: mySkills().slice(0, MAX), ai: true, save: true }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(typeof data.detail === "string" ? data.detail : "The analysis could not be completed.");
    if (id !== seq) return;  // a newer request is on its way
    last = data;
    showResult(data);
    renderSkills();
    const box = $("#sg-result");
    box.classList.remove("reveal"); void box.offsetWidth; box.classList.add("reveal");  // replay the entrance animation
    box.scrollIntoView({ behavior: "smooth", block: "start" });
    setButton(BTN_AGAIN);
  } catch (ex) {
    $("#sk-hint").textContent = ex.message || "Can't reach the Edu Path server. Please try again.";
    $("#sk-hint").hidden = false;
    setButton(last ? BTN_AGAIN : BTN_IDLE);
  } finally {
    $("#sg-result").classList.remove("is-loading");
  }
}
$("#sk-analyse").addEventListener("click", analyse);

function showResult(r) {
  $("#sg-stale").hidden = true;
  if (!r) setButton(BTN_IDLE);
  $("#sg-result").hidden = !r || !r.skills.length;
  if (!r || !r.skills.length) {
    $("#closest").innerHTML = '<p class="muted sk-side-empty">Click <b>Analyse my skills</b> to see which careers your skills fit best.</p>';
    $("#extras-box").hidden = true;
    return;
  }
  const pct = Math.round(r.readiness * 100);
  $("#ready-pct").textContent = `${pct}%`;
  $("#ready-bar").style.width = `${pct}%`;
  $("#ready-label").textContent = `${r.label} · ${r.career}`;
  $("#n-strong").textContent = `${r.counts.strong} strong`;
  $("#n-improve").textContent = `${r.counts.improve} to improve`;
  $("#n-missing").textContent = `${r.counts.missing} missing`;
  $("#sg-summary").textContent = r.summary;
  $("#sg-src").textContent = r.summary_source === "ai" ? "AI summary" : "Summary";
  $("#sg-src").classList.toggle("ai", r.summary_source === "ai");

  $("#req-list").innerHTML = r.requirements.map((q) => `
    <li class="req ${q.status}">
      <div class="req-main">
        <b>${esc(q.name)}</b>
        <small>${q.matched && q.matched !== q.name ? `You have ${esc(q.matched)} · ` : ""}Needs ${q.required_label} · You: ${q.your_label || "not added"}</small>
      </div>
      <span class="imp imp-${q.importance}">${IMP[q.importance]}</span>
      <span class="st st-${q.status}">${STATUS[q.status]}</span>
    </li>`).join("");

  $("#plan").innerHTML = r.plan.length ? r.plan.map((p) => `
    <div class="phase">
      <h3><span class="when ${p.importance}">${esc(p.phase)}</span>${IMP[p.importance]} skills</h3>
      <ol class="plan">${p.items.map((it) => `
        <li class="${it.status === "missing" ? "p0" : "p1"}"><div>
          <b>${esc(it.name)}</b>
          <small>${it.status === "missing" ? `Learn to ${it.required_label} level` : `${it.your_label} → ${it.required_label}`}${it.options ? ` · e.g. ${esc(it.options.slice(0, 4).join(", "))}` : ""}</small>
          <p>${esc(it.tip)}</p>
        </div></li>`).join("")}</ol>
    </div>`).join("")
    : '<ol class="plan"><li class="done"><div><b>No gaps left.</b><p>You meet every skill on this list. Keep building projects and experience.</p></div></li></ol>';

  $("#closest").innerHTML = r.best_fit.map((f) => `
    <button class="close-row ${f.id === r.career_id ? "cur" : ""}" data-id="${esc(f.id)}">
      <span class="lbl"><span><b>${esc(f.title)}</b><small>${esc(EP.field(f.field).name)} · ${f.strong}/${f.total} skills strong</small></span><em>${Math.round(f.readiness * 100)}%</em></span>
      <span class="fr-bar"><i style="width:${Math.round(f.readiness * 100)}%"></i></span>
    </button>`).join("") || '<p class="muted sk-side-empty">None of your skills match a career yet.</p>';

  $("#extras-box").hidden = !r.extras.length;
  $("#extras").innerHTML = r.extras.map((x) => `
    <li><b>${esc(x.typed)}</b> <span class="muted">${esc(x.level)}</span>
      ${x.useful_for.length ? `<small>Useful for ${esc(x.useful_for.join(", "))}</small>` : ""}</li>`).join("");

  // for the dashboard card (same shape as the saved history entry)
  EP.store.set("ep_skillgap", { career: r.career, career_id: r.career_id, readiness: r.readiness, todo: r.todo });
}
$("#closest").addEventListener("click", (e) => {
  const b = e.target.closest(".close-row");
  if (b) { select(b.dataset.id); window.scrollTo({ top: 0, behavior: "smooth" }); }
});

// ---------------- start ----------------
(async function init() {
  try {
    const r = await fetch(`${EP.API}/skillgap/options`);
    if (!r.ok) throw new Error(`Server replied ${r.status}`);
    OPTS = await r.json();
  } catch {
    $("#sg-page").hidden = true;
    $("#sg-err-msg").textContent = "Please check your connection and try again.";
    $("#sg-error").hidden = false;
    return;
  }
  setupAutocomplete();
  $("#sg-note").textContent = OPTS.note;
  fillSelect();
  renderSkills();
  select(pickDefault());
})();
