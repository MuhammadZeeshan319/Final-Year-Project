// Edu Path AI - sign up / log in pages (signup.html, login.html).   ?next=<page>.html
// Flow (backend/AUTH_HANDOFF.md):
//   sign up: email + strong password -> 6-digit email code -> verified -> logged in automatically
//   log in:  email + password; an unverified account (403) switches to the code step, then logs in
//   forgot password (login page): email -> code + new password -> logged in
// Without email settings on the server, codes are printed in the server terminal (development).
const $ = (s) => document.querySelector(s);
const mode = document.body.dataset.mode; // "signup" | "login"
const params = new URLSearchParams(location.search);
const next = EP.auth.safeNext(params.get("next"), "index.html");  // after log in / sign up: the Home page
const RESEND_SECONDS = 60;
let email = "", password = "", codeTimer = null, resetTimer = null;

if (EP.auth.user()) location.replace(next); // already signed in
if (params.get("next")) $("#switch-link").href += `?next=${encodeURIComponent(params.get("next"))}`;
if (mode === "login" && params.get("next")) $("#login-sub").textContent = "Please log in to continue.";

// ---------- steps ----------
const STEPS = ["auth-form", "step-code", "step-reset-email", "step-reset"];
function showStep(id) {
  STEPS.forEach((s) => { const el = document.getElementById(s); if (el) el.hidden = s !== id; });
  $("#form-head").hidden = id !== "auth-form";
  document.querySelectorAll(".switch").forEach((el) => (el.hidden = id !== "auth-form"));
  const first = document.querySelector(`#${id} input`);
  first?.focus();
}
const setErr = (id, msg) => { const el = $(id); if (el) { el.textContent = msg || ""; el.hidden = !msg; } };
function busy(btn, on, text) {
  if (on) { btn.dataset.label = btn.innerHTML; btn.disabled = true; btn.textContent = text; }
  else { btn.disabled = false; if (btn.dataset.label) btn.innerHTML = btn.dataset.label; }
}
function countdown(btnSel, timerSel, which) {
  const btn = $(btnSel), out = $(timerSel);
  let left = RESEND_SECONDS;
  btn.disabled = true; out.textContent = `(${left}s)`;
  clearInterval(which === "reset" ? resetTimer : codeTimer);
  const t = setInterval(() => {
    left -= 1; out.textContent = left > 0 ? `(${left}s)` : "";
    if (left <= 0) { clearInterval(t); btn.disabled = false; }
  }, 1000);
  if (which === "reset") resetTimer = t; else codeTimer = t;
}
document.querySelectorAll("[data-back]").forEach((b) => b.addEventListener("click", () => showStep("auth-form")));
document.querySelectorAll(".code-input").forEach((i) => i.addEventListener("input", () => {
  i.value = i.value.replace(/\D/g, "").slice(0, 6);
}));

// ---------- password strength (sign-up page; same rule as the backend) ----------
const RULES = {
  len: (p) => p.length >= 8, upper: (p) => /[A-Z]/.test(p), lower: (p) => /[a-z]/.test(p),
  num: (p) => /\d/.test(p), sym: (p) => /[^A-Za-z0-9]/.test(p),
};
const passed = (p) => Object.entries(RULES).filter(([, f]) => f(p)).map(([k]) => k);
const isStrong = (p) => passed(p).length === Object.keys(RULES).length;
const LEVELS = [[2, "Weak", "#e2574c"], [3, "Fair", "#f0a63a"], [4, "Good", "#7bbf3a"], [5, "Strong", "#16a07a"]];

function paintStrength() {
  const p = $("#password").value, ok = passed(p);
  document.querySelectorAll("#pw-rules li").forEach((li) => {
    const good = ok.includes(li.dataset.rule);
    li.classList.toggle("ok", good);
    li.querySelector("use").setAttribute("href", good ? "#i-check" : "#i-dot");
  });
  const score = p ? ok.length : 0;
  const lvl = [...LEVELS].reverse().find(([min]) => score >= min);
  $("#meter-fill").style.width = `${(score / 5) * 100}%`;
  $("#meter-fill").style.background = lvl ? lvl[2] : "#e2e8f4";
  $("#meter-label").textContent = p ? `Password strength: ${lvl ? lvl[1] : "Very weak"}` : "Enter a password";
  paintMatch();
}
function paintMatch() {
  const c = $("#confirm")?.value;
  if (!$("#match")) return;
  if (!c) { $("#match").textContent = ""; return; }
  const same = c === $("#password").value;
  $("#match").textContent = same ? "✓ Passwords match" : "Passwords don't match yet";
  $("#match").className = `small ${same ? "ok-text" : "warn-text"}`;
}
if (mode === "signup") {
  $("#password").addEventListener("input", paintStrength);
  $("#confirm").addEventListener("input", paintMatch);
}
document.querySelectorAll(".pw-toggle").forEach((b) => b.addEventListener("click", () => {
  const input = document.getElementById(b.dataset.for), show = input.type === "password";
  input.type = show ? "text" : "password";
  b.setAttribute("aria-label", show ? "Hide password" : "Show password");
}));
document.querySelectorAll("form input").forEach((i) => i.addEventListener("input", () => {
  ["#auth-err", "#code-err", "#reset-email-err", "#reset-err"].forEach((id) => setErr(id, ""));
}));

// ---------- 1. sign up / log in ----------
function openCodeStep(note) {
  document.querySelectorAll(".sent-to").forEach((el) => (el.textContent = email));
  $("#code").value = "";
  $("#code-note").textContent = note || "";
  $("#code-note").hidden = !note;
  showStep("step-code");
  countdown("#btn-resend", "#resend-timer", "code");
}

$("#auth-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  email = $("#email").value.trim().toLowerCase();
  password = $("#password").value;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return setErr("#auth-err", "Please enter a valid email address.");
  if (!password) return setErr("#auth-err", "Please enter your password.");
  if (mode === "signup") {
    if (!isStrong(password)) return setErr("#auth-err", "Please choose a strong password that meets all the rules below the password box.");
    if (password !== $("#confirm").value) return setErr("#auth-err", "The two passwords don't match.");
  }
  const btn = $("#auth-submit");
  busy(btn, true, mode === "signup" ? "Creating account…" : "Logging in…");
  try {
    if (mode === "signup") {
      await EP.auth.signup(email, password);           // account created, code sent
      openCodeStep();
    } else {
      await EP.auth.login(email, password);
      location.replace(next);
    }
  } catch (err) {
    if (mode === "login" && err.code === 403) openCodeStep(err.message); // not verified yet: code was just sent
    else setErr("#auth-err", err.message);
  } finally {
    busy(btn, false);
  }
});

// ---------- 2. email code ----------
$("#step-code").addEventListener("submit", async (e) => {
  e.preventDefault();
  const code = $("#code").value;
  if (!/^\d{6}$/.test(code)) return setErr("#code-err", "Enter the 6-digit code from your email.");
  const btn = $("#btn-verify");
  busy(btn, true, "Verifying…");
  try {
    await EP.auth.verifyEmail(email, code);
    await EP.auth.login(email, password);              // verified -> log in with the password just entered
    location.replace(next);
  } catch (err) {
    setErr("#code-err", err.message);
    busy(btn, false);
  }
});
$("#btn-resend").addEventListener("click", async () => {
  setErr("#code-err", "");
  try { await EP.auth.sendCode(email, "verify"); $("#code-note").textContent = "A new code has been sent."; $("#code-note").hidden = false; countdown("#btn-resend", "#resend-timer", "code"); }
  catch (err) { setErr("#code-err", err.message); }
});

// ---------- 3. forgot password (login page) ----------
if (mode === "login") {
  $("#btn-forgot").addEventListener("click", () => {
    $("#reset-email").value = $("#email").value.trim();
    showStep("step-reset-email");
  });
  $("#step-reset-email").addEventListener("submit", async (e) => {
    e.preventDefault();
    email = $("#reset-email").value.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return setErr("#reset-email-err", "Please enter a valid email address.");
    const btn = $("#btn-reset-send");
    busy(btn, true, "Sending…");
    try {
      await EP.auth.sendCode(email, "reset");
      document.querySelectorAll(".sent-to").forEach((el) => (el.textContent = email));
      ["#reset-code", "#new-password", "#new-confirm"].forEach((id) => ($(id).value = ""));
      showStep("step-reset");
      countdown("#btn-reset-resend", "#reset-timer", "reset");
    } catch (err) { setErr("#reset-email-err", err.message); }
    finally { busy(btn, false); }
  });
  $("#step-reset").addEventListener("submit", async (e) => {
    e.preventDefault();
    const code = $("#reset-code").value, pw = $("#new-password").value;
    if (!/^\d{6}$/.test(code)) return setErr("#reset-err", "Enter the 6-digit code from your email.");
    if (!isStrong(pw)) return setErr("#reset-err", "Use 8+ characters with upper-case, lower-case, a number and a symbol.");
    if (pw !== $("#new-confirm").value) return setErr("#reset-err", "The two passwords don't match.");
    const btn = $("#btn-reset");
    busy(btn, true, "Resetting…");
    try {
      await EP.auth.resetPassword(email, code, pw);
      await EP.auth.login(email, pw);
      location.replace(next);
    } catch (err) { setErr("#reset-err", err.message); busy(btn, false); }
  });
  $("#btn-reset-resend").addEventListener("click", async () => {
    try { await EP.auth.sendCode(email, "reset"); countdown("#btn-reset-resend", "#reset-timer", "reset"); }
    catch (err) { setErr("#reset-err", err.message); }
  });
}

showStep("auth-form");
