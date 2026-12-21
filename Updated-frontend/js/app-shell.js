// Edu Path AI - shared frame of the new app pages (dashboard.html, results.html):
// account name/initials, the account menu, the slide-in left menu on phones, and log out.
(function () {
  const $ = (s) => document.querySelector(s);
  // name, email and picture in the top bar; drawn again when Settings saves a new name or photo
  function paintUser(user) {
    if (!user) return;
    const name = EP.auth.displayName(user);
    $("#db-name") && ($("#db-name").textContent = name);
    $("#db-first") && ($("#db-first").textContent = name.split(/\s+/)[0]);
    $("#db-email") && ($("#db-email").textContent = user.email);
    const av = $("#db-av");
    if (av) {
      if (/^data:image\/(png|jpeg|webp);base64,/.test(user.avatar || "")) {
        av.textContent = "";
        const img = document.createElement("img");
        img.src = user.avatar; img.alt = "";
        av.appendChild(img);
      } else {
        av.textContent = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0].toUpperCase()).join("");
      }
    }
  }
  paintUser(EP.auth.user());
  document.addEventListener("ep:user", (e) => paintUser(e.detail));

  const menuBtn = $("#db-user-btn"), menu = $("#db-menu");
  const sideEl = $("#db-side"), scrim = $("#db-scrim"), sideBtn = $("#db-menu-btn");
  function closeMenu() { if (menu && !menu.hidden) { menu.hidden = true; menuBtn.setAttribute("aria-expanded", "false"); } }
  function closeSide() { sideEl?.classList.remove("open"); if (scrim) scrim.hidden = true; sideBtn?.setAttribute("aria-expanded", "false"); }

  menuBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    const open = menu.hidden;
    menu.hidden = !open; menuBtn.setAttribute("aria-expanded", String(open));
  });
  document.addEventListener("click", (e) => { if (menu && !menu.contains(e.target)) closeMenu(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeMenu(); closeSide(); } });
  sideBtn?.addEventListener("click", () => { sideEl.classList.add("open"); scrim.hidden = false; sideBtn.setAttribute("aria-expanded", "true"); });
  scrim?.addEventListener("click", closeSide);
  document.querySelectorAll("[data-reload]").forEach((b) => b.addEventListener("click", () => location.reload()));
  $("#db-logout")?.addEventListener("click", async () => { await EP.auth.logout(); location.href = "index.html"; });
})();
