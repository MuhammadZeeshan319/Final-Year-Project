// Edu Path AI - themed, animated dropdown for <select class="ep-select">.
// The real <select> stays in the page (hidden) and keeps the value, so existing code that reads or sets
// select.value and listens for "change" keeps working. After setting .value from code, dispatch "ep:sync"
// on the select so the button label updates. Keyboard: arrows, Home/End, Enter, Escape, type to filter.
(function () {
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  let uid = 0;

  function enhance(sel) {
    if (sel.dataset.fancy) return;
    sel.dataset.fancy = "1";
    const id = `fs-${++uid}`;
    const wrap = document.createElement("div");
    wrap.className = "fs";
    wrap.innerHTML = `
      <button type="button" class="fs-btn" aria-haspopup="listbox" aria-expanded="false" aria-controls="${id}">
        <span class="fs-value"></span>
        <svg class="fs-caret" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
      </button>
      <div class="fs-panel" hidden>
        <div class="fs-search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
          <input type="text" placeholder="Search…" aria-label="Search options" autocomplete="off"></div>
        <ul class="fs-list" role="listbox" id="${id}" tabindex="-1"></ul>
      </div>`;
    sel.after(wrap);
    sel.classList.add("fs-native");
    sel.tabIndex = -1;
    sel.setAttribute("aria-hidden", "true");
    const label = sel.getAttribute("aria-label");
    const btn = wrap.querySelector(".fs-btn"), panel = wrap.querySelector(".fs-panel");
    const list = wrap.querySelector(".fs-list"), search = wrap.querySelector("input"), value = wrap.querySelector(".fs-value");
    if (label) { btn.setAttribute("aria-label", label); list.setAttribute("aria-label", label); }
    let active = -1, closing = null;

    const paintValue = () => { value.textContent = sel.selectedOptions[0]?.textContent || "Choose…"; };
    const items = () => [...list.querySelectorAll(".fs-opt:not([hidden])")];

    function build(filter = "") {
      const q = filter.trim().toLowerCase();
      const parts = [];
      [...sel.children].forEach((node) => {
        const opts = node.tagName === "OPTGROUP" ? [...node.children] : [node];
        const shown = opts.filter((o) => !q || o.textContent.toLowerCase().includes(q) || (node.label || "").toLowerCase().includes(q));
        if (!shown.length) return;
        if (node.tagName === "OPTGROUP") parts.push(`<li class="fs-group" role="presentation">${esc(node.label)}</li>`);
        shown.forEach((o) => parts.push(`<li class="fs-opt" role="option" id="${id}-${o.index}" data-i="${o.index}"
          aria-selected="${o.selected}">${esc(o.textContent)}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg></li>`));
      });
      list.innerHTML = parts.join("") || '<li class="fs-empty" role="presentation">No matches</li>';
      const all = items();
      setActive(Math.max(0, all.findIndex((li) => li.getAttribute("aria-selected") === "true")));
    }

    function setActive(i, scroll = true) {
      const all = items();
      if (!all.length) { active = -1; list.removeAttribute("aria-activedescendant"); return; }
      active = (i + all.length) % all.length;
      all.forEach((li, k) => li.classList.toggle("active", k === active));
      list.setAttribute("aria-activedescendant", all[active].id);
      if (scroll) all[active].scrollIntoView({ block: "nearest" });
    }

    function open() {
      if (!panel.hidden && !closing) return;
      clearTimeout(closing); closing = null;
      search.value = "";
      build();
      panel.hidden = false;
      wrap.classList.add("open");
      btn.setAttribute("aria-expanded", "true");
      requestAnimationFrame(() => {
        panel.classList.add("in");
        const sel = list.querySelector('[aria-selected="true"]');  // show the current choice, centred in the list
        if (sel) list.scrollTop = sel.offsetTop - list.clientHeight / 2 + sel.offsetHeight / 2;
      });
      search.focus({ preventScroll: true });
    }

    function close(focusBtn = true) {
      if (panel.hidden || closing) return;
      panel.classList.remove("in");
      wrap.classList.remove("open");
      btn.setAttribute("aria-expanded", "false");
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      closing = setTimeout(() => { panel.hidden = true; closing = null; }, reduce ? 0 : 160);
      if (focusBtn) btn.focus({ preventScroll: true });
    }

    function choose(li) {
      const i = +li.dataset.i;
      if (sel.selectedIndex !== i) {
        sel.selectedIndex = i;
        sel.dispatchEvent(new Event("change", { bubbles: true }));
      }
      paintValue();
      close();
    }

    btn.addEventListener("click", () => (panel.hidden || closing ? open() : close()));
    btn.addEventListener("keydown", (e) => {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) { e.preventDefault(); open(); }
    });
    search.addEventListener("input", () => build(search.value));
    search.addEventListener("keydown", (e) => {
      const all = items();
      if (e.key === "ArrowDown") { e.preventDefault(); setActive(active + 1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); setActive(active - 1); }
      else if (e.key === "Home") { e.preventDefault(); setActive(0); }
      else if (e.key === "End") { e.preventDefault(); setActive(all.length - 1); }
      else if (e.key === "Enter") { e.preventDefault(); if (all[active]) choose(all[active]); }
      else if (e.key === "Escape" || e.key === "Tab") { if (e.key === "Escape") e.preventDefault(); close(e.key === "Escape"); }
    });
    list.addEventListener("mousemove", (e) => {
      const li = e.target.closest(".fs-opt");
      if (li) setActive(items().indexOf(li), false);
    });
    list.addEventListener("click", (e) => { const li = e.target.closest(".fs-opt"); if (li) choose(li); });
    document.addEventListener("pointerdown", (e) => { if (!wrap.contains(e.target)) close(false); });
    sel.addEventListener("change", paintValue);
    sel.addEventListener("ep:sync", paintValue);
    paintValue();
  }

  document.querySelectorAll("select.ep-select").forEach(enhance);
  window.EP = window.EP || {};
  EP.fancySelect = enhance;
})();
