// Edu Path AI - student dashboard (Reference C layout).
// Every number comes from the student's own saved data (localStorage, synced to the account) - nothing is invented:
//   ep_quiz / ep_result  questionnaire progress + the model's scores for all 7 fields
//   ep_career_<field>    career questions started per field      ep_career  best-fit career (+ its programs)
//   ep_shortlist         programs the student saved              /me/assessments  saved results history
// Journey order is the app's real order: profile -> field -> career -> program.

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const pct = (x) => `${Math.round(x * 100)}%`;

const user = EP.auth.user();
if (!user) location.replace("login.html?next=dashboard.html");

const result = EP.store.get("ep_result");
const quiz = EP.store.get("ep_quiz");
const career = EP.store.get("ep_career");
const shortlist = EP.store.get("ep_shortlist") || [];
const topList = result?.result?.top_fields || [];
const topField = topList[0]?.field;
const careerField = career?.field || topField;

// short x-axis labels for the 7 fields (backend keys)
const SHORT = {
  "Medical & Health": "Medical", "Engineering & Tech": "Engineering", "CS & IT": "CS & IT", "Business": "Business",
  "Natural Sciences": "Sciences", "Social Sci/Law/Psych": "Social Sci.", "Education/Humanities/Arts": "Arts & Ed.",
};

// ---------- account ----------
if (user) {
  const name = EP.auth.displayName(user);
  $("#db-name").textContent = name;
  $("#db-first").textContent = name.split(/\s+/)[0];
  $("#db-email").textContent = user.email;
  $("#db-av").textContent = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
}

// ---------- summary cards ----------
const totalQ = Object.keys(EP.Q).length;
const answered = Object.keys(quiz?.answers || {}).length;
const profilePct = result?.result ? 100 : Math.min(100, Math.round((answered / totalQ) * 100));
$("#st-profile").textContent = `${profilePct}%`;
$("#st-profile-sub").textContent = profilePct === 100 ? "Complete" : answered ? "In progress" : "Not started";
const ring = $("#st-ring"), C = 2 * Math.PI * 17;
ring.style.strokeDasharray = `${C}`;
ring.style.strokeDashoffset = `${C * (1 - profilePct / 100)}`;   // final value; CSS animates in from --from
ring.style.setProperty("--from", `${C}`);

let explored = 0;
for (let i = 0; i < localStorage.length; i++) {
  const k = localStorage.key(i);
  if (/^ep_career_/.test(k) && Object.keys(EP.store.get(k)?.answers || {}).length) explored++;
}
$("#st-fields").textContent = explored;
$("#st-programs").textContent = shortlist.length;
if (career?.career) {
  $("#st-career").textContent = pct(career.match);
  $("#st-career-sub").textContent = career.career;
}

// ---------- field match chart (real model probabilities) ----------
function renderChart() {
  const box = $("#chart");
  const all = result?.result?.all_fields;
  if (!all) {
    $("#chart-chip").textContent = "Waiting for your answers";
    box.innerHTML = `<div class="chart-empty"><p><b>Your field match appears here</b>Answer 12 quick questions and the AI scores all 7 academic fields for you.</p>
      <a class="btn btn-primary" href="questionnaire.html">${answered ? "Continue the questions" : "Start the questions"} <svg><use href="#i-arrow"/></svg></a></div>`;
    return;
  }
  const keys = Object.keys(EP.FIELDS).filter((k) => k in all);
  const vals = keys.map((k) => all[k]);
  const yMax = Math.max(0.2, Math.ceil((Math.max(...vals) + 0.06) * 5) / 5);  // headroom above the top point, 20% steps
  const W = 700, H = 240, L = 44, R = 16, T = 18, B = 34;
  const x = (i) => L + (i * (W - L - R)) / (keys.length - 1);
  const y = (v) => T + (1 - v / yMax) * (H - T - B);
  const pts = vals.map((v, i) => [x(i), y(v)]);
  // smooth line through the points (Catmull-Rom -> cubic Bezier)
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    d += ` C${p1[0] + (p2[0] - p0[0]) / 6},${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6},${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]},${p2[1]}`;
  }
  const area = `${d} L${pts.at(-1)[0]},${H - B} L${pts[0][0]},${H - B} Z`;
  const best = vals.indexOf(Math.max(...vals));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * yMax);
  const [bx, by] = pts[best];
  const tipSide = bx / W < 0.55 ? "r" : "l";   // label beside the point, never over the panel title
  box.innerHTML = `
    <div class="chart-wrap">
      <svg class="chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img"
        aria-label="Model fit for each field: ${keys.map((k, i) => `${EP.field(k).name} ${pct(vals[i])}`).join(", ")}">
        <defs><linearGradient id="ga" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a879ff" stop-opacity=".55"/><stop offset="1" stop-color="#a879ff" stop-opacity="0"/></linearGradient>
          <linearGradient id="gl" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#c39bff"/><stop offset="1" stop-color="#7c4dff"/></linearGradient></defs>
        ${ticks.map((t) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}"/>`).join("")}
        <path class="area" d="${area}" fill="url(#ga)"/>
        <path class="line" pathLength="1" d="${d}" stroke="url(#gl)"/>
      </svg>
      ${ticks.map((t) => `<span class="y-lbl" style="top:${(y(t) / H) * 100}%">${Math.round(t * 100)}%</span>`).join("")}
      ${keys.map((k, i) => `<span class="x-lbl ${i === best ? "on" : ""}" style="left:${(x(i) / W) * 100}%">${esc(SHORT[k] || k)}</span>`).join("")}
      <span class="pt" style="left:${(bx / W) * 100}%;top:${(by / H) * 100}%"></span>
      <span class="tip tip-${tipSide}" style="left:${(bx / W) * 100}%;top:${(by / H) * 100}%"><small>Top match</small><b>${esc(EP.field(keys[best]).name)} · ${pct(vals[best])}</b></span>
    </div>`;
}
renderChart();

// ---------- the three stage cards: real links for this student ----------
if (topField) $("#dc-career").href = `fields.html#${encodeURIComponent(topField)}`;
if (careerField) $("#dc-programs").href = `programs.html#${encodeURIComponent(careerField)}`;
if (!result?.result) $("#dc-fields").href = "questionnaire.html";

// ---------- journey (derived from saved data only) ----------
const fieldName = topField ? EP.field(topField).name : "";
const stages = [
  { t: "Create Account", d: "Register and get started.", done: true },
  { t: "Complete Your Profile", d: "Your background, interests, skills and goals.", done: !!result?.result,
    href: "questionnaire.html", next: answered ? "Finish your profile questions" : "Answer 12 quick questions" },
  { t: "Explore Recommended Fields", d: "See your top 3 fields and why they fit.", done: !!result?.result,
    href: "results.html", next: "See your recommended fields" },
  { t: "Find Your Career", d: topField ? `Career questions in ${fieldName}.` : "A few questions inside your field.", done: !!career?.career,
    href: topField ? `fields.html#${encodeURIComponent(topField)}` : "fields.html", next: `Find your career${fieldName ? ` in ${fieldName}` : ""}` },
  { t: "Choose a Degree Program", d: career?.career ? `Programs that lead to ${career.career}.` : "Programs matched to your career.",
    done: !!career?.programs?.length && career.field === careerField, href: careerField ? `programs.html#${encodeURIComponent(careerField)}` : "programs.html",
    next: "Choose your degree programs" },
];
const cur = stages.findIndex((s) => !s.done);
$("#timeline").innerHTML = stages.map((s, i) => {
  const state = s.done ? "done" : i === cur ? "current" : "todo";
  const mark = s.done ? '<svg><use href="#i-check"/></svg>' : i + 1;
  const title = state === "current" ? `<a href="${s.href}">${esc(s.t)}</a>` : esc(s.t);
  return `<li class="${state}" style="--i:${i}"><span class="tl-dot">${mark}</span><div><b>${title}</b><small>${esc(s.d)}</small></div></li>`;
}).join("");

const stepNo = cur === -1 ? stages.length : cur + 1;
$("#j-step").textContent = `Step ${stepNo} of ${stages.length}`;
$("#db-step-text").textContent = cur === -1 ? "All steps done" : `Step ${stepNo} of ${stages.length} · ${stages[cur].t}`;
const go = $("#db-continue");
if (cur === -1) {
  go.href = career?.career_id ? `skill-gap.html?career=${encodeURIComponent(career.career_id)}` : "skill-gap.html";
  $("#db-next-txt").innerHTML = "<b>Next:</b> check the skills you need for your career.";
} else {
  go.href = stages[cur].href;
  $("#db-next-txt").innerHTML = `<b>Next:</b> ${esc(stages[cur].next)}.`;
}

// ---------- saved results history (database) ----------
fetch(`${EP.API}/me/assessments`, { headers: EP.auth.headers() }).then((r) => r.json()).then((rows) => {
  if (!Array.isArray(rows) || !rows.length) return;
  $("#history").innerHTML = rows.slice(0, 3).map((a) => {
    const t = a.top_fields[0];
    const when = new Date(a.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short" });
    return `<li><span class="h-date">${esc(when)}</span><span><b>${esc(EP.field(t.field).name)}</b><small>${pct(t.probability)} fit</small></span></li>`;
  }).join("");
  $("#history-box").hidden = false;
}).catch(() => {});

// ---------- menus ----------
const menuBtn = $("#db-user-btn"), menu = $("#db-menu");
menuBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  const open = menu.hidden;
  menu.hidden = !open; menuBtn.setAttribute("aria-expanded", String(open));
});
document.addEventListener("click", (e) => { if (!menu.hidden && !menu.contains(e.target)) { menu.hidden = true; menuBtn.setAttribute("aria-expanded", "false"); } });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { menu.hidden = true; closeSide(); } });

const sideEl = $("#db-side"), scrim = $("#db-scrim"), sideBtn = $("#db-menu-btn");
function closeSide() { sideEl.classList.remove("open"); scrim.hidden = true; sideBtn.setAttribute("aria-expanded", "false"); }
sideBtn.addEventListener("click", () => { sideEl.classList.add("open"); scrim.hidden = false; sideBtn.setAttribute("aria-expanded", "true"); });
scrim.addEventListener("click", closeSide);

$("#db-logout").addEventListener("click", async () => { await EP.auth.logout(); location.href = "index.html"; });
