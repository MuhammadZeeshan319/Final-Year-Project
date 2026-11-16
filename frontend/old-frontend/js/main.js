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

// Navbar account: initials (-> dashboard) when logged in, "Log in" button when not
(function account() {
  const nav = document.querySelector(".nav");
  if (!nav || !window.EP?.auth) return;
  const user = EP.auth.user();
  let av = nav.querySelector("[data-initials]");
  const here = location.pathname.split("/").pop() || "index.html";
  if (user) {
    const ini = EP.auth.displayName(user).trim().split(/\s+/).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
    if (!av) {
      av = document.createElement("a");
      av.className = "avatar avatar-initials";
      nav.insertBefore(av, nav.querySelector(".nav-toggle"));
    }
    av.textContent = ini; av.href = "dashboard.html"; av.title = `${EP.auth.displayName(user)} - my dashboard`;
    av.setAttribute("aria-label", `${EP.auth.displayName(user)}: my dashboard`);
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

// Hero image: show a placeholder until images/hero-students.png is added
const heroImg = document.getElementById("hero-img");
const markMissing = () => heroImg.closest(".hero-figure").classList.add("no-img");
if (heroImg) {
  heroImg.addEventListener("error", markMissing);
  if (heroImg.complete && heroImg.naturalWidth === 0) markMissing();
}

// Animate progress bars when they come into view
const bars = document.querySelectorAll(".bar-fill[data-value]");
const fill = (el) => { el.style.width = `${el.dataset.value}%`; };
if ("IntersectionObserver" in window) {
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) { fill(e.target); io.unobserve(e.target); } });
  }, { threshold: 0.3 });
  bars.forEach((b) => io.observe(b));
} else {
  bars.forEach(fill);
}
