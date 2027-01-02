// Edu Path AI - journey bar: Profile -> Interests -> Field -> Career -> Program (the app's real order; programs need a career).
// Render target: <nav id="jbar" class="jbar" data-stage="profile|interests|field|career|program"></nav>.
// States come only from saved data: ep_result (profile + fields), ep_career (career, and its programs once recommended).
(function () {
  const bar = document.getElementById("jbar");
  if (!bar) return;
  function render() {
  const result = EP.store.get("ep_result");
  const career = EP.store.get("ep_career");
  const interests = EP.store.get("ep_riasec");
  const top = result?.result?.top_fields?.[0]?.field;
  // on a field page the field in the URL is the one in use
  const hashField = decodeURIComponent(location.hash.slice(1)) || null;
  const field = (bar.dataset.stage === "career" || bar.dataset.stage === "program") && hashField ? hashField : (career?.field || top);
  const enc = (f) => encodeURIComponent(f);
  const steps = [
    { id: "profile", label: "Profile", href: result ? "profile.html" : "questionnaire.html", done: !!result?.result },
    { id: "interests", label: "Interests", href: "interests.html", done: !!interests?.result, needs: "profile" },
    { id: "field", label: "Field", href: "results.html", done: !!result?.result, needs: "profile" },
    { id: "career", label: "Career", href: field ? `field.html#${enc(field)}` : "fields.html", done: !!career?.career && (!field || career.field === field), needs: "field" },
    // done only when programs were recommended for the CURRENT career (an old shortlist does not count)
    { id: "program", label: "Program", href: "programs.html", done: false, soon: true },   // coming soon
  ];
  const at = Math.max(0, steps.findIndex((s) => s.id === bar.dataset.stage));
  const ready = (s) => !s.needs || steps.find((x) => x.id === s.needs).done;
  const check = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
  const arrowL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg>';
  const arrowR = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>';

  bar.setAttribute("aria-label", "Your journey");
  bar.innerHTML = `<ol class="jb-steps">${steps.map((s, i) => {
    const state = i === at ? "current" : s.done ? "done" : "todo";
    const inner = `<span class="jb-dot">${s.done && i !== at ? check : i + 1}</span><span class="lbl">${s.label}</span>`;
    const link = i !== at && ready(s) && !s.soon ? `<a class="jb-step" href="${s.href}">${inner}</a>` : `<span class="jb-step" ${i === at ? 'aria-current="step"' : ""}>${inner}</span>`;
    return `<li class="${state}">${link}${i < steps.length - 1 ? '<span class="jb-line"><i></i></span>' : ""}</li>`;
  }).join("")}</ol>
  <div class="jb-nav">
    ${at > 0 ? `<a class="btn btn-ghost" href="${steps[at - 1].href}">${arrowL}${steps[at - 1].label}</a>` : ""}
    ${at < steps.length - 1 ? (steps[at + 1].soon
      ? `<span class="btn btn-primary" aria-disabled="true">${steps[at + 1].label}: Coming soon</span>`
      : `<a class="btn btn-primary" href="${steps[at + 1].href}" ${steps[at].done ? "" : 'aria-disabled="true" title="Finish this step first"'}>Next: ${steps[at + 1].label} ${arrowR}</a>`) : ""}
  </div>`;
  }
  render();
  window.addEventListener("hashchange", render);   // field.html / programs.html switch field without reloading
  window.addEventListener("ep:progress", render);  // a stage was just completed on this page
})();
