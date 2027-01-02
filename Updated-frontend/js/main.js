// Edu Path AI - landing page behaviour

// Mobile menu
const nav = document.querySelector(".nav");
const toggle = document.getElementById("nav-toggle");
toggle?.addEventListener("click", () => {
  const open = nav.classList.toggle("open");
  toggle.setAttribute("aria-expanded", String(open));
  toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  toggle.querySelector("use").setAttribute("href", open ? "#i-close" : "#i-menu");
});

// Profile icon -> small menu: Home, Dashboard, Log out
function accountMenu(user) {
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const name = EP.auth.displayName(user);
  const ini = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0].toUpperCase()).join("") || "?";
  const ic = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  // the uploaded profile photo (Settings), or the initials when there is none
  const face = (u) => /^data:image\/(png|jpeg|webp);base64,/.test(u.avatar || "") ? `<img src="${u.avatar}" alt="">` : esc(ini);
  const wrap = document.createElement("div");
  wrap.className = "acct";
  wrap.innerHTML = `
    <button class="avatar avatar-initials acct-btn" type="button" aria-haspopup="menu" aria-expanded="false"
      aria-label="Account menu (${esc(name)})">${face(user)}</button>
    <div class="acct-menu" role="menu" hidden>
      <div class="acct-who"><b>${esc(name)}</b><small>${esc(user.email)}</small></div>
      <a role="menuitem" class="acct-home" href="index.html">${ic('<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>')}Home</a>
      <a role="menuitem" href="dashboard.html">${ic('<rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/>')}Dashboard</a>
      <button role="menuitem" type="button" class="acct-out">${ic('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/>')}Log out</button>
    </div>`;
  const btn = wrap.querySelector(".acct-btn"), menu = wrap.querySelector(".acct-menu");
  document.addEventListener("ep:user", (e) => { btn.innerHTML = face(e.detail); });  // photo changed in Settings
  const setOpen = (open) => { menu.hidden = !open; btn.setAttribute("aria-expanded", String(open)); };
  btn.addEventListener("click", () => { setOpen(menu.hidden); if (!menu.hidden) menu.querySelector("[role=menuitem]").focus(); });
  document.addEventListener("click", (e) => { if (!wrap.contains(e.target)) setOpen(false); });
  wrap.addEventListener("keydown", (e) => {
    const items = [...menu.querySelectorAll("[role=menuitem]")], i = items.indexOf(document.activeElement);
    if (e.key === "Escape") { setOpen(false); btn.focus(); }
    else if (!menu.hidden && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault(); items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus();
    }
  });
  wrap.querySelector(".acct-out").addEventListener("click", async () => { await EP.auth.logout(); location.replace("index.html"); });
  return wrap;
}

// Navbar account: profile icon with its menu when logged in, "Log in" button when not.
(function account() {
  const nav = document.querySelector(".nav");
  if (!nav || !window.EP?.auth) return;
  const user = EP.auth.user();
  let av = nav.querySelector("[data-initials]");
  if (user) {
    const menu = accountMenu(user);
    if (av) av.replaceWith(menu);
    else nav.insertBefore(menu, nav.querySelector(".nav-toggle"));
    av = menu;
  }
  // "Get Started": guests sign up first, signed-in students go straight to the questionnaire
  document.querySelectorAll("[data-get-started]").forEach((a) => {
    a.href = user ? "questionnaire.html" : "?auth=signup&next=questionnaire.html";
  });
  if (!user) {
    const login = document.createElement("a");
    login.className = "btn btn-outline btn-sm nav-login";
    login.href = "?auth=login";   // opens the log-in pop-up on this page (js/auth-modal.js)
    login.textContent = "Log in";
    if (av) av.replaceWith(login);
    else nav.insertBefore(login, nav.querySelector(".nav-cta") || nav.querySelector(".nav-toggle"));
  }
})();

// Log in / sign up pop-up (replaces login.html and signup.html) on every page with the site header
if (window.EP?.auth && !document.querySelector('script[src="js/auth-modal.js"]')) {
  const am = document.createElement("script");
  am.src = "js/auth-modal.js";
  document.body.appendChild(am);
}
