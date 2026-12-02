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
  const wrap = document.createElement("div");
  wrap.className = "acct";
  wrap.innerHTML = `
    <button class="avatar avatar-initials acct-btn" type="button" aria-haspopup="menu" aria-expanded="false"
      aria-label="Account menu (${esc(name)})">${esc(ini)}</button>
    <div class="acct-menu" role="menu" hidden>
      <div class="acct-who"><b>${esc(name)}</b><small>${esc(user.email)}</small></div>
      <a role="menuitem" class="acct-home" href="index.html">${ic('<path d="M3 11 12 4l9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>')}Home</a>
      <a role="menuitem" href="dashboard.html">${ic('<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>')}Dashboard</a>
      <button role="menuitem" type="button" class="acct-out">${ic('<path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 8l-4 4 4 4M6 12h10"/>')}Log out</button>
    </div>`;
  const btn = wrap.querySelector(".acct-btn"), menu = wrap.querySelector(".acct-menu");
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
// App pages (<body data-auth="required">: profile, questions, fields, careers, programs, skill gap, history)
// hide the site header and keep only the profile icon (class app-mode, styles in dark-app.css).
(function account() {
  const nav = document.querySelector(".nav");
  if (!nav || !window.EP?.auth) return;
  const user = EP.auth.user();
  let av = nav.querySelector("[data-initials]");
  const here = location.pathname.split("/").pop() || "index.html";
  if (user) {
    const menu = accountMenu(user);
    if (av) av.replaceWith(menu);
    else nav.insertBefore(menu, nav.querySelector(".nav-toggle"));
    av = menu;
    if (document.body.dataset.auth === "required") document.body.classList.add("app-mode");
  }
  // "Get Started": guests sign up first, signed-in students go straight to the questionnaire
  document.querySelectorAll("[data-get-started]").forEach((a) => {
    a.href = user ? "questionnaire.html" : "signup.html?next=questionnaire.html";
  });
  if (!user) {
    const login = document.createElement("a");
    login.className = "btn btn-outline btn-sm nav-login";
    login.href = `login.html?next=${encodeURIComponent(here + location.search + location.hash)}`;
    login.textContent = "Log in";
    if (av) av.replaceWith(login);
    else nav.insertBefore(login, nav.querySelector(".nav-cta") || nav.querySelector(".nav-toggle"));
  }
})();

// Scroll reveal: .rv elements fade/slide in once (CSS in styles.css), and progress bars fill when visible
const reveal = (el) => {
  if (el.matches(".bar-fill[data-value]")) { el.style.width = `${el.dataset.value}%`; return; }
  el.classList.add("in");
  const delay = parseFloat(getComputedStyle(el).getPropertyValue("--d")) || 0;
  setTimeout(() => el.classList.add("done"), 800 + delay * 1000);
};
const toReveal = document.querySelectorAll(".rv, .bar-fill[data-value]");
if ("IntersectionObserver" in window) {
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) { reveal(e.target); io.unobserve(e.target); } });
  }, { threshold: 0.15, rootMargin: "0px 0px -40px 0px" });
  toReveal.forEach((el) => io.observe(el));
} else {
  toReveal.forEach(reveal);
}
