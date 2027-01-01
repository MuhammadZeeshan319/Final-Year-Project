// Edu Path AI - complaints & feedback (POST /feedback, GET /me/feedback; backend/feedback_api.py).
// feedback.html: the form + "My reports" (status and the admin's reply). Log-in required: the page is protected,
// and the footer link on public pages opens the log-in pop-up first (js/auth-modal.js), then comes here.
(function () {
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const KINDS = [["complaint", "Complaint"], ["feedback", "Feedback"], ["problem", "Problem / bug"], ["suggestion", "Suggestion"]];
  const TOPICS = [["field", "Field results"], ["careers", "Careers"], ["programs", "Programs"], ["skillgap", "Skill gap"],
                  ["account", "Account & log-in"], ["other", "Other"]];
  const day = (iso) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  let uid = 0;

  function form(box, { onSent } = {}) {
    const id = `fb${++uid}`, user = EP.auth.user();
    box.innerHTML = `
      <form class="fb-form" novalidate>
        <fieldset class="fb-kinds"><legend>What is it?</legend>
          ${KINDS.map(([v, l], i) => `<label><input type="radio" name="${id}-kind" value="${v}" ${i ? "" : "checked"}><span>${l}</span></label>`).join("")}
        </fieldset>
        <label class="fb-field"><span>About</span>
          <select name="topic">${TOPICS.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select></label>
        <div class="fb-rating" hidden><span>Your rating</span>
          <div class="fb-stars" role="radiogroup" aria-label="Rating">
            ${[1, 2, 3, 4, 5].map((n) => `<button type="button" role="radio" aria-checked="false" data-r="${n}" aria-label="${n} of 5">★</button>`).join("")}
          </div></div>
        <label class="fb-field"><span>Your message</span>
          <textarea name="message" rows="5" maxlength="1000" placeholder="Tell us what happened or what we can do better."></textarea>
          <small class="fb-count">0 / 1000</small></label>
        <p class="fb-who">We'll reply to <b>${esc(user?.email || "")}</b></p>
        <p class="fb-msg" role="status" hidden></p>
        <button class="btn btn-mark fb-send" type="submit">Send</button>
      </form>`;
    const f = box.querySelector("form"), msg = f.querySelector(".fb-msg"), send = f.querySelector(".fb-send");
    let rating = null;
    const kind = () => f.querySelector(`input[name="${id}-kind"]:checked`).value;
    const say = (text, ok) => { msg.textContent = text; msg.hidden = !text; msg.className = `fb-msg ${ok ? "ok" : "bad"}`; };
    f.addEventListener("change", () => { f.querySelector(".fb-rating").hidden = kind() !== "feedback"; });
    f.querySelector(".fb-stars").addEventListener("click", (e) => {
      const b = e.target.closest("[data-r]"); if (!b) return;
      rating = +b.dataset.r;
      f.querySelectorAll(".fb-stars button").forEach((s) => { const on = +s.dataset.r <= rating; s.classList.toggle("on", on); s.setAttribute("aria-checked", String(+s.dataset.r === rating)); });
    });
    const ta = f.querySelector("textarea");
    ta.addEventListener("input", () => { f.querySelector(".fb-count").textContent = `${ta.value.length} / 1000`; });
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      const message = ta.value.trim();
      if (message.length < 10) return say("Please write at least 10 characters.", false);
      const body = { kind: kind(), topic: f.topic.value, message, page: location.pathname.split("/").pop() || "index.html" };
      if (body.kind === "feedback" && rating) body.rating = rating;
      send.disabled = true; send.textContent = "Sending…"; say("");
      try {
        const r = await fetch(`${EP.API}/feedback`, { method: "POST", headers: EP.auth.headers({ "Content-Type": "application/json" }), body: JSON.stringify(body) });
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(typeof data.detail === "string" ? data.detail : "We couldn't send it. Please try again.");
        f.reset(); rating = null; f.querySelectorAll(".fb-stars button").forEach((s) => s.classList.remove("on"));
        f.querySelector(".fb-rating").hidden = true; f.querySelector(".fb-count").textContent = "0 / 1000";
        say(`Thank you. Your report #${data.id} was sent. We emailed you a copy and will reply soon.`, true);
        onSent?.(data);
      } catch (ex) {
        say(ex.message || "Can't reach the Edu Path server. Please try again.", false);
      } finally { send.disabled = false; send.textContent = "Send"; }
    });
  }

  // ---------- feedback.html: form + my reports ----------
  async function myReports() {
    const list = document.getElementById("fb-list");
    if (!list || !EP.auth.user()) return;
    try {
      const r = await fetch(`${EP.API}/me/feedback`, { headers: EP.auth.headers() });
      if (!r.ok) throw new Error();
      const rows = await r.json();
      list.innerHTML = rows.length ? rows.map((x) => `
        <li class="fb-item">
          <div class="fb-item-top"><b>#${x.id} · ${esc(x.kind_label)}</b><span class="fb-st st-${x.status}">${esc(x.status_label)}</span></div>
          <small>${esc(x.topic_label)} · ${esc(day(x.created_at))}${x.rating ? ` · ${"★".repeat(x.rating)}` : ""}</small>
          <p>${esc(x.message)}</p>
          ${x.reply ? `<div class="fb-reply"><b>Reply from Edu Path</b><small>${esc(day(x.replied_at))}</small><p>${esc(x.reply)}</p></div>` : ""}
        </li>`).join("") : '<li class="fb-none">You haven\'t sent anything yet.</li>';
    } catch { list.innerHTML = '<li class="fb-none">Couldn\'t load your reports. Please try again later.</li>'; }
  }
  const pageBox = document.getElementById("fb-form");
  if (pageBox) { form(pageBox, { onSent: myReports }); myReports(); }

  window.EP = window.EP || {};
  EP.feedback = { form };
})();
