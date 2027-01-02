// Edu Path AI - the required after-career survey (backend/research_api.py). Builds our Pakistani dataset.
// EP.survey.require(field): called by field.js when a career result is shown. If this account has not answered yet,
// a form covers the page and cannot be closed until it is sent. Answered once per account (sending again updates).
// If the server can't be reached the result is NOT blocked (the survey asks again next time).

(function () {
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const STAGES = [["school", "In school", "Matric / O Level"], ["college", "In college", "FSc / ICS / I.Com / FA / A Level"],
    ["university", "At university", "Bachelor's or higher"], ["graduate", "Graduated", "Finished my degree / working"]];
  const PROVINCES = ["Punjab", "Sindh", "Khyber Pakhtunkhwa", "Balochistan", "Islamabad", "Gilgit-Baltistan", "Azad Kashmir", "Outside Pakistan"];
  const doneKey = () => `ep_survey_done_${EP.auth.user()?.id || EP.auth.user()?.email || ""}`;

  const scale = (name, low, high) => `
    <div class="sv-scale" role="radiogroup">
      ${[1, 2, 3, 4, 5].map((v) => `<label><input type="radio" name="${name}" value="${v}" required><span>${v}</span></label>`).join("")}
    </div>
    <p class="sv-ends"><span>${esc(low)}</span><span>${esc(high)}</span></p>`;
  const fieldOptions = (extra) => Object.keys(EP.FIELDS).map((k) => `<option value="${esc(k)}">${esc(EP.field(k).name)}</option>`).join("")
    + `<option value="${esc(extra[0])}">${esc(extra[1])}</option>`;

  function open(careerField) {
    const wrap = document.createElement("div");
    wrap.className = "sv-wrap";
    wrap.innerHTML = `
      <form class="sv-card" role="dialog" aria-modal="true" aria-labelledby="sv-title" novalidate>
        <p class="sv-k">One last step · 1 minute</p>
        <h2 id="sv-title">Help us make Edu Path better for Pakistani students</h2>
        <p class="sv-sub">Your answers help us check and improve our recommendations. Please answer to see your result.</p>

        <fieldset><legend>What are you doing right now?</legend>
          <div class="sv-stages">${STAGES.map(([v, t, s]) => `<label><input type="radio" name="stage" value="${v}" required>
            <span><b>${t}</b><small>${s}</small></span></label>`).join("")}</div></fieldset>

        <div class="sv-if" data-for="university graduate" hidden>
          <label class="sv-row">Which field is your degree in?
            <select name="actual_field"><option value="">Choose a field</option>${fieldOptions(["Other", "Other field"])}</select></label>
          <label class="sv-row"><span>Program name <small>(optional)</small></span>
            <input name="program" maxlength="120" placeholder="e.g. BS Computer Science"></label>
          <fieldset><legend>Would you choose this field again?</legend>${scale("satisfaction", "Definitely not", "Definitely yes")}</fieldset>
        </div>
        <div class="sv-if" data-for="school college" hidden>
          <label class="sv-row">Which field do you plan to study?
            <select name="planned_field"><option value="">Choose a field</option>${fieldOptions(["Not decided", "Not decided yet"])}</select></label>
        </div>

        <label class="sv-row"><span>Province <small>(optional)</small></span>
          <select name="province"><option value="">Prefer not to say</option>${PROVINCES.map((p) => `<option>${p}</option>`).join("")}</select></label>

        <fieldset><legend>How right does your field recommendation feel?</legend>${scale("field_rating", "Not right at all", "Exactly right")}</fieldset>
        <fieldset><legend>How useful was your career result?</legend>${scale("career_rating", "Not useful", "Very useful")}</fieldset>

        <fieldset><legend>May we use your answers for research?</legend>
          <div class="sv-consent">
            <label><input type="radio" name="consent" value="yes" required><span>Yes. My answers may be used anonymously (no name or email) to research and improve Edu Path.</span></label>
            <label><input type="radio" name="consent" value="no"><span>No. Only keep them in my account.</span></label>
          </div></fieldset>

        <p class="sv-err" role="alert" hidden></p>
        <button class="btn btn-mark btn-lg" type="submit">Submit and see my result</button>
      </form>`;
    document.body.appendChild(wrap);
    document.body.classList.add("sv-lock");
    const form = wrap.querySelector("form");
    const err = wrap.querySelector(".sv-err");
    const val = (n) => form.elements[n]?.value || "";

    // show the questions that fit the student's stage
    form.addEventListener("change", (e) => {
      err.hidden = true;
      if (e.target.name !== "stage") return;
      wrap.querySelectorAll(".sv-if").forEach((box) => { box.hidden = !box.dataset.for.split(" ").includes(e.target.value); });
    });
    // it can't be closed: Escape does nothing, focus stays inside
    wrap.addEventListener("keydown", (e) => { if (e.key === "Escape") e.preventDefault(); });
    form.querySelector("input")?.focus();

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const stage = val("stage"), inField = stage === "university" || stage === "graduate";
      const miss = !stage ? "Please tell us what you are doing right now."
        : inField && !val("actual_field") ? "Please choose the field of your degree."
        : inField && !val("satisfaction") ? "Please say if you would choose your field again."
        : !inField && !val("planned_field") ? "Please choose the field you plan to study."
        : !val("field_rating") ? "Please rate your field recommendation."
        : !val("career_rating") ? "Please rate your career result."
        : !val("consent") ? "Please answer the research question." : "";
      if (miss) { err.textContent = miss; err.hidden = false; return; }
      const body = {
        stage, province: val("province") || null, career_field: careerField,
        actual_field: inField ? val("actual_field") : null, program: inField ? val("program").trim() || null : null,
        satisfaction: inField ? +val("satisfaction") : null, planned_field: inField ? null : val("planned_field"),
        field_rating: +val("field_rating"), career_rating: +val("career_rating"), consent: val("consent") === "yes",
      };
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true; err.hidden = true;
      try {
        const r = await fetch(`${EP.API}/research/survey`, { method: "POST",
          headers: EP.auth.headers({ "Content-Type": "application/json" }), body: JSON.stringify(body) });
        if (!r.ok) {
          const d = await r.json().catch(() => ({}));
          throw new Error(typeof d.detail === "string" ? d.detail : "Could not send. Please try again.");
        }
        try { localStorage.setItem(doneKey(), "1"); } catch { /* ignore */ }
        wrap.remove();
        document.body.classList.remove("sv-lock");
      } catch (ex) {
        err.textContent = ex.message || "Could not send. Please try again."; err.hidden = false; btn.disabled = false;
      }
    });
  }

  async function require(careerField) {
    if (!EP.auth.token() || document.querySelector(".sv-wrap")) return;
    try { if (localStorage.getItem(doneKey())) return; } catch { /* ignore */ }
    try {
      const r = await fetch(`${EP.API}/research/status`, { headers: EP.auth.headers() });
      if (!r.ok) return;                       // server problem: don't block the result
      if ((await r.json()).done) { try { localStorage.setItem(doneKey(), "1"); } catch { /* ignore */ } return; }
    } catch { return; }
    open(careerField);
  }

  EP.survey = { require };
})();
