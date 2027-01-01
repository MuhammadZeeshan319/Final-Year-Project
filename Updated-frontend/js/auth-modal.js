// Edu Path AI - log in / sign up as a pop-up on top of the current page (replaces login.html and signup.html).
// Opens from:  any link with ?auth=login|signup[&next=<page>]  ·  a logged-out click on a page that needs an account
//              ·  a page loaded with ?auth=... (e.g. a protected page sent the visitor home: index.html?auth=login&next=...)
// Choices:     Continue with Google (shown when the server has GOOGLE_CLIENT_ID)  ·  Continue with email
// Email flow (backend/AUTH_HANDOFF.md):
//   sign up: email + strong password -> 6-digit email code -> verified -> logged in
//   log in:  email + password; an unverified account (403) switches to the code step
//   forgot password: email -> code + new password -> logged in
// Afterwards: go to ?next= if given, otherwise reload this page logged in.
(function () {
  if (!window.EP?.auth || window.EP.authModal) return;
  const PROTECTED = /^(admin|careers|dashboard|feedback|field|history|profile|programs|questionnaire|results|settings|skill-gap)\.html$/;
  const RESEND_SECONDS = 60;
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // ---------- styles ----------
  const css = document.createElement("link");
  css.rel = "stylesheet"; css.href = "css/auth-modal.css";
  document.head.appendChild(css);

  // ---------- markup ----------
  const I = {
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>', back: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
    mail: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
    eye: '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
    check: '<path d="M20 6 9 17l-5-5"/>', dot: '<circle cx="12.1" cy="12.1" r="1"/>',
  };
  const svg = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${I[k]}</svg>`;
  const G = '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';
  const pw = (id, label, auto) => `<label class="am-field"><span>${label}</span><span class="am-pw">
      <input id="${id}" type="password" autocomplete="${auto}" required><button type="button" class="am-eye" data-for="${id}" aria-label="Show password">${svg("eye")}</button></span></label>`;
  const rules = (id) => `<ul class="am-rules" id="${id}">
      <li data-rule="len">${svg("dot")}8+ characters</li><li data-rule="upper">${svg("dot")}Upper-case letter</li>
      <li data-rule="lower">${svg("dot")}Lower-case letter</li><li data-rule="num">${svg("dot")}Number</li><li data-rule="sym">${svg("dot")}Symbol</li></ul>`;

  const dlg = document.createElement("dialog");
  dlg.className = "am";
  dlg.setAttribute("aria-labelledby", "am-title");
  dlg.innerHTML = `
    <button type="button" class="am-x" aria-label="Close">${svg("x")}</button>
    <div class="am-brand"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 5 2 11.5 16 18l14-6.5z"/><path d="M8 15v6.5c4.5 3.4 11.5 3.4 16 0V15l-8 3.7z"/></svg>Edu Path <b>AI</b></div>

    <section class="am-view" data-view="choose">
      <h2 id="am-title"></h2>
      <p class="am-sub" id="am-sub"></p>
      <div class="am-google" id="am-google"></div>
      <button type="button" class="am-btn am-alt" id="am-google-off">${G}<span>Continue with Google</span></button>
      <p class="am-note" id="am-google-note" hidden>Google sign-in is not set up on this server yet. Please continue with email.</p>
      <div class="am-or"><span>or</span></div>
      <button type="button" class="am-btn am-alt" data-go="email">${svg("mail")}<span>Continue with email</span></button>
      <p class="am-switch" id="am-switch"></p>
    </section>

    <form class="am-view" data-view="email" novalidate>
      <button type="button" class="am-back" data-go="choose">${svg("back")}Back</button>
      <h2 id="am-email-title"></h2>
      <label class="am-field"><span>Email</span><input id="am-email" type="email" autocomplete="email" required></label>
      ${pw("am-password", "Password", "current-password")}
      <div class="am-signup-only">${rules("am-rules")}${pw("am-confirm", "Confirm password", "new-password")}<p class="am-match" id="am-match"></p></div>
      <button type="button" class="am-link am-login-only" id="am-forgot">Forgot password?</button>
      <p class="am-err" id="am-err" role="alert" hidden></p>
      <button class="am-btn am-main" id="am-submit"></button>
      <p class="am-switch" id="am-switch2"></p>
    </form>

    <form class="am-view" data-view="code" novalidate>
      <button type="button" class="am-back" data-go="email">${svg("back")}Back</button>
      <h2>Check your email</h2>
      <p class="am-sub">We sent a 6-digit code to <b class="am-sent-to"></b>.</p>
      <p class="am-note" id="am-code-note" hidden></p>
      <label class="am-field"><span>6-digit code</span><input id="am-code" class="am-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required></label>
      <p class="am-err" id="am-code-err" role="alert" hidden></p>
      <button class="am-btn am-main" id="am-verify">Verify and continue</button>
      <button type="button" class="am-link" id="am-resend">Send a new code <span id="am-resend-t"></span></button>
    </form>

    <form class="am-view" data-view="reset-email" novalidate>
      <button type="button" class="am-back" data-go="email">${svg("back")}Back</button>
      <h2>Reset your password</h2>
      <p class="am-sub">Enter your email and we'll send you a 6-digit code.</p>
      <label class="am-field"><span>Email</span><input id="am-reset-email" type="email" autocomplete="email" required></label>
      <p class="am-err" id="am-reset-email-err" role="alert" hidden></p>
      <button class="am-btn am-main" id="am-reset-send">Send code</button>
    </form>

    <form class="am-view" data-view="reset" novalidate>
      <button type="button" class="am-back" data-go="reset-email">${svg("back")}Back</button>
      <h2>Choose a new password</h2>
      <p class="am-sub">Enter the code we sent to <b class="am-sent-to"></b>.</p>
      <label class="am-field"><span>6-digit code</span><input id="am-reset-code" class="am-code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required></label>
      ${pw("am-new", "New password", "new-password")}
      ${rules("am-new-rules")}
      ${pw("am-new-confirm", "Confirm new password", "new-password")}
      <p class="am-err" id="am-reset-err" role="alert" hidden></p>
      <button class="am-btn am-main" id="am-reset-go">Reset password and log in</button>
      <button type="button" class="am-link" id="am-reset-resend">Send a new code <span id="am-reset-t"></span></button>
    </form>`;
  document.body.appendChild(dlg);
  const $ = (s) => dlg.querySelector(s);

  // ---------- state ----------
  let mode = "login", next = null, email = "", password = "", timers = {};

  const TEXT = {
    login: { title: "Welcome back", sub: "Log in to see your saved results.", email: "Log in with email", submit: "Log in",
      sw: 'New to Edu Path AI? <button type="button" class="am-link" data-mode="signup">Create a free account</button>' },
    signup: { title: "Create your free account", sub: "Save your results and pick up where you left off on any device.", email: "Sign up with email", submit: "Create account",
      sw: 'Already have an account? <button type="button" class="am-link" data-mode="login">Log in</button>' },
  };

  function setMode(m) {
    mode = m;
    const t = TEXT[m];
    dlg.dataset.mode = m;
    $("#am-title").textContent = t.title;
    $("#am-sub").textContent = next && m === "login" && PROTECTED.test(next.split(/[?#]/)[0]) ? "Please log in to continue." : t.sub;
    $("#am-email-title").textContent = t.email;
    $("#am-submit").textContent = t.submit;
    $("#am-switch").innerHTML = t.sw; $("#am-switch2").innerHTML = t.sw;
    $("#am-password").autocomplete = m === "signup" ? "new-password" : "current-password";
    renderGoogle();
  }
  function show(view) {
    dlg.querySelectorAll(".am-view").forEach((v) => (v.hidden = v.dataset.view !== view));
    dlg.querySelectorAll(".am-err").forEach((e) => { e.hidden = true; e.textContent = ""; });
    const first = dlg.querySelector(`[data-view="${view}"] input`);
    if (first) setTimeout(() => first.focus(), 30);
  }
  const err = (id, msg) => { const el = $(id); el.textContent = msg || ""; el.hidden = !msg; };
  function busy(btn, on, text) {
    if (on) { btn.dataset.label = btn.textContent; btn.disabled = true; btn.textContent = text; }
    else { btn.disabled = false; if (btn.dataset.label) btn.textContent = btn.dataset.label; }
  }
  function countdown(btnSel, outSel) {
    const btn = $(btnSel), out = $(outSel);
    let left = RESEND_SECONDS;
    clearInterval(timers[btnSel]);
    btn.disabled = true; out.textContent = `(${left}s)`;
    timers[btnSel] = setInterval(() => {
      left -= 1; out.textContent = left > 0 ? `(${left}s)` : "";
      if (left <= 0) { clearInterval(timers[btnSel]); btn.disabled = false; }
    }, 1000);
  }
  function finish() {
    if (next) location.assign(next);
    else location.reload();
  }

  function open(m = "login", nxt = null) {
    if (EP.auth.user()) { if (nxt) location.assign(nxt); return; }
    next = nxt ? EP.auth.safeNext(nxt, null) : null;
    setMode(m);
    show("choose");
    if (!dlg.open) dlg.showModal();
  }
  function close() { dlg.close(); }
  EP.authModal = { open, close };

  // ---------- password rules (same as the backend) ----------
  const RULES = { len: (p) => p.length >= 8, upper: (p) => /[A-Z]/.test(p), lower: (p) => /[a-z]/.test(p),
    num: (p) => /\d/.test(p), sym: (p) => /[^A-Za-z0-9]/.test(p) };
  const isStrong = (p) => Object.values(RULES).every((f) => f(p));
  function paintRules(listSel, value) {
    $(listSel).querySelectorAll("li").forEach((li) => {
      const ok = RULES[li.dataset.rule](value);
      li.classList.toggle("ok", ok);
      li.querySelector("svg").innerHTML = ok ? I.check : I.dot;
    });
  }
  $("#am-password").addEventListener("input", (e) => { if (mode === "signup") { paintRules("#am-rules", e.target.value); paintMatch(); } });
  $("#am-new").addEventListener("input", (e) => paintRules("#am-new-rules", e.target.value));
  function paintMatch() {
    const c = $("#am-confirm").value, out = $("#am-match");
    if (!c) { out.textContent = ""; return; }
    const same = c === $("#am-password").value;
    out.textContent = same ? "Passwords match" : "Passwords don't match yet";
    out.className = `am-match ${same ? "ok" : ""}`;
  }
  $("#am-confirm").addEventListener("input", paintMatch);
  dlg.querySelectorAll(".am-code").forEach((i) => i.addEventListener("input", () => { i.value = i.value.replace(/\D/g, "").slice(0, 6); }));
  dlg.querySelectorAll(".am-eye").forEach((b) => b.addEventListener("click", () => {
    const input = $("#" + b.dataset.for), showIt = input.type === "password";
    input.type = showIt ? "text" : "password";
    b.setAttribute("aria-label", showIt ? "Hide password" : "Show password");
  }));

  // ---------- navigation inside the pop-up ----------
  dlg.addEventListener("click", (e) => {
    // only the "Log in" / "Create account" switch links; the dialog itself also carries data-mode
    const go = e.target.closest("[data-go]"), sw = e.target.closest("button[data-mode]");
    if (go) show(go.dataset.go);
    if (sw) { setMode(sw.dataset.mode); show(dlg.querySelector('[data-view="email"]').hidden ? "choose" : "email"); }
  });
  $(".am-x").addEventListener("click", close);
  // The pop-up stays open until the user clicks the cross: no closing on Esc or a backdrop click.
  dlg.addEventListener("keydown", (e) => { if (e.key === "Escape") e.preventDefault(); });
  dlg.addEventListener("cancel", (e) => e.preventDefault());
  dlg.addEventListener("close", () => Object.values(timers).forEach(clearInterval));

  // ---------- 1. email + password ----------
  $('[data-view="email"]').addEventListener("submit", async (e) => {
    e.preventDefault();
    email = $("#am-email").value.trim().toLowerCase();
    password = $("#am-password").value;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return err("#am-err", "Please enter a valid email address.");
    if (!password) return err("#am-err", "Please enter your password.");
    if (mode === "signup") {
      if (!isStrong(password)) return err("#am-err", "Please choose a password that meets all five rules.");
      if (password !== $("#am-confirm").value) return err("#am-err", "The two passwords don't match.");
    }
    const btn = $("#am-submit");
    busy(btn, true, mode === "signup" ? "Creating account…" : "Logging in…");
    try {
      if (mode === "signup") { await EP.auth.signup(email, password); openCode(); }
      else { await EP.auth.login(email, password); finish(); }
    } catch (ex) {
      if (mode === "login" && ex.code === 403) openCode(ex.message);   // not verified yet: a code was just sent
      else err("#am-err", ex.message);
    } finally { busy(btn, false); }
  });

  // ---------- 2. email code ----------
  function openCode(note) {
    dlg.querySelectorAll(".am-sent-to").forEach((el) => (el.textContent = email));
    $("#am-code").value = "";
    $("#am-code-note").textContent = note || ""; $("#am-code-note").hidden = !note;
    show("code");
    countdown("#am-resend", "#am-resend-t");
  }
  $('[data-view="code"]').addEventListener("submit", async (e) => {
    e.preventDefault();
    const code = $("#am-code").value;
    if (!/^\d{6}$/.test(code)) return err("#am-code-err", "Enter the 6-digit code from your email.");
    const btn = $("#am-verify");
    busy(btn, true, "Verifying…");
    try { await EP.auth.verifyEmail(email, code); await EP.auth.login(email, password); finish(); }
    catch (ex) { err("#am-code-err", ex.message); busy(btn, false); }
  });
  $("#am-resend").addEventListener("click", async () => {
    try {
      await EP.auth.sendCode(email, "verify");
      $("#am-code-note").textContent = "A new code has been sent."; $("#am-code-note").hidden = false;
      countdown("#am-resend", "#am-resend-t");
    } catch (ex) { err("#am-code-err", ex.message); }
  });

  // ---------- 3. forgot password ----------
  $("#am-forgot").addEventListener("click", () => { $("#am-reset-email").value = $("#am-email").value.trim(); show("reset-email"); });
  $('[data-view="reset-email"]').addEventListener("submit", async (e) => {
    e.preventDefault();
    email = $("#am-reset-email").value.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return err("#am-reset-email-err", "Please enter a valid email address.");
    const btn = $("#am-reset-send");
    busy(btn, true, "Sending…");
    try {
      await EP.auth.sendCode(email, "reset");
      dlg.querySelectorAll(".am-sent-to").forEach((el) => (el.textContent = email));
      ["#am-reset-code", "#am-new", "#am-new-confirm"].forEach((id) => ($(id).value = ""));
      paintRules("#am-new-rules", "");
      show("reset");
      countdown("#am-reset-resend", "#am-reset-t");
    } catch (ex) { err("#am-reset-email-err", ex.message); }
    finally { busy(btn, false); }
  });
  $('[data-view="reset"]').addEventListener("submit", async (e) => {
    e.preventDefault();
    const code = $("#am-reset-code").value, p = $("#am-new").value;
    if (!/^\d{6}$/.test(code)) return err("#am-reset-err", "Enter the 6-digit code from your email.");
    if (!isStrong(p)) return err("#am-reset-err", "Please choose a password that meets all five rules.");
    if (p !== $("#am-new-confirm").value) return err("#am-reset-err", "The two passwords don't match.");
    const btn = $("#am-reset-go");
    busy(btn, true, "Resetting…");
    try { await EP.auth.resetPassword(email, code, p); await EP.auth.login(email, p); finish(); }
    catch (ex) { err("#am-reset-err", ex.message); busy(btn, false); }
  });
  $("#am-reset-resend").addEventListener("click", async () => {
    try { await EP.auth.sendCode(email, "reset"); countdown("#am-reset-resend", "#am-reset-t"); }
    catch (ex) { err("#am-reset-err", ex.message); }
  });
  dlg.querySelectorAll("input").forEach((i) => i.addEventListener("input", () => dlg.querySelectorAll(".am-err").forEach((x) => { x.hidden = true; })));

  // ---------- Continue with Google ----------
  let gConfig = null, gReady = null;
  function loadGoogle() {
    if (gReady) return gReady;
    gReady = fetch(`${EP.API}/auth/config`).then((r) => (r.ok ? r.json() : {})).catch(() => ({})).then((c) => {
      gConfig = c;
      if (!c.google_client_id) return false;
      return new Promise((resolve) => {
        const s = document.createElement("script");
        s.src = "https://accounts.google.com/gsi/client"; s.async = true;
        s.onload = () => {
          google.accounts.id.initialize({ client_id: c.google_client_id, ux_mode: "popup", callback: onGoogle });
          resolve(true);
        };
        s.onerror = () => resolve(false);
        document.head.appendChild(s);
      });
    });
    return gReady;
  }
  async function renderGoogle() {
    const slot = $("#am-google"), off = $("#am-google-off");
    const ok = await loadGoogle();
    slot.hidden = !ok; off.hidden = !!ok;
    if (!ok) return;
    slot.innerHTML = "";
    google.accounts.id.renderButton(slot, { theme: "outline", size: "large", shape: "pill", logo_alignment: "center",
      text: mode === "signup" ? "signup_with" : "continue_with", width: Math.min(400, slot.clientWidth || 360) });
  }
  $("#am-google-off").addEventListener("click", () => { $("#am-google-note").hidden = false; });
  async function onGoogle({ credential }) {
    try { await EP.auth.google(credential); finish(); }
    catch (ex) { $("#am-google-note").textContent = ex.message; $("#am-google-note").hidden = false; }
  }

  // ---------- open from links ----------
  function authLink(a) {
    const url = new URL(a.getAttribute("href"), location.href);
    if (url.origin !== location.origin) return null;
    const page = url.pathname.split("/").pop() || "index.html";
    const m = url.searchParams.get("auth");
    if (m === "login" || m === "signup") return { mode: m, next: url.searchParams.get("next") };
    if (!EP.auth.user() && PROTECTED.test(page)) return { mode: "login", next: page + url.search + url.hash };
    return null;
  }
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[href]");
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || a.target === "_blank") return;
    const hit = authLink(a);
    if (!hit) return;
    e.preventDefault();
    open(hit.mode, hit.next);
  });

  // ---------- open from the address bar (?auth=login|signup&next=...) ----------
  const params = new URLSearchParams(location.search);
  const m = params.get("auth");
  if (m === "login" || m === "signup") {
    const nxt = params.get("next");
    params.delete("auth"); params.delete("next");
    history.replaceState(null, "", location.pathname + (params.toString() ? `?${params}` : "") + location.hash);
    open(m, nxt);
  }
})();
