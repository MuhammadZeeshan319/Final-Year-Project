// Edu Path AI - the left menu of every app page (dashboard, profile, field results, career, programs, skill gap,
// history). Render target: <nav id="side"> (dashboard) or <aside id="side" class="dash-side"> (other app pages).
// Same items and look everywhere; it scrolls with the page. On phones/tablets the app pages fold it into a
// "Menu" button (the dashboard has its own slide-in menu).
(function () {
  const side = document.getElementById("side");
  if (!side) return;
  const onDashboard = side.classList.contains("db-nav");
  const I = {
    home: '<path d="M3 11 12 4l9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
    brief: '<rect x="3" y="7" width="18" height="13" rx="2.5"/><path d="M16 7V5.5A1.5 1.5 0 0 0 14.5 4h-5A1.5 1.5 0 0 0 8 5.5V7M3 12.5h18"/>',
    cap: '<path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/>',
    chart: '<path d="M3 3v18h18"/><path d="M7 16v-3M11 16v-6M15 16v-4M19 16V8"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    bank: '<path d="M3 22h18M6 18v-7M10 18v-7M14 18v-7M18 18v-7M12 2l9 5H3z"/>',
    logout: '<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 8l-4 4 4 4M6 12h10"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  };
  const svg = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[k]}</svg>`;

  function render() {
    const top = EP.store.get("ep_result")?.result?.top_fields?.[0]?.field;
    const careerField = EP.store.get("ep_career")?.field || top;
    const fieldLink = top ? `fields.html#${encodeURIComponent(top)}` : "fields.html";
    const progLink = careerField ? `programs.html#${encodeURIComponent(careerField)}` : "programs.html";
    const page = location.pathname.split("/").pop() || "index.html";
    const items = [
      { label: "Dashboard", icon: "home", href: "dashboard.html" },
      { label: "Field Recommendation", icon: "layers", href: "results.html" },
      { label: "Career Recommendation", icon: "brief", href: fieldLink },
      { label: "Program Recommendation", icon: "cap", href: progLink },
      { label: "Skill Gap Analysis", icon: "chart", href: "skill-gap.html" },
      { label: "History", icon: "clock", href: "history.html", hint: "Every field, career and program you got" },
      { sep: true },
      { label: "University", icon: "bank", soon: "Coming soon" },
    ];
    // fields.html is the Career page only with a field (#...); without one it is the public Explore Fields page
    const isActive = (href) => href.split(/[?#]/)[0] === page && (page !== "fields.html" || !!location.hash.slice(1));
    const current = items.find((it) => it.href && isActive(it.href));
    const links = items.map((it) => {
      if (it.sep) return '<hr class="side-sep">';
      if (it.soon) return `<span class="side-link disabled" title="${it.soon}">${svg(it.icon)}<span>${it.label}</span><em>${it.soon}</em></span>`;
      const on = isActive(it.href);
      return `<a class="side-link ${on ? "active" : ""}" href="${it.href}" ${on ? 'aria-current="page"' : ""}
        ${it.hint ? `title="${it.hint}"` : ""}>${svg(it.icon)}<span>${it.label}</span></a>`;
    }).join("") + (EP.auth.user() ? `<button class="side-link side-logout" id="side-logout">${svg("logout")}<span>Log out</span></button>` : "");
    const open = side.classList.contains("open");
    side.innerHTML = onDashboard ? links
      : `<a class="side-brand" href="index.html" aria-label="Edu Path AI home"><img src="images/logo-mark.svg" alt=""><span>Edu Path <b>AI</b></span></a>
         <button type="button" class="side-fold" aria-expanded="${open}" aria-controls="side">${svg("menu")}<span>Menu</span><em>${current ? current.label : ""}</em></button>
         ${links}`;
    side.querySelector(".side-fold")?.addEventListener("click", (e) => {
      const isOpen = side.classList.toggle("open");
      e.currentTarget.setAttribute("aria-expanded", String(isOpen));
    });
    document.getElementById("side-logout")?.addEventListener("click", async () => {
      await EP.auth.logout(); location.replace("index.html");
    });
  }
  render();
  window.addEventListener("hashchange", render);  // fields.html / programs.html switch field without reloading
})();
