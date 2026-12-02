// Edu Path AI - student dashboard. Everything shown comes from the saved questionnaire result
// (localStorage "ep_result", written by quiz.js) - nothing is invented.

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const saved = EP.store.get("ep_result");

// ---------- account (the dashboard is for logged-in students) ----------
const user = EP.auth.user();
if (!user) location.replace("login.html?next=dashboard.html");
function initials(name) {
  return name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || "").join("") || "?";
}
if (user) {
  $("#student-name").textContent = EP.auth.displayName(user);
  document.querySelectorAll("[data-initials-big]").forEach((el) => (el.textContent = initials(EP.auth.displayName(user))));
  $("#acct-email").textContent = user.email;
  // saved results history from the database
  fetch(`${EP.API}/me/assessments`, { headers: EP.auth.headers() }).then((r) => r.json()).then((rows) => {
    if (!Array.isArray(rows)) return;
    $("#history").innerHTML = rows.length ? rows.slice(0, 5).map((a) => {
      const t = a.top_fields[0];
      const when = new Date(a.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
      return `<li><span class="h-date">${esc(when)}</span><span><b>${esc(EP.field(t.field).name)}</b>
        <small>${Math.round(t.probability * 100)}% fit${a.top_fields[1] ? ` · then ${esc(EP.field(a.top_fields[1].field).name)}` : ""}</small></span></li>`;
    }).join("") : '<li class="muted small">Results you get while logged in are saved here.</li>';
  }).catch(() => {});
}

if (!saved?.result) {
  $("#dash-center").hidden = true;
  document.querySelector(".dash-right").hidden = true;
  $("#dash-empty").hidden = false;
} else {
  render(saved.result, saved.answers);
}

function render(result, answers) {
  const top = result.top_fields;
  const f1 = EP.field(top[0].field);
  const pct = (p) => `${Math.round(p * 100)}%`;

  // welcome / top match
  $("#top-name").textContent = f1.name;
  $("#top-fit").innerHTML = `${pct(top[0].probability)} fit <svg><use href="#i-arrow"/></svg>`;

  // recommended field cards
  $("#field-cards").innerHTML = top.map((f, i) => {
    const m = EP.field(f.field);
    return `<a class="field-card ${i === 0 ? "first" : ""}" href="fields.html#${encodeURIComponent(f.field)}">
      <span class="fc-top"><span class="field-art sm tone-${m.tone}">${m.icon}</span><span class="fit">${pct(f.probability)} fit</span></span>
      <strong>${esc(m.name)}</strong>
      <small>${esc(m.desc)}</small>
      <span class="fc-bottom"><span class="bar"><span class="bar-fill" data-value="${Math.round(f.probability * 100)}"></span></span>
        <span class="round-arrow"><svg><use href="#i-arrow"/></svg></span></span>
    </a>`;
  }).join("");

  // programs + shortlist: personalised list from the career stage if done, else typical programs of the field
  const extra = { ...EP.extra(top[0].field) };
  const career = EP.store.get("ep_career");
  const sub = document.querySelector("#prog-field").closest("div").querySelector("p");
  if (career?.field === top[0].field && career.programs?.length) {
    extra.programs = career.programs;
    sub.innerHTML = `Matched to your career: <b>${esc(career.career)}</b> (${Math.round(career.match * 100)}% match). Tap + to shortlist.`;
  } else {
    sub.innerHTML = `Typical programs. <a href="fields.html#${encodeURIComponent(top[0].field)}" style="color:var(--blue);font-weight:600">Find your career →</a> for a personalised list.`;
  }
  $("#prog-field").textContent = f1.name;
  const SL = "ep_shortlist";
  const shortlist = new Set(EP.store.get(SL) || []);
  const paintPrograms = () => {
    $("#program-grid").innerHTML = extra.programs.map((p) => {
      const on = shortlist.has(p);
      return `<button class="program ${on ? "on" : ""}" data-p="${esc(p)}" aria-pressed="${on}">
        <span>${esc(p)}</span><span class="pg-btn"><svg><use href="#${on ? "i-check" : "i-plus"}"/></svg></span></button>`;
    }).join("");
    const n = extra.programs.filter((p) => shortlist.has(p)).length;
    $("#short-count").textContent = `${n} shortlisted`;
    document.querySelectorAll(".program").forEach((b) => b.addEventListener("click", () => {
      const p = b.dataset.p;
      shortlist.has(p) ? shortlist.delete(p) : shortlist.add(p);
      EP.store.set(SL, [...shortlist]); paintPrograms();
    }));
  };
  paintPrograms();

  // skills
  $("#skill-field").textContent = f1.name;
  // personal skill gap from the career stage if the student did the skill check, else typical field skills
  const gap = EP.store.get("ep_skillgap");
  if (gap?.career) {
    $("#skill-field").textContent = `${gap.career} (your skill check)`;
    $("#skill-list").innerHTML = gap.todo.length
      ? gap.todo.map((s) => `<li><span class="sk-dot"></span>${esc(s)}</li>`).join("")
      : '<li><span class="sk-dot" style="background:#16a07a;box-shadow:0 0 0 4px #dcf5ec"></span>All core skills ticked - well done!</li>';
  } else {
    $("#skill-list").innerHTML = extra.skills.map((s) => `<li><span class="sk-dot"></span>${esc(s)}</li>`).join("");
  }

  // tip
  $("#tip-text").innerHTML = `<b>Good choice!</b> Your answers align well with ${esc(f1.name)}${top[1] ? ` and ${esc(EP.field(top[1].field).name)}` : ""}.`;

  // profile summary (from the student's own answers)
  const a = answers || {};
  const rows = [
    ["i-book", "Academic Level", a.inter_group ? EP.chip("inter_group", a.inter_group) : "Not answered"],
    ["i-heart", "Interests", [a.fav_subject && EP.chip("fav_subject", a.fav_subject),
      a.science_person && EP.chip("science_person", a.science_person),
      a.math_person && EP.chip("math_person", a.math_person)].filter(Boolean).join(", ") || "Not answered"],
    ["i-star", "Skills", a.math_confident ? EP.chip("math_confident", a.math_confident) : "Not answered"],
    ["i-target", "Career Goals", a.career ? EP.chip("career", a.career) : "Not answered"],
  ];
  $("#profile-rows").innerHTML = rows.map(([ic, t, v]) => `
    <a class="profile-row" href="questionnaire.html">
      <span class="field-icon soft"><svg><use href="#${ic}"/></svg></span>
      <span class="field-body"><strong>${t}</strong><small>${esc(v)}</small></span>
      <svg class="chev"><use href="#i-chevron"/></svg></a>`).join("");

  // what shaped the result: real SHAP contributions for the top field, scaled to the largest
  const reasons = top[0].reasons_for || [];
  const maxE = Math.max(...reasons.map((r) => r.effect), 0.0001);
  $("#shaped").innerHTML = reasons.length ? reasons.map((r) => `
    <div class="mini"><span>${esc(EP.Q[r.question]?.short || r.text)}</span><em>${r.effect / maxE > 0.66 ? "Strong" : r.effect / maxE > 0.33 ? "Medium" : "Light"}</em></div>
    <span class="bar"><span class="bar-fill" data-value="${Math.round((r.effect / maxE) * 100)}"></span></span>`).join("")
    : '<p class="muted small">A mix of your answers - no single one stood out.</p>';

  $("#ranks").innerHTML = top.map((f, i) => `<li><span>${i + 1}</span>${esc(EP.field(f.field).name)}</li>`).join("");

  requestAnimationFrame(() => setTimeout(() =>
    document.querySelectorAll(".bar-fill[data-value]").forEach((b) => (b.style.width = `${b.dataset.value}%`)), 60));
}



$("#btn-logout")?.addEventListener("click", async () => { await EP.auth.logout(); location.href = "index.html"; });
