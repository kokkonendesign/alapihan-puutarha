/* A short guided tour for first-time visitors (shared by the yard and the
   greenhouse pages). Each step points at one real part of the page with a
   speech bubble; steps whose element is missing or hidden are shown in the
   middle of the screen instead.

     Tour.setup({ key, steps })   adds the "?" button to the header and starts the
                                  tour automatically on the first visit
     Tour.start()                 shows it again (the "?" button does this)

   step: { sel: "CSS selector" (optional), title: "…", text: "…" }
   The tour waits while the name + PIN screen (pin-gate.js) is open, and sits
   under it (z-index 95-97 < 100) if that screen comes back mid-tour. */
(function () {
  const css = `
    .tour-block { position: fixed; inset: 0; z-index: 95; background: transparent; }
    .tour-hole { position: fixed; z-index: 96; border-radius: 12px; pointer-events: none;
      box-shadow: 0 0 0 4px #e98fb0, 0 0 0 9999px rgba(20, 30, 22, .55); transition: all .25s ease; }
    .tour-hole.center { width: 0 !important; height: 0 !important; box-shadow: 0 0 0 9999px rgba(20, 30, 22, .55); }
    .tour-bubble { position: fixed; z-index: 97; width: min(340px, calc(100vw - 24px)); box-sizing: border-box;
      background: #fff; color: #24442f; border-radius: 16px; padding: 16px 18px 14px;
      box-shadow: 0 10px 30px rgba(0,0,0,.25); font: 15px/1.45 system-ui, -apple-system, "Segoe UI", sans-serif; }
    .tour-bubble h3 { margin: 0 0 6px; font-size: 1.05rem; color: #24442f; }
    .tour-bubble p { margin: 0 0 14px; }
    .tour-foot { display: flex; align-items: center; gap: 8px; }
    .tour-count { font-size: .8rem; color: #6b7a6a; margin-right: auto; }
    .tour-bubble button { font: inherit; font-size: .9rem; border-radius: 999px; padding: 7px 14px; cursor: pointer;
      border: 1px solid #cfd8cc; background: #fff; color: #24442f; }
    .tour-bubble button.tour-next { background: #24442f; border-color: #24442f; color: #fff; font-weight: 600; }
    .tour-bubble button.tour-skip { border: 0; padding: 7px 6px; color: #6b7a6a; text-decoration: underline; }
    .tour-help { width: 38px; height: 38px; border-radius: 50%; border: 1px solid rgba(255,255,255,.45);
      background: transparent; color: #fff; font: 700 1.1rem/1 system-ui, sans-serif; cursor: pointer; flex: none; }
    .tour-help:hover { background: rgba(255,255,255,.12); }
  `;
  let steps = [], key = "", i = 0, els = null;

  function build() {
    if (els) return;
    const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
    const block = document.createElement("div"); block.className = "tour-block";
    const hole = document.createElement("div"); hole.className = "tour-hole";
    const bubble = document.createElement("div"); bubble.className = "tour-bubble";
    bubble.setAttribute("role", "dialog"); bubble.setAttribute("aria-live", "polite");
    bubble.innerHTML = `<h3></h3><p></p><div class="tour-foot"><span class="tour-count"></span>
      <button type="button" class="tour-skip">Ohita</button>
      <button type="button" class="tour-prev">Edellinen</button>
      <button type="button" class="tour-next">Seuraava</button></div>`;
    bubble.querySelector(".tour-skip").onclick = stop;
    bubble.querySelector(".tour-prev").onclick = () => show(i - 1);
    bubble.querySelector(".tour-next").onclick = () => (i >= steps.length - 1 ? stop() : show(i + 1));
    block.onclick = () => (i >= steps.length - 1 ? stop() : show(i + 1));
    els = { block, hole, bubble };
  }

  // the element a step points at, if it is on the page and visible
  function target(step) {
    if (!step.sel) return null;
    const el = document.querySelector(step.sel);
    if (!el || el.closest("[hidden]")) return null;
    const r = el.getBoundingClientRect();
    return r.width > 4 && r.height > 4 ? el : null;
  }

  function place() {
    if (!els || !els.block.isConnected) return;
    const { hole, bubble } = els, el = target(steps[i]);
    const vw = innerWidth, vh = innerHeight, bw = bubble.offsetWidth, bh = bubble.offsetHeight, pad = 8, gap = 14;
    if (!el) {
      hole.classList.add("center");
      Object.assign(hole.style, { left: vw / 2 + "px", top: vh / 2 + "px" });
      Object.assign(bubble.style, { left: (vw - bw) / 2 + "px", top: Math.max(12, (vh - bh) / 2) + "px" });
      return;
    }
    hole.classList.remove("center");
    const r = el.getBoundingClientRect();
    const L = Math.max(4, r.left - pad), T = Math.max(4, r.top - pad);
    const R = Math.min(vw - 4, r.right + pad), B = Math.min(vh - 4, r.bottom + pad);
    Object.assign(hole.style, { left: L + "px", top: T + "px", width: R - L + "px", height: B - T + "px" });
    let top;
    if (B + gap + bh <= vh - 8) top = B + gap;                 // below
    else if (T - gap - bh >= 8) top = T - gap - bh;            // above
    else top = vh - bh - 16;                                   // big target: over its lower part
    const left = Math.min(vw - bw - 12, Math.max(12, (L + R) / 2 - bw / 2));
    Object.assign(bubble.style, { left: left + "px", top: Math.max(8, top) + "px" });
  }

  function show(n) {
    i = Math.max(0, Math.min(steps.length - 1, n));
    const s = steps[i], { bubble } = els;
    bubble.querySelector("h3").textContent = s.title;
    bubble.querySelector("p").textContent = s.text;
    bubble.querySelector(".tour-count").textContent = `${i + 1} / ${steps.length}`;
    bubble.querySelector(".tour-prev").hidden = i === 0;
    bubble.querySelector(".tour-next").textContent = i === steps.length - 1 ? "Valmis" : "Seuraava";
    bubble.querySelector(".tour-skip").hidden = i === steps.length - 1;
    const el = target(s);
    if (el) el.scrollIntoView({ block: "nearest", inline: "nearest" });
    requestAnimationFrame(place);
    bubble.querySelector(".tour-next").focus({ preventScroll: true });
  }

  function onKey(e) {
    if (e.key === "Escape") stop();
    else if (e.key === "ArrowRight") show(i + 1);
    else if (e.key === "ArrowLeft") show(i - 1);
    else return;
    e.preventDefault(); e.stopPropagation();
  }

  function start() {
    build();
    document.body.append(els.block, els.hole, els.bubble);
    addEventListener("resize", place); addEventListener("scroll", place, true);
    document.addEventListener("keydown", onKey, true);
    show(0);
  }

  function stop() {
    if (!els) return;
    els.block.remove(); els.hole.remove(); els.bubble.remove();
    removeEventListener("resize", place); removeEventListener("scroll", place, true);
    document.removeEventListener("keydown", onKey, true);
    try { localStorage.setItem(key, "1"); } catch (e) {}
  }

  // wait until the name + PIN screen is closed
  function whenFree(fn) {
    const gate = () => [...document.querySelectorAll(".pin-gate")].some(g => !g.hidden);
    const tick = () => (gate() ? setTimeout(tick, 400) : fn());
    setTimeout(tick, 600);
  }

  function setup(opts) {
    steps = opts.steps; key = opts.key;
    const right = document.querySelector("header .bar-right");
    if (right && !right.querySelector(".tour-help")) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "tour-help"; b.textContent = "?";
      b.title = b.ariaLabel = "Näytä ohjekierros";
      b.onclick = start;
      right.prepend(b);
    }
    let seen = false;
    try { seen = !!localStorage.getItem(key); } catch (e) {}
    if (!seen) whenFree(start);
  }

  window.Tour = { setup, start };
})();
