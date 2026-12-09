// Edu Path AI - Explore Fields (fields.html): every field with its careers and degree programs.
// Fields come from EP.FIELDS (content.js); careers and programs from GET /fields (the same lists the career step uses).
// A field's "Find my career" opens field.html#<field>, which handles log in / questionnaire / saved result.
if (location.hash.length > 1 && !/^#(all-fields|f-)/.test(location.hash)) location.replace("field.html" + location.hash);

(function () {
  const grid = document.getElementById("xc-grid");
  if (!grid || !window.EP?.FIELDS) return;
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const SHOW = 4;   // careers shown before "+N"
  const meta = {
    "Medical & Health": ["f-med", "med"], "Engineering & Tech": ["f-eng", "eng"], "CS & IT": ["f-cs", "cs"],
    "Business": ["f-bus", "bus"], "Natural Sciences": ["f-sci", "sci"],
    "Social Sci/Law/Psych": ["f-soc", "soc"], "Education/Humanities/Arts": ["f-art", "art"],
  };

  // the visitor's own field result, if they took the questionnaire
  const result = EP.store.get("ep_result")?.result;
  const top = result?.top_fields?.[0]?.field;
  const fit = (k) => result?.all_fields?.[k];

  const data = {};   // field -> { careers, programs } once the server answers
  let term = "";
  const opened = new Set();   // fields whose full career list is shown

  function card(key, f) {
    const [icon, slug] = meta[key] || ["i-cap", key];
    const d = data[key], p = fit(key);
    const careers = d?.careers || [];
    const hits = term ? careers.filter((c) => c.toLowerCase().includes(term)) : [];
    const open = opened.has(key) || hits.length > 0;
    const shown = open ? careers : careers.slice(0, SHOW);
    const chips = shown.map((c) => `<li class="chip ${hits.includes(c) ? "hit" : ""}">${esc(c)}</li>`).join("");
    const more = careers.length > SHOW
      ? `<button type="button" class="chip more" aria-expanded="${open}">${open ? "Show less" : `+${careers.length - SHOW} more`}</button>` : "";
    return `<article class="xc ${key === top ? "is-top" : ""} ${open ? "open" : ""}" id="f-${slug}" data-key="${esc(key)}">
      <div class="xc-top">
        <span class="field-ic"><svg class="ic"><use href="#${icon}"/></svg></span>
        ${key === top ? '<span class="xc-badge">Your top match</span>' : ""}
        ${p != null ? `<span class="xc-fit" title="From your field questionnaire">${Math.round(p * 100)}% fit</span>` : ""}
      </div>
      <h3>${esc(f.name)}</h3>
      <p class="xc-desc">${esc(f.desc)}</p>
      ${d ? `<p class="xc-label">Careers</p><ul class="chips">${chips}</ul>${more}
        <p class="xc-meta"><svg class="ic"><use href="#i-book"/></svg>${d.programs.length} degree programs in Pakistan</p>`
        : `<p class="xc-label xc-wait">Loading careers…</p>`}
      <a class="xc-go" href="field.html#${encodeURIComponent(key)}">Find my career <svg class="ic-s"><use href="#i-arrow"/></svg></a>
    </article>`;
  }

  const ask = `<article class="xc xc-ask">
      <svg class="ask-cap" aria-hidden="true"><use href="#i-cap"/></svg>
      <h3>Not sure which field?</h3>
      <p>Answer 12 questions and we rank all seven fields for you, with the reasons.</p>
      <a class="btn btn-mark" href="?auth=signup&next=questionnaire.html" data-get-started>Find My Path <svg class="btn-ic"><use href="#i-arrow"/></svg></a>
    </article>`;

  function matches(key, f) {
    if (!term) return true;
    const hay = [f.name, f.desc, key, ...(data[key]?.careers || []), ...(data[key]?.programs || [])].join(" ").toLowerCase();
    return hay.includes(term);
  }

  function render() {
    const list = Object.entries(EP.FIELDS).filter(([k, f]) => matches(k, f));
    grid.innerHTML = list.map(([k, f]) => card(k, f)).join("") + (term ? "" : ask);
    // main.js set the Find My Path links before these cards existed
    const gs = document.querySelector(".nav-cta[data-get-started]");
    grid.querySelectorAll("[data-get-started]").forEach((a) => { if (gs) a.href = gs.href; });
    const empty = document.getElementById("xc-empty");
    empty.hidden = list.length > 0;
    empty.querySelector("span").textContent = term;
    document.getElementById("xc-count").textContent = term
      ? `${list.length} of 7 fields match “${term}”` : "All 7 fields";
  }

  // "+N more" / "Show less"
  grid.addEventListener("click", (e) => {
    const b = e.target.closest(".chip.more");
    if (!b) return;
    const key = b.closest(".xc").dataset.key;
    opened.has(key) ? opened.delete(key) : opened.add(key);
    b.closest(".xc").outerHTML = card(key, EP.FIELDS[key]);
    grid.querySelector(`[data-key="${CSS.escape(key)}"] .chip.more`)?.focus();
  });

  // search
  const input = document.getElementById("search");
  input.addEventListener("input", () => { term = input.value.trim().toLowerCase(); render(); });
  document.getElementById("xf-search").addEventListener("submit", (e) => {
    e.preventDefault();
    document.getElementById("all-fields").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  });
  document.getElementById("xc-clear").addEventListener("click", () => { input.value = ""; term = ""; render(); input.focus(); });

  render();
  fetch(`${EP.API}/fields`).then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then((rows) => {
    rows.forEach((r) => { data[r.field] = { careers: r.careers || [], programs: r.programs || [] }; });
    render();
    if (location.hash.startsWith("#f-")) document.querySelector(location.hash)?.scrollIntoView();
  }).catch(() => {
    grid.querySelectorAll(".xc-wait").forEach((p) => { p.textContent = "Careers could not be loaded right now."; });
  });
})();
