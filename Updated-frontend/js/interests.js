// Edu Path AI - RIASEC interest test (interests.html). Stage 2 of the journey: Profile -> Interests -> Field.
// Items come from the backend (GET /riasec/questions); scoring is done by the backend (POST /riasec/score).
// Saved: ep_riasec = {answers, result, at} (synced to the account); answers in progress: ep_riasec_draft.

(function () {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const pct = (v) => Math.round(v * 100);
  let items = [], scale = [], types = {};
  let answers = EP.store.get("ep_riasec_draft") || {};

  function show(id) { ["rs-test", "rs-result", "rs-error"].forEach((v) => ($("#" + v).hidden = v !== id)); }

  function count() {
    const n = items.filter((it) => answers[it.id]).length;
    $("#rs-count").textContent = `${n} of ${items.length}`;
    $("#rs-go").disabled = n < items.length;
    $("#rs-left").textContent = n < items.length ? `${items.length - n} left. Answer all ${items.length} to see your interest profile.` : "All done!";
  }

  function renderTest() {
    $("#rs-list").innerHTML = items.map((it, i) => `
      <li class="rs-item" id="rs-${it.id}">
        <p><span class="rs-n">${i + 1}</span>${esc(it.text)}</p>
        <div class="rs-scale" role="radiogroup" aria-label="${esc(it.text)}">
          ${scale.map((lbl, j) => `<button type="button" role="radio" class="rs-opt ${answers[it.id] === j + 1 ? "on" : ""}"
            aria-checked="${answers[it.id] === j + 1}" data-id="${it.id}" data-v="${j + 1}">${esc(lbl)}</button>`).join("")}
        </div>
      </li>`).join("");
    $("#rs-list").addEventListener("click", (e) => {
      const b = e.target.closest(".rs-opt");
      if (!b) return;
      answers[b.dataset.id] = +b.dataset.v;
      EP.store.set("ep_riasec_draft", answers);
      b.parentElement.querySelectorAll(".rs-opt").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-checked", x === b); });
      count();
      // move on to the next unanswered statement
      const next = items.find((it) => !answers[it.id]);
      if (next) document.getElementById(`rs-${next.id}`).scrollIntoView({ block: "center", behavior: "smooth" });
    });
    count();
    show("rs-test");
  }

  function renderResult(saved) {
    const r = saved.result;
    const order = Object.keys(r.scores).sort((a, b) => r.scores[b] - r.scores[a]);
    const fits = Object.entries(r.field_fit).sort((a, b) => b[1] - a[1]);
    $("#rs-count").textContent = "Done";
    $("#rs-result").innerHTML = `
      <div class="rs-res">
        <article class="pg-card rs-code">
          <p class="rs-k">Your interest code</p>
          <div class="rs-letters">${[...r.code].map((t) => `<span><b>${t}</b><small>${esc(EP.RIASEC[t])}</small></span>`).join("")}</div>
          <ul class="rs-desc">${[...r.code].map((t) => `<li><b>${esc(types[t]?.name || EP.RIASEC[t])}:</b> ${esc(types[t]?.desc || "")}</li>`).join("")}</ul>
        </article>
        <article class="pg-card rs-bars">
          <h2>Your six interest types</h2>
          <ol>${order.map((t) => `<li class="${r.code.includes(t) ? "is-code" : ""}"><span class="lbl"><b>${t}</b>${esc(EP.RIASEC[t])}</span>
            <span class="fr-bar"><i style="width:${pct(r.scores[t])}%"></i></span><em>${pct(r.scores[t])}</em></li>`).join("")}</ol>
        </article>
        <article class="pg-card rs-fields">
          <h2>Fields that match your interests</h2>
          <p class="muted">From Holland's interest theory. Your field results show this next to the AI model's prediction.</p>
          <ol>${fits.map(([f, v], i) => { const L = EP.RIASEC.fit(v); return `<li><span>${i + 1}. ${esc(EP.field(f).name)}</span><span class="rs-fit ${L.cls}">${L.word}</span></li>`; }).join("")}</ol>
        </article>
      </div>
      <div class="fr-actions">
        <a class="btn btn-mark btn-lg" href="results.html">See my recommended fields <svg class="btn-ic"><use href="#i-arrow"/></svg></a>
        <button class="btn btn-line" id="rs-retake" type="button"><svg class="ic"><use href="#i-retry"/></svg>Retake the test</button>
      </div>`;
    $("#rs-retake").addEventListener("click", () => {
      answers = { ...saved.answers }; EP.store.set("ep_riasec_draft", answers);
      renderTest(); window.scrollTo({ top: 0 });
    });
    show("rs-result");
  }

  async function submit() {
    $("#rs-go").disabled = true;
    try {
      const res = await fetch(`${EP.API}/riasec/score`, { method: "POST",
        headers: EP.auth.headers({ "Content-Type": "application/json" }), body: JSON.stringify({ answers }) });
      if (!res.ok) throw new Error(String(res.status));
      const result = await res.json();
      const saved = { answers: { ...answers }, result, at: new Date().toISOString() };
      EP.store.set("ep_riasec", saved);
      EP.store.del("ep_riasec_draft");
      document.dispatchEvent(new Event("ep:progress")); window.dispatchEvent(new Event("ep:progress"));
      renderResult(saved);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch { show("rs-error"); }
  }

  async function start() {
    if (!EP.store.get("ep_result")?.result) { location.replace("questionnaire.html"); return; }   // profile first
    try {
      const r = await fetch(`${EP.API}/riasec/questions`);
      if (!r.ok) throw new Error(String(r.status));
      ({ items, scale, types } = await r.json());
    } catch { show("rs-error"); return; }
    $("#rs-go").addEventListener("click", submit);
    const saved = EP.store.get("ep_riasec");
    if (saved?.result && !new URLSearchParams(location.search).has("retake")) renderResult(saved);
    else renderTest();
  }
  start();
})();
