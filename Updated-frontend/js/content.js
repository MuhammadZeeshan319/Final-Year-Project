// Edu Path AI - display content shared by questionnaire.html and results.html.
// Keys are the EXACT option labels returned by the backend (GET /questions, src/questionnaire.py).
// If the backend changes a label, the page still works (falls back to the raw label) - but update it here.

window.EP = window.EP || {};

// Backend address. When FastAPI serves the site (uvicorn backend.main:app -> http://127.0.0.1:8000)
// the API is on the same origin, so relative URLs are used. Opened any other way (file://, Live Server),
// it falls back to the local backend. Override with localStorage "ep_api" (e.g. a deployed server).
EP.API = (() => {
  let custom = null;
  try { custom = localStorage.getItem("ep_api"); } catch { /* storage unavailable */ }
  // developer override, only on this computer: a live site must never send logins to another server
  if (custom && ["localhost", "127.0.0.1"].includes(location.hostname)) return custom;
  if (location.protocol.startsWith("http") && location.port === "8000") return location.origin;
  return "http://127.0.0.1:8000";
})();

// ---------- storage: browser + (when logged in) the student's account in the database ----------
// Progress keys that are saved to the account (must match backend auth.STATE_KEY_RE).
EP.SYNC_RE = /^ep_(result|quiz|riasec|shortlist|career|career_.{1,40}|skill_levels|skillgap|myskills|marks|progprefs)$/;
// Keys changed in this browser but not yet confirmed by the server are listed in "ep__dirty", so a change is
// never lost when the page closes before its upload finishes; they are sent again on the next page.
const DIRTY = "ep__dirty";
const _dirty = {
  get() { try { return JSON.parse(localStorage.getItem(DIRTY)) || []; } catch { return []; } },
  put(keys) { try { localStorage.setItem(DIRTY, JSON.stringify([...new Set(keys)])); } catch { /* ignore */ } },
  add(k) { this.put([...this.get(), k]); },
};
let _flushTimer = null;
function _flush(keepalive = false) {
  clearTimeout(_flushTimer);
  const keys = _dirty.get();
  if (!keys.length || !EP.auth?.token()) return Promise.resolve();
  const items = Object.fromEntries(keys.map((k) => [k, EP.store.get(k)]));  // null = removed
  return fetch(`${EP.API}/me/state`, { method: "PUT", keepalive, headers: EP.auth.headers({ "Content-Type": "application/json" }),
    body: JSON.stringify({ items }) }).then((r) => {
    // confirmed: forget the keys that did not change again while uploading
    if (r.ok) _dirty.put(_dirty.get().filter((k) => JSON.stringify(EP.store.get(k)) !== JSON.stringify(items[k])));
  }).catch(() => { /* offline: stays dirty, sent again later */ });
}
window.addEventListener("pagehide", () => _flush(true));
const _later = () => { clearTimeout(_flushTimer); _flushTimer = setTimeout(_flush, 400); };

EP.store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ }
    if (EP.SYNC_RE.test(k) && EP.auth?.token()) { _dirty.add(k); _later(); }
    if (/^ep_(result|career|shortlist)$/.test(k)) window.dispatchEvent(new Event("ep:progress")); // journey bar refreshes
  },
  del(k) {
    try { localStorage.removeItem(k); } catch { /* ignore */ }
    if (EP.SYNC_RE.test(k) && EP.auth?.token()) { _dirty.add(k); _later(); }
  },
};

// ---------- accounts ----------
EP.auth = {
  token() { return EP.store.get("ep_token"); },
  user() { return this.token() ? EP.store.get("ep_user") : null; },
  headers(extra = {}) { const t = this.token(); return t ? { ...extra, Authorization: `Bearer ${t}` } : extra; },
  displayName(u = this.user()) { return u ? (u.name || u.email.split("@")[0]) : ""; },
  async _call(path, body) {
    let r;
    try {
      r = await fetch(`${EP.API}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    } catch {
      throw Object.assign(new Error("Can't reach the Edu Path server. Is it running?"), { code: "offline" });
    }
    if (r.status === 404 || r.status === 405) {
      throw Object.assign(new Error("Sign-in is not available right now. Please try again later."), { code: "not_ready" });
    }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(typeof data.detail === "string" ? data.detail : "Something went wrong. Please try again."), { code: r.status });
    return data;
  },
  async _start({ token, user }) {
    if (!token || !user) throw new Error("Sign-in did not complete. Please try again.");
    EP.store.set("ep_token", token); EP.store.set("ep_user", user);
    await this.pull();
  },
  // Accounts (backend/AUTH_HANDOFF.md): sign up -> 6-digit email code -> verified -> log in.
  // signup() does NOT log in; it returns {verify: true, email, expires_in}.
  signup(email, password) { return this._call("/auth/signup", { email, password }); },
  verifyEmail(email, code) { return this._call("/auth/verify-email", { email, code }); },
  sendCode(email, purpose) { return this._call("/auth/send-code", { email, purpose }); },  // "verify" | "reset"
  resetPassword(email, code, new_password) { return this._call("/auth/reset-password", { email, code, new_password }); },
  // throws err.code === 403 when the email is not verified yet (the server has just sent a new code)
  async login(email, password) { await this._start(await this._call("/auth/login", { email, password })); },
  // Continue with Google: Google's ID token -> the server checks it and logs in (creating the account if new)
  async google(credential) { await this._start(await this._call("/auth/google", { credential })); },
  // merge: values saved in the account win; progress made as a guest (only in this browser) is uploaded
  async pull() {
    const r = await fetch(`${EP.API}/me/state`, { headers: this.headers() });
    if (r.status === 401) { this._clear(); return; }
    const server = await r.json();
    const upload = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (EP.SYNC_RE.test(k) && !(k in server)) upload[k] = EP.store.get(k);
    }
    Object.entries(server).forEach(([k, v]) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* ignore */ } });
    if (Object.keys(upload).length) {
      await fetch(`${EP.API}/me/state`, { method: "PUT", headers: this.headers({ "Content-Type": "application/json" }),
        body: JSON.stringify({ items: upload }) });
    }
    _dirty.put([]);
    try { localStorage.setItem("ep__synced", "1"); } catch { /* ignore */ }
  },
  // Every page: bring this browser up to date with the account in the database, so work done on another PC
  // (or by the same account elsewhere) shows here. This browser's unsent changes go up first and are kept.
  async refresh() {
    if (!this.token()) return;
    if (!localStorage.getItem("ep__synced")) {  // first run of this version: keep everything this browser has
      const mine = [];
      for (let i = 0; i < localStorage.length; i++) if (EP.SYNC_RE.test(localStorage.key(i))) mine.push(localStorage.key(i));
      _dirty.put([..._dirty.get(), ...mine]);
    }
    await _flush();
    let r;
    try { r = await fetch(`${EP.API}/me/state`, { headers: this.headers() }); } catch { return; }  // offline: keep local
    if (r.status === 401) { this._clear(); location.reload(); return; }  // session ended (e.g. password changed)
    if (!r.ok) return;
    const server = await r.json(), pending = new Set(_dirty.get());
    let changed = false;
    Object.entries(server).forEach(([k, v]) => {
      const s = JSON.stringify(v);
      if (!pending.has(k) && localStorage.getItem(k) !== s) { try { localStorage.setItem(k, s); changed = true; } catch { /* ignore */ } }
    });
    const local = [];
    for (let i = 0; i < localStorage.length; i++) local.push(localStorage.key(i));
    local.filter((k) => EP.SYNC_RE.test(k) && !(k in server) && !pending.has(k))  // removed on another device
      .forEach((k) => { localStorage.removeItem(k); changed = true; });
    try { localStorage.setItem("ep__synced", "1"); } catch { /* ignore */ }
    // the page was drawn from old data: draw it again once (never in a loop)
    const last = +(sessionStorage.getItem("ep__reloaded") || 0);
    if (changed && Date.now() - last > 5000) { sessionStorage.setItem("ep__reloaded", String(Date.now())); location.reload(); }
  },
  _clear() {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
    keys.filter((k) => EP.SYNC_RE.test(k) || ["ep_token", "ep_user", "ep_name", DIRTY, "ep__synced"].includes(k))
      .forEach((k) => { try { localStorage.removeItem(k); } catch { /* ignore */ } });
  },
  // ---- logged-in account calls (Settings page): saved in the users table, then shown everywhere ----
  async _authed(method, path, body) {
    let r;
    try {
      r = await fetch(`${EP.API}${path}`, { method, headers: this.headers({ "Content-Type": "application/json" }),
        body: body === undefined ? undefined : JSON.stringify(body) });
    } catch {
      throw Object.assign(new Error("Can't reach the Edu Path server. Please check your connection."), { code: "offline" });
    }
    const data = await r.json().catch(() => ({}));
    if (r.status === 401) { this._clear(); throw Object.assign(new Error("Your session has ended. Please log in again."), { code: 401 }); }
    if (!r.ok) {
      const d = data.detail;
      const text = typeof d === "string" ? d : Array.isArray(d) && d[0]?.msg ? d[0].msg : "Something went wrong. Please try again.";
      throw Object.assign(new Error(text), { code: r.status });
    }
    return data;
  },
  _setUser(user) {  // keep this browser's copy in step with the database and tell the page
    EP.store.set("ep_user", user);
    document.dispatchEvent(new CustomEvent("ep:user", { detail: user }));
    return user;
  },
  async updateName(name) { return this._setUser(await this._authed("PATCH", "/auth/me", { name: String(name).trim() })); },
  async setAvatar(image) { return this._setUser(await this._authed("PUT", "/auth/me/avatar", { image })); },  // data:image/... or null
  startPasswordChange(current_password) { return this._authed("POST", "/auth/change-password/start", { current_password }); },
  changePassword(current_password, code, new_password) {
    return this._authed("POST", "/auth/change-password", { current_password, code, new_password });
  },
  // Start over: delete saved progress, history and journeys in the database, then this browser's copy.
  // The account and log-in stay.
  async resetProgress() {
    await this._authed("DELETE", "/me/progress");
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) if (EP.SYNC_RE.test(localStorage.key(i))) keys.push(localStorage.key(i));
    keys.forEach((k) => { try { localStorage.removeItem(k); } catch { /* ignore */ } });
    _dirty.put([]);  // nothing old may be uploaded again
  },
  async logout() {
    _flush();
    try { await fetch(`${EP.API}/auth/logout`, { method: "POST", headers: this.headers() }); } catch { /* offline */ }
    this._clear(); // nothing personal is left behind on a shared computer
  },
  // only allow redirects to pages of this site
  safeNext(next, fallback = "dashboard.html") {
    return next && /^[a-z0-9-]+\.html([?#][^\s]*)?$/i.test(next) ? next : fallback;
  },
};

// backend "group" -> stepper section, in display order
EP.SECTIONS = [
  { id: "grades", label: "Background", icon: "🎓" },
  { id: "interests", label: "Interests", icon: "❤️" },
  { id: "skills", label: "Skills", icon: "⭐" },
  { id: "goals", label: "Goals", icon: "🎯" },
];

// question order shown to the student (does not affect the model)
EP.ORDER = ["inter_group", "fav_subject", "least_subject", "science_person", "math_person",
  "science_useful", "math_useful", "math_confident", "career", "career_certain", "career_thought", "education_plan"];

const AGREE = {
  "Strongly agree": { icon: "😍" }, "Agree": { icon: "🙂" },
  "Disagree": { icon: "😕" }, "Strongly disagree": { icon: "😣" },
};
const SUBJECTS = {
  "Biology": { icon: "🌿" }, "Chemistry": { icon: "🧪" }, "Physics": { icon: "⚛️" },
  "Mathematics": { icon: "📐" }, "Computer Science": { icon: "💻" }, "English": { icon: "📖" },
  "Urdu": { icon: "✒️" }, "Islamiat": { icon: "🕌" }, "Pakistan Studies / History": { icon: "🇵🇰", label: "Pakistan Studies" },
  "Economics / Civics": { icon: "📈", label: "Economics" },
  "Accounting / Commerce / Business": { icon: "🧮", label: "Accounting / Commerce" },
  "Art / Fine Arts": { icon: "🎨", label: "Art" }, "Physical Education": { icon: "🏃" }, "Other": { icon: "•••" },
};
const agreeChip = (yes, no) => (a) => (/disagree/i.test(a) ? no : yes);

EP.Q = {
  inter_group: {
    title: "Which intermediate group did you study?", icon: "🎓", short: "Intermediate group",
    hint: "Why we ask: your intermediate subjects shape which fields fit you best. A-Level? Pick the closest group.",
    options: {
      "FSc Pre-Medical": { icon: "🩺", label: "FSc Pre-Medical", chip: "Pre-Medical" },
      "FSc Pre-Engineering": { icon: "⚙️", label: "FSc Pre-Engineering", chip: "Pre-Engineering" },
      "ICS (Computer Science)": { icon: "💻", label: "ICS (Computer Science)", chip: "ICS" },
      "I.Com (Commerce)": { icon: "💼", label: "I.Com (Commerce)", chip: "I.Com" },
      "FA / Humanities / Arts": { icon: "🎨", label: "FA / Humanities / Arts", chip: "FA / Humanities" },
    },
  },
  fav_subject: {
    title: "What is your favourite subject?", icon: "❤️", short: "Favourite subject",
    hint: "Why we ask: subjects you enjoy are a strong sign of the right field.",
    options: SUBJECTS, chip: (a, o) => `Loves ${o.label || a}`,
  },
  least_subject: {
    title: "And your least favourite subject?", icon: "🙅", short: "Least favourite subject",
    hint: "Why we ask: what you dislike rules fields out just as clearly as what you like.",
    options: SUBJECTS, chip: (a, o) => `Not into ${o.label || a}`,
  },
  science_person: {
    title: "I see myself as a science person.", icon: "🔬", short: "Science person",
    hint: "Why we ask: how you see yourself predicts science fields better than marks alone.",
    options: AGREE, chip: agreeChip("Science person", "Not a science person"),
  },
  math_person: {
    title: "I see myself as a maths person.", icon: "🧠", short: "Maths person",
    hint: "Why we ask: maths identity separates engineering & IT from other fields.",
    options: AGREE, chip: agreeChip("Maths person", "Not a maths person"),
  },
  science_useful: {
    title: "Science will be useful for my future career.", icon: "🧪", short: "Science useful for career",
    hint: "Why we ask: whether you see science in your future points toward health and science fields.",
    options: AGREE, chip: agreeChip("Sees science as useful", "Science not needed"),
  },
  math_useful: {
    title: "Maths will be useful for my future career.", icon: "📊", short: "Maths useful for career",
    hint: "Why we ask: students who expect to use maths often choose engineering, IT or business.",
    options: AGREE, chip: agreeChip("Sees maths as useful", "Maths not needed"),
  },
  math_confident: {
    title: "I am confident I can do an excellent job on maths tests.", icon: "⭐", short: "Maths confidence",
    hint: "Why we ask: confidence in maths is one of your skills that shapes your options.",
    options: AGREE, chip: agreeChip("Confident in maths", "Less confident in maths"),
  },
  career: {
    title: "Which job would you most like to have at age 30?", icon: "🎯", short: "Career goal",
    hint: "Why we ask: your career goal is the strongest signal for finding your field.",
    options: {
      "Doctor, dentist, pharmacist, nurse or other health professional": { icon: "🩺", label: "Doctor / Health", chip: "Wants: Doctor / Health" },
      "Engineer": { icon: "⚙️", label: "Engineer" },
      "Architect": { icon: "📐", label: "Architect" },
      "Software developer, IT or data scientist": { icon: "💻", label: "Software & Data" },
      "Scientist (biology, chemistry, physics, environment)": { icon: "🔬", label: "Scientist" },
      "Psychologist, economist or social scientist": { icon: "🧠", label: "Psychologist / Economist" },
      "Accountant, banker or finance professional": { icon: "💰", label: "Accountant / Banker" },
      "Manager or business owner": { icon: "💼", label: "Manager / Business Owner" },
      "Lawyer or judge": { icon: "⚖️", label: "Lawyer" },
      "Teacher or lecturer": { icon: "📚", label: "Teacher" },
      "Artist, designer, media, journalist or sports": { icon: "🎨", label: "Artist / Designer / Media" },
      "Social worker or counsellor": { icon: "🤝", label: "Social Worker" },
      "Army, police or security services": { icon: "🛡️", label: "Army / Police" },
      "I don't know yet": { icon: "🤔", label: "I don't know yet", sub: "That's okay — we'll help you explore", chip: "Still exploring careers" },
    },
    chip: (a, o) => o.chip || `Wants: ${o.label || a}`,
  },
  career_certain: {
    title: "How sure are you about that job?", icon: "🤞", short: "Career certainty",
    hint: "Why we ask: a firm goal makes the match more reliable.",
    options: { "Very sure": { icon: "💯" }, "Fairly sure": { icon: "👍" }, "Not sure": { icon: "🤷" } },
    chip: (a) => a,
  },
  career_thought: {
    title: "How much have you thought about which job you want at age 30?", icon: "💭", short: "Thought about career",
    hint: "Why we ask: it tells us how settled your career plans are.",
    options: { "Not at all": { icon: "😶" }, "A little": { icon: "🙂" }, "Somewhat": { icon: "🤔" }, "A lot": { icon: "🧭" } },
    chip: (a) => `Thought about it: ${a.toLowerCase()}`,
  },
  education_plan: {
    title: "What is the highest level of education you plan to complete?", icon: "🏛️", short: "Education plan",
    hint: "Why we ask: how far you plan to study separates professional and research fields.",
    options: {
      "Intermediate only": { icon: "📄" },
      "Diploma or certificate (e.g. DAE)": { icon: "📜", label: "Diploma / certificate (e.g. DAE)" },
      "Bachelor's degree (BS, BBA, BE, BSc)": { icon: "🎓", label: "Bachelor's (BS, BBA, BE, BSc)", chip: "Plans: Bachelor's" },
      "Master's degree (MS, MBA, MPhil)": { icon: "📘", label: "Master's (MS, MBA, MPhil)", chip: "Plans: Master's" },
      "Professional degree (MBBS, BDS, Pharm-D, LLB) or PhD": { icon: "🏅", label: "MBBS, BDS, Pharm-D, LLB or PhD", chip: "Plans: professional degree / PhD" },
      "I don't know": { icon: "🤔", label: "I don't know yet" },
    },
    chip: (a, o) => o.chip || `Plans: ${o.label || a}`,
  },
};

// helpers
EP.opt = (qid, answer) => (EP.Q[qid]?.options?.[answer]) || {};
EP.optLabel = (qid, answer) => EP.opt(qid, answer).label || answer;
EP.chip = (qid, answer) => {
  const q = EP.Q[qid] || {}, o = EP.opt(qid, answer);
  if (o.chip) return o.chip;
  return q.chip ? q.chip(answer, o) : (o.label || answer);
};

// backend field names -> display
EP.FIELDS = {
  "Medical & Health": { name: "Medical & Health", icon: "🩺", tone: "blue",
    desc: "A career focused on helping people, improving health and making a real difference in lives." },
  "Engineering & Tech": { name: "Engineering & Technology", icon: "⚙️", tone: "blue",
    desc: "Designing, building and improving the machines, structures and systems around us." },
  "CS & IT": { name: "Computer Science & IT", icon: "💻", tone: "blue",
    desc: "Software, data, AI and networks — building the technology the world runs on." },
  "Business": { name: "Business", icon: "📊", tone: "blue",
    desc: "Managing, financing and growing organisations — from startups to banks." },
  "Natural Sciences": { name: "Natural Sciences", icon: "🧪", tone: "green",
    desc: "Exploring the natural world, from biology and chemistry to physics and the environment." },
  "Social Sci/Law/Psych": { name: "Social Sciences, Law & Psychology", icon: "🧠", tone: "violet",
    desc: "Understanding people, society and justice — and how to build a fairer world." },
  "Education/Humanities/Arts": { name: "Education, Humanities & Arts", icon: "🎨", tone: "orange",
    desc: "Teaching, languages, media, design and the arts — ideas and creativity." },
};
EP.field = (f) => EP.FIELDS[f] || { name: f, icon: "🎓", desc: "" };

// Typical Pakistani degree programs and core skills per field (general guidance, not personalised;
// personalised program matching comes with the adaptive-questions step).
EP.FIELD_EXTRA = {
  "Medical & Health": {
    programs: ["MBBS", "BDS", "Pharm-D", "Doctor of Physical Therapy (DPT)", "BS Nursing", "BS Medical Lab Technology"],
    skills: ["Biology & chemistry", "Empathy & communication", "Attention to detail", "Long-term study habits"] },
  "Engineering & Tech": {
    programs: ["BE Electrical Engineering", "BE Mechanical Engineering", "BE Civil Engineering", "BE Chemical Engineering", "BE Mechatronics"],
    skills: ["Maths (calculus)", "Physics", "Problem solving", "Technical drawing / CAD"] },
  "CS & IT": {
    programs: ["BS Computer Science", "BS Software Engineering", "BS Artificial Intelligence", "BS Data Science", "BS Cyber Security", "BS Information Technology"],
    skills: ["Programming (start with Python)", "Maths & logic", "Problem solving", "Technical English"] },
  "Business": {
    programs: ["BBA", "BS Accounting & Finance", "BS Business Analytics", "BS Banking & Finance", "BS Marketing"],
    skills: ["Communication", "Numeracy & Excel", "Leadership", "Presentation"] },
  "Natural Sciences": {
    programs: ["BS Biotechnology", "BS Chemistry", "BS Physics", "BS Mathematics", "BS Environmental Science", "BS Zoology / Botany"],
    skills: ["Lab work", "Maths & statistics", "Research curiosity", "Scientific writing"] },
  "Social Sci/Law/Psych": {
    programs: ["LLB (5 years)", "BS Psychology", "BS Economics", "BS International Relations", "BS Sociology", "BS Political Science"],
    skills: ["Reading & writing", "Critical thinking", "Public speaking", "Research"] },
  "Education/Humanities/Arts": {
    programs: ["BS English", "BS Mass Communication", "BFA Fine Arts", "BS Education", "BS Urdu", "BS Media & Film Studies"],
    skills: ["Writing", "Creativity", "Communication", "Design tools"] },
};
EP.extra = (f) => EP.FIELD_EXTRA[f] || { programs: [], skills: [] };

// ---------- RIASEC interest test (backend/riasec.py): shared by interests.html, results.html and the survey ----------
EP.RIASEC = {
  R: "Realistic", I: "Investigative", A: "Artistic", S: "Social", E: "Enterprising", C: "Conventional",
  // interest fit 0-1 (Holland congruence) -> words; the number itself is not a probability
  fit(v) { return v >= 0.7 ? { word: "High", cls: "hi" } : v >= 0.5 ? { word: "Good", cls: "mid" } : { word: "Low", cls: "lo" }; },
};

// ---------- pages that need an account ----------
// <body data-auth="required">: logged-out visitors go to log in, then come back here.
if (document.body?.dataset.auth === "required" && !EP.auth.user()) {
  const here = (location.pathname.split("/").pop() || "index.html") + location.search + location.hash;
  location.replace(`index.html?auth=login&next=${encodeURIComponent(here)}`);
}

// ---------- logged in: load the latest saved progress of this account (shared by all PCs) ----------
if (EP.auth.token()) EP.auth.refresh();
