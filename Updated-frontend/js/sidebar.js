// Edu Path AI - the left menu of every app page (dashboard, profile, field results, career, programs, skill gap,
// history). Render target: <nav id="side"> (dashboard) or <aside id="side" class="dash-side"> (other app pages).
// Same items and look everywhere. On phones the page frame (js/app-shell.js) slides it in.
(function () {
  const side = document.getElementById("side");
  if (!side) return;
  const I = {
    home: '<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    layers: '<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
    brief: '<path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/>',
    cap: '<path d="M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z"/><path d="M22 10v6"/><path d="M6 12.5V16a6 3 0 0 0 12 0v-3.5"/>',
    heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
    chart: '<path d="M13 17V9"/><path d="M18 17V5"/><path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M8 17v-3"/>',
    clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    bank: '<line x1="3" x2="21" y1="22" y2="22"/><line x1="6" x2="6" y1="18" y2="11"/><line x1="10" x2="10" y1="18" y2="11"/><line x1="14" x2="14" y1="18" y2="11"/><line x1="18" x2="18" y1="18" y2="11"/><polygon points="12 2 20 7 4 7"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/>',
    menu: '<line x1="4" x2="20" y1="12" y2="12"/><line x1="4" x2="20" y1="6" y2="6"/><line x1="4" x2="20" y1="18" y2="18"/>',
    chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M13 8H7"/><path d="M17 12H7"/>',
    gear: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  };
  const svg = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[k]}</svg>`;

  function render() {
    const top = EP.store.get("ep_result")?.result?.top_fields?.[0]?.field;
    const fieldLink = top ? `field.html#${encodeURIComponent(top)}` : "fields.html";
    const page = location.pathname.split("/").pop() || "index.html";
    const items = [
      { label: "Dashboard", icon: "home", href: "dashboard.html" },
      { label: "Interest Test", icon: "heart", href: "interests.html" },
      { label: "Field Recommendation", icon: "layers", href: "results.html" },
      { label: "Career Recommendation", icon: "brief", href: fieldLink },
      { label: "Program Recommendation", icon: "cap", href: "programs.html", tag: "Coming soon" },
      { label: "Skill Gap Analysis", icon: "chart", href: "skill-gap.html", tag: "Coming soon" },
      { label: "History", icon: "clock", href: "history.html", hint: "Every field, career and program you got" },
      { sep: true },
      { label: "University", icon: "bank", soon: "Coming soon" },
    ];
    const isActive = (href) => href.split(/[?#]/)[0] === page;
        const link = (it) => {
      if (it.sep) return '<hr class="side-sep">';
      if (it.soon) return `<span class="side-link disabled" title="${it.soon}">${svg(it.icon)}<span>${it.label}</span><em>${it.soon}</em></span>`;
      const on = isActive(it.href);
      return `<a class="side-link ${on ? "active" : ""}" href="${it.href}" ${on ? 'aria-current="page"' : ""}
        ${it.hint ? `title="${it.hint}"` : ""}>${svg(it.icon)}${it.tag
          ? `<span class="side-txt"><span>${it.label}</span><em>${it.tag}</em></span>`   // tag sits under the label so it fits
          : `<span>${it.label}</span>`}</a>`;
    };
    // Settings and Log out sit at the bottom of the menu
    const bottom = EP.auth.user()
      ? `<div class="side-bottom">${link({ label: "Help & Feedback", icon: "chat", href: "feedback.html" })}
         ${link({ label: "Settings", icon: "gear", href: "settings.html" })}
         <button class="side-link side-logout" id="side-logout">${svg("logout")}<span>Log out</span></button></div>` : "";
    side.innerHTML = items.map(link).join("") + bottom;
    document.getElementById("side-logout")?.addEventListener("click", async () => {
      await EP.auth.logout(); location.replace("index.html");
    });
  }
  render();
  window.addEventListener("hashchange", render);  // field.html / programs.html switch field without reloading
})();
