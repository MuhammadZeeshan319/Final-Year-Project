// Edu Path AI - account pages: My Careers, My History, Settings.
// <body data-page="careers|history|settings">. Data comes from the saved answers (localStorage,
// synced to the account) and the server history (GET /me/history) - nothing is invented.

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const pct = (x) => `${Math.round((x || 0) * 100)}%`;
const day = (iso) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const getHistory = (q = "") => fetch(`${EP.API}/me/history?limit=100${q}`, { headers: EP.auth.headers() })
  .then((r) => (r.ok ? r.json() : []));
const empty = (title, href, label) => `<section class="card empty-mini"><p>${esc(title)}</p>
  <a class="btn btn-primary btn-sm" href="${href}">${esc(label)} <svg><use href="#i-arrow"/></svg></a></section>`;

const PAGES = {
  async careers() {
    const rows = await getHistory("&kind=career");
    const latest = {};
    rows.forEach((r) => { if (r.field && !latest[r.field]) latest[r.field] = r; });
    const list = Object.values(latest);
    if (!list.length) {
      const top = EP.store.get("ep_result")?.result?.top_fields?.[0]?.field;
      $("#careers").innerHTML = empty("No career result yet.", top ? `field.html#${encodeURIComponent(top)}` : "fields.html", "Find my career");
      return;
    }
    $("#careers").innerHTML = list.map((r) => {
      const m = EP.field(r.field), [c1, ...rest] = r.careers, f = encodeURIComponent(r.field);
      return `<section class="pg-card career-row">
        <div class="cr-text"><small>${esc(m.name)}</small><h2>${esc(c1.title)}</h2>
          ${rest.length ? `<p class="muted">Also: ${rest.map((c) => esc(c.title)).join(", ")}</p>` : ""}</div>
        <span class="fr-saved">${pct(c1.match)} match</span>
        <div class="cr-actions">
          <span class="btn btn-line btn-sm is-soon" aria-disabled="true">Programs <em>Coming soon</em></span>
          <span class="btn btn-line btn-sm is-soon" aria-disabled="true">Skills <em>Coming soon</em></span>
          <a class="btn btn-line btn-sm" href="field.html#${f}" title="Answer again" aria-label="Answer again"><svg><use href="#i-retry"/></svg></a>
        </div></section>`;
    }).join("");
  },

  // ---------- My History: questionnaire results, one row per field journey (career + shortlisted programs),
  // skill-gap results. Filter by kind, sort by saved time. ----------
  async history() {
    const KINDS = { field: "Questionnaire", journey: "Careers & Programs", skillgap: "Skill Gap" };
    const LABEL = { field: "Questionnaire result", journey: "Field journey", skillgap: "Skill Gap Analysis" };
    const ICON = {
      field: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
      journey: '<path d="M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/><rect width="20" height="14" x="2" y="6" rx="2"/>',
      skillgap: '<path d="M13 17V9"/><path d="M18 17V5"/><path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M8 17v-3"/>',
    };
    const EMPTY = {
      all: ["Nothing saved yet", "Results you get while logged in appear here.", "questionnaire.html", "Find my field"],
      field: ["No questionnaire results yet", "Answer the questionnaire to get your top fields.", "questionnaire.html", "Find my field"],
      journey: ["No careers yet", "Pick a field and answer a few career questions.", "fields.html", "Find my career"],
      skillgap: ["No skill gap results yet", "Rate your skills for a career.", "skill-gap.html", "Check my skills"],
    };
    const time = (iso) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
    const box = $("#history-box");
    const get = (path) => fetch(`${EP.API}${path}`, { headers: EP.auth.headers() }).then((r) => {
      if (!r.ok) throw new Error(r.status); return r.json();
    });

    let rows;
    try {
      const [fields, journeys, gaps] = await Promise.all([
        get("/me/history?limit=100&kind=field"), get("/me/journeys"), get("/me/history?limit=100&kind=skillgap")]);
      rows = [
        ...fields.filter((a) => a.top_fields?.[0]).map((a) => ({ kind: "field", at: a.created_at, href: "results.html",
          title: `${EP.field(a.top_fields[0].field).name} · ${pct(a.top_fields[0].probability)} match`,
          sub: a.top_fields.slice(1).map((t) => EP.field(t.field).name).join(", ") ? `Then ${a.top_fields.slice(1).map((t) => EP.field(t.field).name).join(", ")}` : "" })),
        ...journeys.map((j) => {
          const f = encodeURIComponent(j.field);
          return { kind: "journey", at: j.updated_at,
            href: j.career_done ? `programs.html#${f}` : `field.html#${f}`,
            title: `${EP.field(j.field).name}${j.field_match != null ? ` · ${pct(j.field_match)} match` : ""}`,
            sub: j.career_done && j.career ? `Career: ${j.career.title} (${pct(j.career.match)})` : "Career not chosen yet",
            progs: j.career_done ? j.shortlist : null };
        }),
        ...gaps.map((a) => ({ kind: "skillgap", at: a.created_at, href: "skill-gap.html",
          title: a.career, sub: `${pct(a.readiness)} ready${a.todo?.length ? ` · ${a.todo.length} skills to work on` : ""}` })),
      ];
    } catch {
      box.innerHTML = `<div class="hist-empty"><b>We couldn't load your history.</b><p>Check that the Edu Path server is running.</p>
        <button class="btn btn-outline btn-sm" type="button" id="hist-retry">Try again</button></div>`;
      $("#hist-retry").addEventListener("click", () => location.reload());
      return;
    }
    let kind = "all", order = "new";
    const progLine = (r) => r.progs == null ? ""
      : r.progs.length ? `<span class="hist-progs">${r.progs.map((p) => `<i>${esc(p)}</i>`).join("")}</span>`
        : '<span class="hist-none">No programs shortlisted yet</span>';
    const paint = () => {
      $("#filters").innerHTML = [["all", "All"], ...Object.entries(KINDS)].map(([k, label]) =>
        `<button type="button" class="chip-btn ${k === kind ? "on" : ""}" data-k="${k}" aria-pressed="${k === kind}">${label}</button>`).join("");
      const shown = rows.filter((r) => kind === "all" || r.kind === kind)
        .sort((a, b) => (new Date(b.at) - new Date(a.at)) * (order === "new" ? 1 : -1));
      if (!shown.length) {
        const [t, d, href, cta] = EMPTY[kind];
        box.innerHTML = `<div class="hist-empty"><b>${t}</b><p>${d}</p>
          <a class="btn btn-primary btn-sm" href="${href}">${cta} <svg><use href="#i-arrow"/></svg></a></div>`;
      } else {
        box.innerHTML = `<ol class="hist-list">${shown.map((r) => `
          <li><a class="hist-row k-${r.kind}" href="${r.href}">
            <span class="hist-when"><span class="hist-date">${esc(day(r.at))}</span><span class="hist-time">${esc(time(r.at))}</span></span>
            <span class="hist-ic" aria-hidden="true"><svg viewBox="0 0 24 24">${ICON[r.kind]}</svg></span>
            <span class="hist-text"><small>${LABEL[r.kind]}</small><b>${esc(r.title)}</b>${r.sub ? `<span>${esc(r.sub)}</span>` : ""}${progLine(r)}</span>
            <svg class="hist-chev" aria-hidden="true" viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></svg>
          </a></li>`).join("")}</ol>`;
      }
      $("#hist-status").textContent = `${shown.length} ${shown.length === 1 ? "result" : "results"} shown`;
      document.querySelectorAll(".chip-btn").forEach((b) => b.addEventListener("click", () => {
        kind = b.dataset.k; paint(); document.querySelector(`.chip-btn[data-k="${kind}"]`).focus();
      }));
    };
    $("#hist-sort").addEventListener("change", (e) => { order = e.target.value; paint(); });
    paint();
  },

  // ---------- Settings: name, profile picture, password (current password + emailed code), log out ----------
  settings() {
    let u = EP.auth.user();
    if (!u) return;
    const msg = (el, text, ok = true) => { el.textContent = text || ""; el.hidden = !text; el.classList.toggle("ok", ok); el.classList.toggle("bad", !ok); };
    const busy = (btn, on, label) => { btn.disabled = on; if (label) btn.textContent = label; };

    // --- profile picture + name ---
    const paintProfile = () => {
      $("#prof-pic").innerHTML = /^data:image\/(png|jpeg|webp);base64,/.test(u.avatar || "")
        ? `<img src="${u.avatar}" alt="">` : esc(EP.auth.displayName(u).trim().split(/\s+/).slice(0, 2).map((w) => w[0].toUpperCase()).join(""));
      $("#pic-remove").hidden = !u.avatar;
      $("#name-input").value = u.name || "";
      $("#name-save").disabled = true;
      $("#set-email").textContent = u.email;
    };
    paintProfile();
    document.addEventListener("ep:user", (e) => { u = e.detail; paintProfile(); });

    $("#name-input").addEventListener("input", (e) => {
      const v = e.target.value.trim();
      $("#name-save").disabled = !v || v === u.name || /[<>]/.test(v);
    });
    $("#name-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      busy($("#name-save"), true);
      try { await EP.auth.updateName($("#name-input").value); msg($("#prof-msg"), "Name saved."); }
      catch (ex) { msg($("#prof-msg"), ex.message, false); $("#name-save").disabled = false; }
    });

    // crop to a centred square and resize to 256x256 in the browser, so only a small JPEG is uploaded
    // (read as a data: URL - the site's security policy allows data: images but not blob: ones)
    const toAvatar = (file) => new Promise((ok, fail) => {
      const bad = () => fail(new Error("That file could not be opened as an image."));
      const reader = new FileReader();
      reader.onerror = bad;
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const side = Math.min(img.naturalWidth, img.naturalHeight), c = document.createElement("canvas");
          c.width = c.height = 256;
          const g = c.getContext("2d");
          g.fillStyle = "#fff"; g.fillRect(0, 0, 256, 256);  // transparent PNGs get a white background, not black
          g.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, 256, 256);
          ok(c.toDataURL("image/jpeg", 0.85));
        };
        img.onerror = bad;
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
    $("#pic-pick").addEventListener("click", () => $("#pic-file").click());
    $("#pic-file").addEventListener("change", async (e) => {
      const file = e.target.files[0];
      e.target.value = "";
      if (!file) return;
      if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) return msg($("#prof-msg"), "Choose a PNG, JPEG or WebP image.", false);
      if (file.size > 5 * 1024 * 1024) return msg($("#prof-msg"), "That image is larger than 5 MB.", false);
      busy($("#pic-pick"), true, "Uploading…");
      try { await EP.auth.setAvatar(await toAvatar(file)); msg($("#prof-msg"), "Profile picture updated."); }
      catch (ex) { msg($("#prof-msg"), ex.message, false); }
      busy($("#pic-pick"), false, "Upload photo");
    });
    $("#pic-remove").addEventListener("click", async () => {
      try { await EP.auth.setAvatar(null); msg($("#prof-msg"), "Profile picture removed."); }
      catch (ex) { msg($("#prof-msg"), ex.message, false); }
    });

    // --- password: step 1 current password -> code emailed; step 2 code + new password ---
    let current = "";
    const RULES = { len: (p) => p.length >= 8, upper: (p) => /[A-Z]/.test(p), lower: (p) => /[a-z]/.test(p),
      num: (p) => /\d/.test(p), sym: (p) => /[^A-Za-z0-9]/.test(p), diff: (p) => !!p && p !== current };
    const checkNew = () => {
      const p = $("#pw-new").value;
      let all = true;
      document.querySelectorAll("#pw-rules li").forEach((li) => { const ok = RULES[li.dataset.r](p); li.classList.toggle("ok", ok); all = all && ok; });
      const same = p && p === $("#pw-confirm").value;
      $("#pw-save").disabled = !(all && same && /^\d{6}$/.test($("#pw-code").value));
      return all && same;
    };
    const resetPw = () => {
      current = ""; $("#pw-start").reset(); $("#pw-form").reset(); checkNew();
      $("#pw-form").hidden = true; $("#pw-start").hidden = false; $("#pw-send").disabled = true;
      msg($("#pw-start-err"), ""); msg($("#pw-err"), "");
    };
    $("#pw-current").addEventListener("input", (e) => { $("#pw-send").disabled = !e.target.value; msg($("#pw-start-err"), ""); });
    $("#pw-start").addEventListener("submit", async (e) => {
      e.preventDefault();
      busy($("#pw-send"), true, "Checking…");
      try {
        const r = await EP.auth.startPasswordChange($("#pw-current").value);
        current = $("#pw-current").value;
        $("#pw-start").hidden = true; $("#pw-form").hidden = false; $("#pw-done").hidden = true;
        msg($("#pw-sent"), `We sent a 6-digit code to ${r.email}. It expires in 10 minutes.`);
        $("#pw-code").focus();
      } catch (ex) { msg($("#pw-start-err"), ex.message, false); $("#pw-current").select(); }
      busy($("#pw-send"), !$("#pw-current").value, "Send code to my email");
    });
    $("#pw-code").addEventListener("input", (e) => { e.target.value = e.target.value.replace(/\D/g, "").slice(0, 6); checkNew(); });
    ["#pw-new", "#pw-confirm"].forEach((id) => $(id).addEventListener("input", () => { msg($("#pw-err"), ""); checkNew(); }));
    $("#pw-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!checkNew()) return msg($("#pw-err"), "Check the new password rules and that both passwords match.", false);
      busy($("#pw-save"), true, "Changing…");
      try {
        await EP.auth.changePassword(current, $("#pw-code").value, $("#pw-new").value);
        resetPw();
        msg($("#pw-done"), "Password changed. Other devices were signed out, and we emailed you a confirmation.");
      } catch (ex) { msg($("#pw-err"), ex.message, false); }
      busy($("#pw-save"), false, "Change password"); checkNew();
    });
    $("#pw-cancel").addEventListener("click", resetPw);

    $("#set-logout").addEventListener("click", async () => { await EP.auth.logout(); location.replace("index.html"); });
  },
};

PAGES[document.body.dataset.page]?.();
