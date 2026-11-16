// Edu Path AI - feature sidebar (dashboard + skill gap pages).
// Lists every feature module from the project proposal / presentation; built ones link, the rest are
// marked "Next semester" or "Coming soon". Render target: <aside id="side"></aside>.
(function () {
  const side = document.getElementById("side");
  if (!side) return;
  const saved = EP.store.get("ep_result");
  const top = saved?.result?.top_fields?.[0]?.field;
  const fieldLink = (section) => top ? `fields.html${section ? `?section=${section}` : ""}#${encodeURIComponent(top)}` : "fields.html";
  const page = location.pathname.split("/").pop() || "index.html";
  const careerField = EP.store.get("ep_career")?.field || top;
  const progLink = () => careerField ? `programs.html#${encodeURIComponent(careerField)}` : "programs.html";

  const I = {
    home: '<path d="M3 11 12 4l9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
    chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12z"/>',
    book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
    check: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="m8.5 12.5 2.5 2.5 4.5-5"/>',
    chart: '<path d="M3 3v18h18"/><path d="M7 16v-3M11 16v-6M15 16v-4M19 16V8"/>',
    bulb: '<path d="M9 18h6M10 22h4"/><path d="M12 2a7 7 0 0 0-4 12.7V17h8v-2.3A7 7 0 0 0 12 2z"/>',
    compass: '<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5z"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
    bank: '<path d="M3 22h18M6 18v-7M10 18v-7M14 18v-7M18 18v-7M12 2l9 5H3z"/>',
    rank: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/>',
    cols: '<rect x="3" y="4" width="7" height="16" rx="2"/><rect x="14" y="4" width="7" height="16" rx="2"/>',
    female: '<circle cx="12" cy="9" r="5"/><path d="M12 14v7M9 18h6"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  };
  const groups = [
    { title: null, items: [
      { label: "Dashboard", icon: "home", href: "dashboard.html" },
    ] },
    { title: "Your path", items: [
      { label: "Student Profile", icon: "user", href: "questionnaire.html", hint: "Edit your answers" },
      { label: "Field Recommendation", icon: "target", href: "results.html" },
      { label: "Adaptive Career Questions", icon: "chat", href: fieldLink("career") },
      { label: "Program Recommendation", icon: "book", href: progLink() },
      { label: "Eligibility Checker", icon: "check", href: progLink(), hint: "Marks & group check is part of Program Recommendation", noActive: true },
      { label: "Skill Gap Analysis", icon: "chart", href: "skill-gap.html" },
      { label: "Explainable AI", icon: "bulb", href: "how-it-works.html" },
      { label: "Explore Fields", icon: "compass", href: "fields.html" },
    ] },
    { title: "Coming next", items: [
      { label: "Voice Input", icon: "mic", soon: "Coming soon" },
      { label: "University Recommendation", icon: "bank", soon: "Next semester" },
      { label: "University Ranking (TOPSIS)", icon: "rank", soon: "Next semester" },
      { label: "University Comparison", icon: "cols", soon: "Next semester" },
      { label: "Women-only Universities", icon: "female", soon: "Next semester" },
      { label: "Data Freshness", icon: "clock", soon: "Next semester" },
    ] },
  ];
  const svg = (k) => `<svg viewBox="0 0 24 24">${I[k]}</svg>`;
  side.innerHTML = groups.map((g) => `
    ${g.title ? `<p class="side-group">${g.title}</p>` : ""}
    ${g.items.map((it) => {
      if (it.soon) return `<span class="side-link disabled" title="${it.soon}">${svg(it.icon)}<span>${it.label}</span><em>${it.soon}</em></span>`;
      const active = !it.noActive && it.href.split(/[?#]/)[0] === page && page !== "fields.html";
      return `<a class="side-link ${active ? "active" : ""}" href="${it.href}" ${active ? 'aria-current="page"' : ""}
        ${it.hint ? `title="${it.hint}"` : ""}>${svg(it.icon)}<span>${it.label}</span></a>`;
    }).join("")}`).join("") + (EP.auth.user() ? `<button class="side-link side-logout" id="side-logout">
      <svg viewBox="0 0 24 24"><path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 8l-4 4 4 4M6 12h10"/></svg><span>Log out</span></button>` : "");
  document.getElementById("side-logout")?.addEventListener("click", async () => {
    await EP.auth.logout(); location.href = "index.html";
  });
})();
