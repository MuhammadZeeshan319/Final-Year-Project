// Edu Path AI - results page. Reads the saved /predict-field response (stored by quiz.js).

const saved = EP.store.get("ep_result");
const box = document.getElementById("results");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// "Career goal: Doctor / Health", "Maths person: Disagree"
const reasonText = (r) => `${EP.Q[r.question]?.short || r.text}: ${EP.optLabel(r.question, r.answer)}`;

function ring(p, size) {
  const pct = Math.round(p * 100);
  return `<div class="ring ${size}" style="--p:${pct}"><span><b>${pct}%</b><small>fit</small></span></div>`;
}

function reasonsBlock(f) {
  const up = f.reasons_for.map((r) => `<li><svg class="up"><use href="#i-up"/></svg>${esc(reasonText(r))}</li>`).join("")
    || '<li class="muted">No single answer stood out — it is a mix of your answers.</li>';
  const down = f.reasons_against.map((r) => `<li><svg class="down"><use href="#i-down"/></svg>${esc(reasonText(r))}</li>`).join("")
    || '<li class="muted">Nothing pulled this field down.</li>';
  return `<div class="why"><h3><svg class="up"><use href="#i-up"/></svg>Why this field</h3><ul>${up}</ul></div>
          <div class="why against"><h3><svg class="down"><use href="#i-down"/></svg>What pulled it down</h3><ul>${down}</ul></div>`;
}

function render() {
  if (!saved || !saved.result) { document.getElementById("no-result").hidden = false; return; }
  const { result, answers } = saved;
  const n = Object.keys(answers).length;
  document.getElementById("results-sub").textContent = `Based on your ${n} answer${n === 1 ? "" : "s"}`;
  const [first, ...rest] = result.top_fields;
  const f1 = EP.field(first.field);

  let html = `
  <article class="card result-main">
    <span class="rank-badge">1</span>
    <div class="rm-left">
      <span class="field-art tone-${f1.tone}">${f1.icon}</span>
      <div>
        <h2>${esc(f1.name)}</h2>
        ${ring(first.probability, "lg")}
        <p class="muted">${esc(f1.desc)}</p>
      </div>
    </div>
    <div class="rm-right">
      <div class="why-grid">${reasonsBlock(first)}</div>
      <div class="good-to-know"><svg><use href="#i-bulb"/></svg>
        <p><b>Good to know:</b> this AI was trained on real student data from the US and gives decision support,
        not a guarantee. <span id="acc-line"></span></p>
      </div>
    </div>
  </article>
  <div class="result-rest">`;
  rest.forEach((f) => {
    const m = EP.field(f.field);
    html += `
    <article class="card result-small">
      <span class="rank-badge">${f.rank}</span>
      <span class="field-art tone-${m.tone}">${m.icon}</span>
      <div class="rs-body">
        <h2>${esc(m.name)}</h2>
        ${ring(f.probability, "sm")}
        <p class="muted">${esc(m.desc)}</p>
        <details><summary>Why?</summary><div class="why-grid compact">${reasonsBlock(f)}</div></details>
      </div>
    </article>`;
  });
  html += "</div>";

  if (result.unanswered_questions?.length) {
    const names = result.unanswered_questions.map((q) => EP.Q[q]?.short || q).join(", ");
    html += `<p class="note">You skipped: ${esc(names)}. Answering them can make your result more accurate.
             <a href="questionnaire.html">Answer now</a></p>`;
  }
  box.innerHTML = html;

  const explore = document.getElementById("btn-explore");
  explore.innerHTML = `Explore Careers in ${esc(f1.name)} <svg><use href="#i-arrow"/></svg>`;
  explore.href = `fields.html#${encodeURIComponent(first.field)}`;
  document.getElementById("results-actions").hidden = false;
  document.getElementById("btn-retake").addEventListener("click", () => { EP.store.del("ep_quiz"); EP.store.del("ep_result"); });

  // measured accuracy from the backend (optional - page works without it)
  fetch(`${EP.API}/model-info`).then((r) => r.json()).then((m) => {
    const a = m.accuracy_all_students;
    document.getElementById("acc-line").textContent =
      `In testing on ${m.training_data.match(/[\d,]+ real students/)?.[0] || "real students"}, the right field was in the top 3 for ${Math.round(a.top3 * 100)}% of them.`;
  }).catch(() => {});

  requestAnimationFrame(() => document.querySelectorAll(".ring").forEach((r) => r.classList.add("go")));

  // account: confirm the result was saved to the student's account
  const banner = document.getElementById("save-banner");
  if (result.saved_to_account) {
    banner.innerHTML = `<p class="saved-ok">✓ Saved to your account (${esc(EP.auth.user().email)})</p>`;
  }
}
render();
