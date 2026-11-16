// Edu Path AI - sign up / log in forms (signup.html, login.html).  ?next=<page>.html
// Sign up: email + strong password (+ confirm). Log in: email + password.
// Email verification codes will be added later (backend/AUTH_HANDOFF.md).
const $ = (s) => document.querySelector(s);
const mode = document.body.dataset.mode; // "signup" | "login"
const params = new URLSearchParams(location.search);
const next = EP.auth.safeNext(params.get("next"), "dashboard.html");

if (EP.auth.user()) location.replace(next); // already signed in
if (params.get("next")) $("#switch-link").href += `?next=${encodeURIComponent(params.get("next"))}`;
if (mode === "login" && params.get("next")) $("#login-sub").textContent = "Please log in to continue.";

// same rule as the backend (auth.password_problem)
const RULES = {
  len: (p) => p.length >= 8, upper: (p) => /[A-Z]/.test(p), lower: (p) => /[a-z]/.test(p),
  num: (p) => /\d/.test(p), sym: (p) => /[^A-Za-z0-9]/.test(p),
};
const LEVELS = [
  [0, "Enter a password", "#e2e8f4"], [2, "Weak", "#e2574c"], [3, "Fair", "#f0a63a"],
  [4, "Good", "#7bbf3a"], [5, "Strong", "#16a07a"],
];
const passed = (p) => Object.entries(RULES).filter(([, f]) => f(p)).map(([k]) => k);
const isStrong = (p) => passed(p).length === Object.keys(RULES).length;

function paintStrength() {
  const p = $("#password").value, ok = passed(p);
  document.querySelectorAll("#pw-rules li").forEach((li) => {
    const good = ok.includes(li.dataset.rule);
    li.classList.toggle("ok", good);
    li.querySelector("use").setAttribute("href", good ? "#i-check" : "#i-dot");
  });
  let score = p ? ok.length : 0;
  if (score === 5 && p.length >= 12) score = 5;
  const [, label, color] = [...LEVELS].reverse().find(([min]) => score >= min) || LEVELS[0];
  $("#meter-fill").style.width = `${(score / 5) * 100}%`;
  $("#meter-fill").style.background = color;
  $("#meter-label").textContent = p ? `Password strength: ${label}` : "Enter a password";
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

const showErr = (msg) => { $("#auth-err").textContent = msg; $("#auth-err").hidden = !msg; };
// clear an old error as soon as the student changes something
document.querySelectorAll("#auth-form input").forEach((i) => i.addEventListener("input", () => showErr("")));

$("#auth-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("#email").value.trim().toLowerCase(), pw = $("#password").value;
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return showErr("Please enter a valid email address.");
  if (!pw) return showErr("Please enter your password.");
  if (mode === "signup") {
    if (!isStrong(pw)) return showErr("Please choose a strong password that meets all the rules below the password box.");
    if (pw !== $("#confirm").value) return showErr("The two passwords don't match.");
  }
  showErr("");
  const btn = $("#auth-submit"), label = btn.innerHTML;
  btn.disabled = true; btn.textContent = mode === "signup" ? "Creating account…" : "Logging in…";
  try {
    if (mode === "signup") await EP.auth.signup(email, pw); else await EP.auth.login(email, pw);
    location.replace(next);
  } catch (err) {
    showErr(err.message);
    btn.disabled = false; btn.innerHTML = label;
  }
});

$("#email").focus();
