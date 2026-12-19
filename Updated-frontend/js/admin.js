// Edu Path AI - admin dashboard (admin.html). Who registered, what each student chose, and the feedback &
// complaints inbox (read, change status, reply by email).
// Data: /admin/* (backend/admin_api.py). Only emails listed in the server's EDUPATH_ADMIN_EMAILS get in.
// Everything a student typed is inserted with esc() - never as raw HTML.
(function () {
  const app = document.getElementById("app");
  if (!EP.auth.user()) return;  // content.js already sends logged-out visitors to log in

  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const day = (iso) => iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "-";
  const when = (iso) => iso ? new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "-";
  const pct = (p) => p == null ? "" : `${Math.round(p * 100)}%`;
  const KIND = { field: "Field", career: "Career", programs: "Programs", skillgap: "Skill gap", university: "University" };

  async function get(path) {
    const r = await fetch(`${EP.API}${path}`, { headers: EP.auth.headers() });
    if (r.status === 401) { await EP.auth.logout(); location.replace("index.html?auth=login&next=admin.html"); throw new Error("login"); }
    if (r.status === 403) throw Object.assign(new Error("forbidden"), { forbidden: true });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  }

  function bars(pairs) {
    if (!pairs.length) return '<p class="empty">Nothing yet.</p>';
    const max = Math.max(...pairs.map((p) => p[1]));
    return `<ul class="bars">${pairs.map(([k, v]) => `<li><span class="lbl" title="${esc(k)}">${esc(k)}</span><span class="val">${v}</span>
      <span class="track"><span class="fill" style="width:${Math.max(4, (v / max) * 100)}%"></span></span></li>`).join("")}</ul>`;
  }

  function shell(me, s) {
    const max = Math.max(1, ...s.signups_per_day.map((d) => d.count));
    app.innerHTML = `
      <header class="adm-top">
        <a class="adm-brand" href="index.html"><svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" fill="#1f3a2e"><path d="M16 5 2 11.5 16 18l14-6.5z"/><path d="M8 15v6.5c4.5 3.4 11.5 3.4 16 0V15l-8 3.7z"/></svg>Edu Path AI <em>Admin</em></a>
        <div class="adm-who"><span>Signed in as ${esc(me.email)}</span>
          <button class="btn-s" id="csv" type="button">Export CSV</button>
          <a class="btn-s" href="dashboard.html">Student view</a>
          <button class="btn-s" id="out" type="button">Log out</button></div>
      </header>
      <div><h1>Admin dashboard</h1><p class="sub">Click a student to see their answers.</p></div>
      <section class="tiles" aria-label="Totals">
        <div class="card tile"><div class="n">${s.users}</div><div class="l">Registered accounts</div></div>
        <div class="card tile"><div class="n">${s.verified}</div><div class="l">Verified emails</div></div>
        <div class="card tile"><div class="n">${s.new_this_week}</div><div class="l">New in the last 7 days</div></div>
        <div class="card tile"><div class="n">${s.active_this_week}</div><div class="l">Active in the last 7 days</div></div>
      </section>
      <section class="card" id="fb" aria-labelledby="fb-h">
        <div class="fb-head"><h2 id="fb-h">Feedback &amp; complaints <span class="fb-badge" id="fb-new" hidden></span></h2>
          <div class="fb-filters" aria-label="Filter by status">
            <button class="btn-s on" data-st="">All</button><button class="btn-s" data-st="new">New</button>
            <button class="btn-s" data-st="in_progress">In progress</button><button class="btn-s" data-st="resolved">Resolved</button></div></div>
        <div class="u-scroll"><table><thead><tr><th>#</th><th class="hide-s">Date</th><th>Type</th><th>From</th><th>Message</th><th>Status</th></tr></thead>
        <tbody id="fb-rows"><tr><td colspan="6" class="empty">Loading…</td></tr></tbody></table></div>
        <div class="fb-det" id="fb-det" hidden></div>
      </section>
      <section class="grid3">
        <div class="card"><h2>Recommended fields</h2>${bars(s.top_fields)}</div>
        <div class="card"><h2>Careers chosen</h2>${bars(s.top_careers)}</div>
        <div class="card"><h2>Programs shortlisted</h2>${bars(s.top_shortlisted)}</div>
      </section>
      <section class="card" aria-label="Sign-ups in the last 14 days">
        <h2>Sign-ups, last 14 days</h2>
        <div class="spark">${s.signups_per_day.map((d) => `<div style="height:${(d.count / max) * 100}%" title="${esc(day(d.day))}: ${d.count}"></div>`).join("")}</div>
        <div class="spark-x"><span>${esc(day(s.signups_per_day[0].day))}</span><span>Today</span></div>
      </section>
      <section class="card">
        <div class="u-bar"><input id="q" type="search" placeholder="Search by email or name" aria-label="Search students"><span class="u-count" id="cnt"></span></div>
        <div class="u-scroll"><table><thead><tr><th>Student</th><th>Email</th><th class="hide-s">Joined</th><th class="hide-s">Last active</th><th>Field</th><th>Careers chosen</th></tr></thead>
        <tbody id="rows"></tbody></table></div>
      </section>
      <section class="card det" id="det" hidden></section>`;
    document.getElementById("out").onclick = async () => { await EP.auth.logout(); location.replace("index.html"); };
    document.getElementById("csv").onclick = downloadCsv;
  }

  let users = [];
  function renderRows(filter = "") {
    const f = filter.trim().toLowerCase();
    const list = f ? users.filter((u) => u.email.toLowerCase().includes(f) || (u.name || "").toLowerCase().includes(f)) : users;
    document.getElementById("cnt").textContent = `${list.length} of ${users.length} students`;
    document.getElementById("rows").innerHTML = list.map((u) => `
      <tr class="u-row" tabindex="0" data-id="${u.id}">
        <td><div class="em">${esc(u.name || "-")}</div></td>
        <td><div class="em">${esc(u.email)}</div><span class="pill ${u.verified ? "ok" : "no"}">${u.verified ? "Verified" : "Not verified"}</span></td>
        <td class="dt hide-s">${esc(day(u.joined))}</td>
        <td class="dt hide-s">${esc(when(u.last_active))}</td>
        <td>${u.field ? `<span class="pill fld">${esc(u.field.field)} ${pct(u.field.probability)}</span>` : '<span class="nm">-</span>'}</td>
        <td>${u.careers.length ? u.careers.map((c) => `<div>${esc(c.career)} <span class="nm">(${esc(c.field)})</span></div>`).join("") : '<span class="nm">-</span>'}</td>
      </tr>`).join("") || '<tr><td colspan="6" class="empty">No students match.</td></tr>';
  }

  function qa(list) {
    return list.length ? `<div class="qa">${list.map((x) => `<div class="q">${esc(x.question)}</div><div class="a">${esc(x.answer)}</div>`).join("")}</div>`
      : '<p class="empty">No answers saved.</p>';
  }

  async function showUser(id) {
    document.querySelectorAll(".u-row").forEach((r) => r.classList.toggle("on", r.dataset.id === String(id)));
    const det = document.getElementById("det");
    det.hidden = false; det.innerHTML = '<p class="note">Loading…</p>';
    const d = await get(`/admin/users/${id}`);
    const fq = d.field_questionnaires[0];
    det.innerHTML = `
      <div class="det-head"><div><h2>${esc(d.email)}</h2><p class="sub">${esc(d.name || "")} · joined ${esc(day(d.joined))} ·
        ${d.verified ? "email verified" : "email not verified"} · ${d.activities} saved results</p></div>
        <button class="btn-s" type="button" id="close">Close</button></div>
      <div class="sec"><h3>Field questionnaire ${fq ? `<span class="nm">(${esc(when(fq.when))}${d.field_questionnaires.length > 1 ? `, latest of ${d.field_questionnaires.length}` : ""})</span>` : ""}</h3>
        ${fq ? `<div style="margin-bottom:10px">${fq.top_fields.map((t, i) => `<span class="pill ${i ? "nm" : "fld"}">${i + 1}. ${esc(t.field)} ${pct(t.probability)}</span>`).join("")}</div>${qa(fq.answers)}`
             : '<p class="empty">Not taken yet.</p>'}</div>
      <div class="sec"><h3>Careers and programs, by field</h3>
        ${d.journeys.length ? d.journeys.map((j) => `<div class="jr">
          <h4>${esc(j.field)} <span class="nm">· updated ${esc(when(j.updated))}</span></h4>
          <div><div class="lbl2">Career questions answered</div>${qa(j.career_answers)}</div>
          <div><div class="lbl2">Careers recommended</div>${j.careers.length ? j.careers.map((c, i) => `<span class="pill ${i ? "nm" : "ok"}">${i + 1}. ${esc(c.title)} ${pct(c.match)}</span>`).join("") : '<span class="empty">Not finished</span>'}</div>
          ${j.programs.length ? `<div><div class="lbl2">Programs recommended${j.program_inputs.marks != null ? ` · marks ${esc(j.program_inputs.marks)}%` : ""}${j.program_inputs.group ? ` · ${esc(j.program_inputs.group)}` : ""}</div>
            ${j.programs.map((p) => `<span class="pill fld">${esc(p.name)}</span>`).join("")}
            ${j.program_inputs.own_words ? `<p class="note">In their own words: “${esc(j.program_inputs.own_words)}”</p>` : ""}</div>` : ""}
          <div><div class="lbl2">Shortlist</div>${j.shortlist.length ? j.shortlist.map((p) => `<span class="pill ok">${esc(p)}</span>`).join("") : '<span class="empty">Empty</span>'}</div>
        </div>`).join("") : '<p class="empty">No career questions answered yet.</p>'}</div>
      ${d.skill_gaps.length ? `<div class="sec"><h3>Skill gap</h3>${d.skill_gaps.map((s) => `<p class="note"><b style="color:var(--navy)">${esc(s.career)}</b> · readiness ${esc(s.readiness)} · to do: ${esc((s.todo || []).join(", ") || "-")}</p>`).join("")}</div>` : ""}
      <div class="sec"><h3>Timeline</h3><ul class="tl">${d.timeline.map((t) => `<li><span class="dt">${esc(when(t.when))}</span><span class="pill fld">${esc(KIND[t.kind] || t.kind)}</span><span>${esc(t.summary)}</span></li>`).join("") || '<li class="empty">Nothing yet.</li>'}</ul></div>`;
    document.getElementById("close").onclick = () => { det.hidden = true; document.querySelectorAll(".u-row.on").forEach((r) => r.classList.remove("on")); };
    det.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // ---------- feedback & complaints (backend/feedback_api.py) ----------
  const ST = { new: "New", in_progress: "In progress", resolved: "Resolved" };
  let fbItems = [], fbFilter = "";
  async function loadFeedback() {
    try {
      const d = await get(`/admin/feedback${fbFilter ? `?status=${fbFilter}` : ""}`);
      fbItems = d.items;
      const badge = document.getElementById("fb-new");
      badge.textContent = d.counts.new ? `${d.counts.new} new` : "";
      badge.hidden = !d.counts.new;
      document.getElementById("fb-rows").innerHTML = fbItems.map((f) => `
        <tr class="u-row fb-row" tabindex="0" data-id="${f.id}">
          <td class="dt">#${f.id}</td><td class="dt hide-s">${esc(when(f.created_at))}</td>
          <td><span class="pill fbk-${esc(f.kind)}">${esc(f.kind_label)}</span><div class="nm">${esc(f.topic_label)}</div></td>
          <td><div class="em">${esc(f.name)}</div><div class="nm">${esc(f.email)}</div></td>
          <td class="fb-msg-cell">${esc(f.message.length > 110 ? f.message.slice(0, 110) + "…" : f.message)}</td>
          <td><span class="pill fbs-${f.status}">${esc(f.status_label)}</span></td>
        </tr>`).join("") || `<tr><td colspan="6" class="empty">${fbFilter ? "Nothing with this status." : "No feedback yet."}</td></tr>`;
    } catch (e) {
      if (e.message === "login") return;
      document.getElementById("fb-rows").innerHTML = '<tr><td colspan="6" class="empty">Could not load feedback.</td></tr>';
    }
  }
  function showFeedback(id) {
    const f = fbItems.find((x) => String(x.id) === String(id)); if (!f) return;
    document.querySelectorAll(".fb-row").forEach((r) => r.classList.toggle("on", r.dataset.id === String(id)));
    const det = document.getElementById("fb-det");
    det.hidden = false;
    det.innerHTML = `
      <div class="det-head"><div><h2>#${f.id} · ${esc(f.kind_label)} · ${esc(f.topic_label)}</h2>
        <p class="sub">From <b>${esc(f.name)}</b> &lt;${esc(f.email)}&gt;${f.user_id ? "" : " · visitor (not logged in)"} · ${esc(when(f.created_at))}${f.page ? ` · sent from ${esc(f.page)}` : ""}${f.rating ? ` · rating ${"★".repeat(f.rating)}` : ""}</p></div>
        <button class="btn-s" type="button" id="fb-close">Close</button></div>
      <p class="fb-full">${esc(f.message)}</p>
      ${f.reply ? `<div class="fb-prev"><b>Your reply</b> <span class="nm">by ${esc(f.replied_by)} · ${esc(when(f.replied_at))}</span><p>${esc(f.reply)}</p></div>` : ""}
      <label class="fb-lbl" for="fb-reply">${f.reply ? "Send another reply" : "Reply to the student (sent by email and shown on their Feedback page)"}</label>
      <textarea id="fb-reply" rows="4" maxlength="2000" placeholder="Write your reply…"></textarea>
      <div class="fb-actions">
        <label>Status <select id="fb-status">${Object.entries(ST).map(([k, v]) => `<option value="${k}" ${k === f.status ? "selected" : ""}>${v}</option>`).join("")}</select></label>
        <button class="btn-s" type="button" id="fb-save">Save status</button>
        <button class="btn-s primary" type="button" id="fb-send">Send reply &amp; mark resolved</button>
        <span class="nm" id="fb-note" role="status"></span></div>`;
    const note = (t) => { document.getElementById("fb-note").textContent = t; };
    async function patch(body) {
      const r = await fetch(`${EP.API}/admin/feedback/${f.id}`, { method: "PATCH", headers: EP.auth.headers({ "Content-Type": "application/json" }), body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(typeof d.detail === "string" ? d.detail : `HTTP ${r.status}`);
      return d;
    }
    document.getElementById("fb-close").onclick = () => { det.hidden = true; document.querySelectorAll(".fb-row.on").forEach((r) => r.classList.remove("on")); };
    document.getElementById("fb-save").onclick = async () => {
      try { await patch({ status: document.getElementById("fb-status").value }); await loadFeedback(); showFeedback(f.id); note("Status saved."); }
      catch (e) { note(e.message); }
    };
    document.getElementById("fb-send").onclick = async () => {
      const reply = document.getElementById("fb-reply").value.trim();
      if (!reply) return note("Write a reply first.");
      const btn = document.getElementById("fb-send"); btn.disabled = true; btn.textContent = "Sending…";
      try { await patch({ reply, status: "resolved" }); await loadFeedback(); showFeedback(f.id); note(`Reply sent to ${f.email}.`); }
      catch (e) { note(e.message); btn.disabled = false; btn.textContent = "Send reply & mark resolved"; }
    };
  }

  async function downloadCsv() {
    const r = await fetch(`${EP.API}/admin/export.csv`, { headers: EP.auth.headers() });
    if (!r.ok) return alert("Export failed.");
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(await r.blob()), download: "edupath-users.csv" });
    a.click(); URL.revokeObjectURL(a.href);
  }

  (async () => {
    try {
      const [me, s, list] = await Promise.all([get("/admin/check"), get("/admin/stats"), get("/admin/users")]);
      users = list;
      shell(me, s);
      renderRows();
      document.getElementById("q").addEventListener("input", (e) => renderRows(e.target.value));
      const rows = document.getElementById("rows");
      rows.addEventListener("click", (e) => { const tr = e.target.closest(".u-row"); if (tr) showUser(tr.dataset.id); });
      rows.addEventListener("keydown", (e) => { const tr = e.target.closest(".u-row"); if (tr && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); showUser(tr.dataset.id); } });
      const fbRows = document.getElementById("fb-rows");
      fbRows.addEventListener("click", (e) => { const tr = e.target.closest(".fb-row"); if (tr) showFeedback(tr.dataset.id); });
      fbRows.addEventListener("keydown", (e) => { const tr = e.target.closest(".fb-row"); if (tr && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); showFeedback(tr.dataset.id); } });
      document.querySelectorAll(".fb-filters [data-st]").forEach((b) => b.addEventListener("click", () => {
        fbFilter = b.dataset.st;
        document.querySelectorAll(".fb-filters [data-st]").forEach((x) => x.classList.toggle("on", x === b));
        document.getElementById("fb-det").hidden = true;
        loadFeedback();
      }));
      loadFeedback();
    } catch (e) {
      if (e.message === "login") return;
      app.innerHTML = e.forbidden
        ? `<div class="msg"><h1>Admins only</h1><p class="sub">${esc(EP.auth.user()?.email)} is not an admin account.</p><p><a class="btn-s" href="dashboard.html">Go to your dashboard</a></p></div>`
        : `<div class="msg"><h1>Couldn't load the admin data</h1><p class="sub">The server may be waking up. Try again in a minute.</p><p><button class="btn-s" onclick="location.reload()">Retry</button></p></div>`;
    }
  })();
})();
