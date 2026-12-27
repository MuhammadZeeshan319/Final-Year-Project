// Edu Path AI - field recommendation page. Reads the saved /predict-field response (stored by quiz.js).
// Shows the model's own numbers only: the top 3 fields, then all 7 with their fit.

const saved = EP.store.get("ep_result");
const box = document.getElementById("results");
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const pct = (p) => Math.round(p * 100);
const enc = encodeURIComponent;
const ICON = {
  "Medical & Health": "f-med", "Engineering & Tech": "f-eng", "CS & IT": "f-cs", "Business": "f-bus",
  "Natural Sciences": "f-sci", "Social Sci/Law/Psych": "f-soc", "Education/Humanities/Arts": "f-art",
};
const icon = (k) => `<svg class="ic"><use href="#${ICON[k] || "i-cap"}"/></svg>`;

function render() {
  if (!saved || !saved.result) { document.getElementById("no-result").hidden = false; return; }
  const { result, answers } = saved;
  const n = Object.keys(answers || {}).length;
  document.getElementById("results-sub").textContent = `Based on your ${n} answer${n === 1 ? "" : "s"}. Higher % means a closer fit.`;
  const [first, ...rest] = result.top_fields;
  const f1 = EP.field(first.field);

  let html = `
  <article class="fr-best">
    <div class="fr-best-top">
      <span class="fr-ic lg">${icon(first.field)}</span>
      <span class="fr-badge">Best match</span>
    </div>
    <h2>${esc(f1.name)}</h2>
    <p class="fr-desc">${esc(f1.desc)}</p>
    <div class="fr-fit"><b>${pct(first.probability)}%</b><span>fit</span></div>
    <span class="fr-bar"><i style="--w:${pct(first.probability)}%"></i></span>
    <div class="fr-next">
      <p>What happens next</p>
      <ol>
        <li><span>1</span>Answer a few questions to find careers in ${esc(f1.name)} that fit you.</li>
        <li><span>2</span>See degree programs that lead to your career.</li>
        <li><span>3</span>Check which skills you have and which to build.</li>
      </ol>
    </div>
    <a class="btn btn-mark btn-lg" href="field.html#${enc(first.field)}">Find your career in ${esc(f1.name)} <svg class="btn-ic"><use href="#i-arrow"/></svg></a>
  </article>
  <div class="fr-rest">`;
  rest.forEach((f) => {
    const m = EP.field(f.field);
    html += `
    <article class="fr-card">
      <div class="fr-card-top"><span class="fr-ic">${icon(f.field)}</span><span class="fr-rank">#${f.rank}</span></div>
      <h3>${esc(m.name)}</h3>
      <p class="fr-desc">${esc(m.desc)}</p>
      <div class="fr-fit sm"><b>${pct(f.probability)}%</b><span>fit</span></div>
      <span class="fr-bar"><i style="--w:${pct(f.probability)}%"></i></span>
      <a class="fr-link" href="field.html#${enc(f.field)}">Find careers <svg class="ic"><use href="#i-arrow"/></svg></a>
    </article>`;
  });
  html += "</div>";

  // all seven fields, highest first (the model's scores add up to 100%)
  const all = result.all_fields || {};
  const rows = Object.keys(EP.FIELDS).filter((k) => k in all).map((k) => [k, all[k]]).sort((a, b) => b[1] - a[1]);
  if (rows.length) {
    html += `
    <section class="fr-all" aria-labelledby="all-title">
      <header><h2 id="all-title"><svg class="ic"><use href="#i-bars"/></svg>All 7 fields</h2><p>Your fit for every field. Together they add up to 100%.</p></header>
      <ol>${rows.map(([k, v], i) => `
        <li class="${i < 3 ? "is-top" : ""}"><a href="field.html#${enc(k)}">
          <span class="fr-ic sm">${icon(k)}</span><span class="fr-name">${esc(EP.field(k).name)}</span>
          <span class="fr-bar"><i style="--w:${pct(v)}%"></i></span><b>${pct(v)}%</b></a></li>`).join("")}
      </ol>
    </section>`;
  }

  if (result.unanswered_questions?.length) {
    const names = result.unanswered_questions.map((q) => EP.Q[q]?.short || q).join(", ");
    html += `<p class="fr-note">You skipped: ${esc(names)}. Answering them makes your result more accurate. <a href="questionnaire.html">Answer now</a></p>`;
  }
  box.innerHTML = html;

  document.getElementById("results-actions").hidden = false;
  document.getElementById("btn-retake").addEventListener("click", () => { EP.store.del("ep_quiz"); EP.store.del("ep_result"); });
  if (result.saved_to_account) document.getElementById("save-banner").hidden = false;
  requestAnimationFrame(() => box.classList.add("is-in"));   // bars grow in
}
render();
