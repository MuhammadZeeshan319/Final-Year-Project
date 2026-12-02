// Edu Path AI - info pages: live model numbers (how-it-works), progress strip (universities), bar animation.

const pct = (x) => `${Math.round(x * 100)}%`;

// How It Works: replace the static fallback numbers with the backend's measured values
function fillModelInfo(m) {
  const a = m.accuracy_all_students, u = m.accuracy_undecided_students;
  const vals = {
    top1: pct(a.top1), top3: pct(a.top3), b1: pct(a.baseline_top1), b3: pct(a.baseline_top3),
    ratio: `${(a.top1 / a.baseline_top1).toFixed(1).replace(/\.0$/, "")}×`,
    n: (m.training_data.match(/[\d,]+(?= real students)/) || ["10,585"])[0],
    u1: pct(u.top1), u3: pct(u.top3), ub1: pct(u.baseline_top1), ub3: pct(u.baseline_top3),
  };
  document.querySelectorAll("[data-m]").forEach((el) => { if (vals[el.dataset.m]) el.textContent = vals[el.dataset.m]; });
  document.querySelectorAll("[data-w]").forEach((el) => (el.dataset.target = parseFloat(vals[el.dataset.w])));
}

if (document.querySelector("[data-m]")) {
  // defaults = values measured in scripts/05_final_model.py; used if the backend is offline
  fillModelInfo({ training_data: "10,585 real students",
    accuracy_all_students: { top1: 0.505, top3: 0.798, baseline_top1: 0.252, baseline_top3: 0.573 },
    accuracy_undecided_students: { top1: 0.336, top3: 0.694, baseline_top1: 0.175, baseline_top3: 0.546 } });
  fetch(`${EP.API}/model-info`).then((r) => r.json()).then((m) => {
    fillModelInfo(m);
    document.querySelectorAll("[data-shown]").forEach(grow); // bars already on screen take the measured value
  }).catch(() => {});
}

// Universities page: "Your path so far" reflects what this student has actually done
const strip = document.getElementById("path");
if (strip) {
  const result = EP.store.get("ep_result");
  const shortlist = EP.store.get("ep_shortlist") || [];
  const field = document.getElementById("ps-field"), prog = document.getElementById("ps-prog");
  if (result?.result) {
    field.querySelector("small").textContent = `Completed · ${EP.field(result.result.top_fields[0].field).name}`;
  } else {
    field.classList.add("todo");
    field.querySelector("small").innerHTML = '<a href="questionnaire.html">Start here →</a>';
  }
  if (shortlist.length) prog.querySelector("small").textContent = `${shortlist.length} shortlisted`;
  else if (!result?.result) { prog.classList.add("todo"); prog.querySelector("small").textContent = "After your field"; }
}

// grow bars when they scroll into view
function grow(el) {
  el.dataset.shown = "1";
  el.style.width = `${el.dataset.w2 ?? el.dataset.target ?? 0}%`;
}
const growBars = document.querySelectorAll("[data-w], [data-w2]");
if ("IntersectionObserver" in window) {
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) { grow(e.target); io.unobserve(e.target); } });
  }, { threshold: 0.5 });
  growBars.forEach((el) => io.observe(el));
} else {
  growBars.forEach(grow);
}
