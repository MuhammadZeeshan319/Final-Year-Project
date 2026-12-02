// Edu Path AI - student profile (stage 1 of profile -> field -> career -> program).
// Shows the student's own questionnaire answers (ep_result, or ep_quiz while unfinished) grouped like the
// questionnaire; the question texts and groups come from the backend's /questions. Nothing is invented.

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const user = EP.auth.user();
const result = EP.store.get("ep_result");
const answers = result?.answers || EP.store.get("ep_quiz")?.answers || {};

if (user) {
  const name = EP.auth.displayName(user);
  $("#pf-name").textContent = name;
  $("#pf-email").textContent = user.email;
  $("#pf-av").textContent = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
}

// section look: purple background, pink interests, orange skills, cyan goals
const LOOK = { grades: ["c-purple", "i-cap"], interests: ["c-pink", "i-heart"], skills: ["c-orange", "i-star"], goals: ["c-cyan", "i-target"] };

function render(questions) {
  // questions the student could see (skip rules from the backend), so the percentage is honest
  const skipped = (q) => q.skip_if && Object.entries(q.skip_if).some(([k, v]) => answers[k] === v);
  const visible = questions.filter((q) => !skipped(q));
  const done = visible.filter((q) => answers[q.id] != null).length;
  const pctDone = result?.result ? 100 : Math.round((done / Math.max(visible.length, 1)) * 100);
  $("#pf-pct").textContent = `${pctDone}%`;
  $("#pf-pct-sub").textContent = pctDone === 100 ? "Profile complete" : `${done} of ${visible.length} answered`;
  const ring = $("#pf-ring"), C = 2 * Math.PI * 18;
  ring.style.strokeDasharray = `${C}`;
  ring.style.strokeDashoffset = `${C * (1 - pctDone / 100)}`;
  ring.style.setProperty("--from", `${C}`);

  $("#pf-grid").innerHTML = EP.SECTIONS.map((s, i) => {
    const qs = visible.filter((q) => q.group === s.id);
    const [tone, icon] = LOOK[s.id] || ["c-purple", "i-star"];
    const rows = qs.map((q) => {
      const a = answers[q.id];
      return `<li><span>${esc(EP.Q[q.id]?.short || q.text)}</span>
        ${a != null ? `<b class="pf-ans">${esc(EP.chip(q.id, a))}</b>` : '<em class="pf-missing">Not answered</em>'}</li>`;
    }).join("");
    return `<article class="pf-card ${tone}" style="--i:${i}">
      <header><span class="pf-ic"><svg><use href="#${icon}"/></svg></span><h2>${esc(s.label)}</h2>
        <a class="pf-edit" href="questionnaire.html?${result?.result && qs[0] ? `edit=${encodeURIComponent(qs[0].id)}` : "review=1"}" aria-label="Edit ${esc(s.label)} answers"><svg><use href="#i-edit"/></svg></a></header>
      <ul>${rows}</ul></article>`;
  }).join("");
  $("#pf-loading").hidden = true;

  if (!result?.result) {
    $("#pf-next-title").textContent = done ? "Finish your profile" : "Start your profile";
    $("#pf-next-text").textContent = "Answer the 12 quick questions. Then the AI ranks 7 academic fields for you.";
    const b = $("#pf-next-btn");
    b.href = "questionnaire.html";
    b.innerHTML = `${done ? "Continue the questions" : "Start the questions"} <svg><use href="#i-arrow"/></svg>`;
  }
}

fetch(`${EP.API}/questions`).then((r) => r.json()).then(render).catch(() => {
  $("#pf-loading").textContent = `We couldn't reach the Edu Path server (API: ${EP.API}). Start it and refresh this page.`;
});
