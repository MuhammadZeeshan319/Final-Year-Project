// Edu Path AI - landing page: field cards built from EP.FIELDS (content.js), the same seven fields the model ranks.
(function fieldCards() {
  const grid = document.getElementById("field-grid");
  if (!grid || !window.EP?.FIELDS) return;
  const icons = {
    "Medical & Health": "f-med", "Engineering & Tech": "f-eng", "CS & IT": "f-cs", "Business": "f-bus",
    "Natural Sciences": "f-sci", "Social Sci/Law/Psych": "f-soc", "Education/Humanities/Arts": "f-art",
  };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const cards = Object.entries(EP.FIELDS).map(([key, f]) => `
    <a class="field-card" href="field.html#${encodeURIComponent(key)}">
      <span class="field-ic"><svg class="ic"><use href="#${icons[key] || "i-cap"}"/></svg></span>
      <h3>${esc(f.name)}</h3>
      <p>${esc(f.desc)}</p>
      <span class="card-foot"><span class="field-link">Explore field <svg class="ic-s"><use href="#i-arrow"/></svg></span>
        <span class="go" aria-hidden="true"><svg><use href="#i-arrow"/></svg></span></span>
    </a>`).join("");
  grid.insertAdjacentHTML("afterbegin", cards);
})();

// Universities page: a student who already has a field result goes straight to it
if (document.getElementById("u-field") && EP.auth.user() && EP.store.get("ep_result")?.result) {
  document.getElementById("u-field").href = "results.html";
}

// main.js adds the guest "Log in" link; match this page's button casing
document.querySelectorAll(".nav-login").forEach((a) => { a.textContent = "Log In"; });

// Hero path: draw each connector from the middle of a box's right side to the middle of the next box's left side
(function pathLines() {
  const wrap = document.querySelector(".path");
  const svg = wrap?.querySelector(".path-lines");
  if (!svg) return;
  const line = svg.querySelector("path");
  const draw = () => {
    if (getComputedStyle(svg).display === "none") return;
    const box = wrap.getBoundingClientRect();
    svg.setAttribute("viewBox", `0 0 ${box.width} ${box.height}`);
    const pts = [...wrap.querySelectorAll(".pn")].map((n) => {
      const r = n.getBoundingClientRect();
      return { l: r.left - box.left, r: r.right - box.left, y: r.top - box.top + r.height / 2 };
    });
    let d = "";
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], x1 = a.r, x2 = b.l, mid = (x1 + x2) / 2;
      d += `M${x1} ${a.y} C${mid} ${a.y} ${mid} ${b.y} ${x2} ${b.y} `;
    }
    line.setAttribute("d", d.trim());
  };
  draw();
  addEventListener("resize", draw);
  document.fonts?.ready.then(draw);
})();
