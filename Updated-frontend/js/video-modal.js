// "See How It Works" button: plays the explainer video in a pop-up
(function () {
  const modal = document.getElementById("vid-modal");
  if (!modal) return;
  const video = modal.querySelector("video");
  let lastFocus = null;

  function open() {
    lastFocus = document.activeElement;
    modal.hidden = false;
    document.body.style.overflow = "hidden";
    modal.querySelector("[data-video-close]").focus();
    video.currentTime = 0;
    video.play().catch(() => {});
  }
  function close() {
    video.pause();
    modal.hidden = true;
    document.body.style.overflow = "";
    if (lastFocus) lastFocus.focus();
  }

  document.querySelectorAll("[data-video-open]").forEach((b) => b.addEventListener("click", open));
  modal.querySelector("[data-video-close]").addEventListener("click", close);
  modal.addEventListener("click", (e) => { if (e.target === modal) close(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !modal.hidden) close(); });
})();
