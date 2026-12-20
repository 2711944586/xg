"use strict";

(() => {
  const { pages, title } = window.EDITION;
  const { render } = window.BookLeaves;
  const get = id => document.getElementById(id);
  const reader = get("reader");
  const stage = get("stage");
  const book = get("book");
  const spread = get("spread");
  const canvas = get("turn-paper");
  const folio = get("folio");
  const contents = get("contents");
  const toc = get("toc");
  const fullscreen = get("fullscreen");
  const previous = get("previous");
  const next = get("next");
  const edgePrev = get("edge-prev");
  const edgeNext = get("edge-next");
  const compact = matchMedia("(max-width:920px), (max-height:610px)");
  const reduced = matchMedia("(prefers-reduced-motion:reduce)");
  const lastPage = pages.length - 1;
  const pad = value => String(value).padStart(2, "0");
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const byHash = () => Math.max(0, pages.findIndex(page => `#${page.id}` === (location.hash === "#references" ? "#closing" : location.hash)));
  const idle = callback => (window.requestIdleCallback || (fn => setTimeout(fn, 32)))(callback);
  const demonstration = [
    [0, "cover"], [3550, "centenary", "turn"], [5000, "argument"], [20000, "achievements"],
    [40000, "spirit"], [55000, "requirements"], [80000, "textbook"], [90000, "closing"],
    [103500, "back", "turn"], [105000],
  ];
  const textures = new Map();
  const prepared = new Map();
  let page = byHash();
  let requested = page;
  let turning = null;
  let pointer = null;
  let revision = 0;
  let navigation = 0;
  let loading = null;
  let chromeTimer;
  let suppressClick = 0;
  let paper = null;
  let model = null;
  let motionTooSlow = false;
  let demonstrationTimer;
  let hoverRequest;

  try { paper = window.createPaperRenderer(canvas, get("turn-shadow")); } catch { /* Keep the HTML reader available. */ }
  const modelCanvas = get("book-model");
  function startModel() {
    try { model = window.BookModel.create(modelCanvas); } catch { model = null; }
  }
  startModel();

  function stack(position) {
    const open = clamp(position - 1, 0, lastPage - 2);
    const closingAmount = Math.max(0, position - (lastPage - 1));
    const openingAmount = clamp(position, 0, 1);
    const whole = lastPage - 1;
    const leftThickness = open * .48 + closingAmount * .48;
    const rightThickness = whole * .48 - leftThickness;
    const left = Math.max(2, 2 + leftThickness);
    const right = Math.max(2, 2 + rightThickness);
    const smooth = value => clamp((value - .30) / .55, 0, 1);
    book.style.setProperty("--stack-left", `${left}px`);
    book.style.setProperty("--stack-right", `${right}px`);
    book.style.setProperty("--front-board", smooth(openingAmount));
    book.style.setProperty("--back-board", smooth(1 - closingAmount));
    book.style.setProperty("--shadow-left", `${(1 - openingAmount) * 50}%`);
    book.style.setProperty("--shadow-right", `${closingAmount * 50}%`);
    book.style.setProperty("--shift", `${(closingAmount - 1 + openingAmount) * 25}%`);
    let hinge = 0;
    if (turning?.hard) hinge = Math.min(page, turning.target) === 0 ? -1 : 1;
    const visible = !compact.matches && model?.draw(spread.clientWidth / 2, spread.clientHeight, position, lastPage, hinge);
    book.classList.toggle("modeled", Boolean(visible));
    modelCanvas.hidden = !visible;
  }

  function prepare(index) {
    if (prepared.has(index)) return prepared.get(index);
    const data = pages[index];
    const leaves = [render(data, "left"), render(data, "right")];
    const entry = { leaves, loaded: false, complete: true };
    const figures = leaves.flatMap(leaf => [...leaf.querySelectorAll("img")]);
    entry.ready = Promise.all(figures.map(async img => {
      try { await img.decode(); }
      catch {
        entry.complete = false;
        img.classList.add("unavailable");
      }
    })).then(() => { entry.loaded = true; });
    prepared.set(index, entry);
    return entry;
  }

  function snap(index) {
    if (textures.has(index)) return textures.get(index);
    const entry = prepare(index);
    if (!entry.loaded || !entry.complete || !window.PaperTexture.ready) return null;
    if (entry.leaves.every(leaf => leaf.parentElement === spread)) {
      const faces = entry.leaves.map(leaf => leaf.classList.contains("empty") ? null : window.PaperTexture.rasterize(leaf));
      textures.set(index, faces);
      return faces;
    }
    const snapshot = document.createElement("div");
    snapshot.className = "spread snapshot";
    snapshot.inert = true;
    snapshot.setAttribute("aria-hidden", "true");
    snapshot.append(...entry.leaves);
    book.append(snapshot);
    try {
      const faces = Array.from(snapshot.children, leaf => leaf.classList.contains("empty") ? null : window.PaperTexture.rasterize(leaf));
      textures.set(index, faces);
      return faces;
    } finally {
      snapshot.remove();
    }
  }

  function prepareNeighbors() {
    const here = page;
    const generation = ++revision;
    for (const cached of textures.keys()) {
      if (Math.abs(cached - here) > 1) textures.delete(cached);
    }
    for (const cached of prepared.keys()) {
      if (Math.abs(cached - here) > 2) prepared.delete(cached);
    }
    for (const index of [here, here + 1, here - 1]) {
      if (!pages[index]) continue;
      const { ready } = prepare(index);
      if (compact.matches || reduced.matches || motionTooSlow || !paper?.ready) continue;
      Promise.all([ready, window.PaperTexture.prepare()]).then(() => idle(() => {
        if (revision === generation && !turning && !textures.has(index)) {
          try { snap(index); } catch { /* Rasterization can be retried when turning. */ }
        }
      }));
    }
  }

  function display(index, historyMode = "push") {
    page = index;
    const data = pages[page];
    book.dataset.state = page === 0 ? "front" : page === lastPage ? "back" : "open";
    book.dataset.page = data.id;
    stack(page);
    const { leaves } = prepare(index);
    for (const leaf of leaves) {
      leaf.inert = false;
      if (!leaf.classList.contains("empty")) leaf.removeAttribute("aria-hidden");
    }
    spread.replaceChildren(...leaves);
    spread.setAttribute("aria-label", `${title}，${data.name}`);
    folio.textContent = `${pad(page + 1)} / ${pad(pages.length)}`;
    previous.disabled = edgePrev.disabled = page === 0;
    next.disabled = edgeNext.disabled = page === lastPage;
    if (historyMode !== "none" && location.hash !== `#${data.id}`) {
      history[historyMode === "replace" ? "replaceState" : "pushState"](null, "", `#${data.id}`);
    }
    if (compact.matches) scrollTo({ top: 0, behavior: "instant" });
    prepareNeighbors();
  }

  function begin(target, previewGrip) {
    if (compact.matches || reduced.matches || motionTooSlow || !paper?.ready) return false;
    const forward = target > page;
    const activeSide = forward ? 1 : 0;
    const width = spread.clientWidth / 2;
    const height = spread.clientHeight;
    const hard = page === 0 || page === lastPage || target === 0 || target === lastPage;
    try {
      const front = snap(page)?.[activeSide];
      const back = snap(target)?.[1 - activeSide];
      const from = window.BookModel.depths(page, lastPage, width);
      const to = window.BookModel.depths(target, lastPage, width);
      const start = forward ? from.right : from.left;
      const end = forward ? to.left : to.right;
      if (!front || !back || !paper.begin(front, back, { width, height, forward, hard,
        fromDepth: start * from.unit * .14, toDepth: end * to.unit * .14 })) return false;
    } catch {
      paper.clear();
      return false;
    }
    const origin = spread.children[activeSide];
    const underneath = prepare(target).leaves[activeSide];
    underneath.setAttribute("aria-hidden", "true");
    underneath.inert = true;
    origin.replaceWith(underneath);
    const preview = previewGrip !== undefined;
    spread.inert = !preview;
    book.classList.add("turning");
    book.classList.toggle("previewing", preview);
    turning = { target, hard, origin, underneath, progress: 0, grip: previewGrip ?? .79, peel: 0, preview, frame: 0 };
    paint(0);
    return true;
  }

  function paint(progress) {
    turning.progress = progress;
    const position = page + (turning.target - page) * progress;
    stack(position);
    paper.paint(progress, turning.grip, turning.peel);
  }

  function finish(commit, continueQueue = true) {
    if (!turning) return;
    const { target, origin, underneath, frame } = turning;
    cancelAnimationFrame(frame);
    paper?.clear();
    book.classList.remove("turning", "previewing");
    spread.inert = false;
    turning = null;
    if (commit) display(target, reader.dataset.demonstration ? "replace" : "push");
    else {
      underneath.replaceWith(origin);
      stack(page);
      prepareNeighbors();
    }
    if (continueQueue) takeStep();
  }

  function liftPreview(direction, grip) {
    const target = page + direction;
    if (turning || loading || pointer || toc.open || compact.matches || reduced.matches ||
        motionTooSlow || !paper?.ready || target <= 0 || target >= lastPage ||
        page <= 0 || page >= lastPage || !begin(target, grip)) return;
    const turn = turning;
    let start;
    function lift(now) {
      start ??= now;
      const t = Math.min(1, (now - start) / 155);
      turn.peel = 1 - (1 - t) ** 2;
      paint(0);
      turn.frame = t < 1 ? requestAnimationFrame(lift) : 0;
    }
    turn.frame = requestAnimationFrame(lift);
  }

  function promotePreview() {
    cancelAnimationFrame(turning.frame);
    turning.frame = 0;
    turning.preview = false;
    book.classList.remove("previewing");
    spread.inert = true;
  }

  function settle(commit, velocity = 0) {
    const turn = turning;
    const from = turn.progress;
    const destination = Number(commit);
    const distance = Math.abs(destination - from);
    const standard = turn.hard ? 1390 : 990;
    const duration = (Math.max(150, standard * Math.pow(distance, .72))) / (1 + Math.min(Math.abs(velocity), 2) * .17);
    const direction = Math.sign(destination - from);
    const carry = clamp(Math.abs(velocity) * duration / (500 + 360 * distance), 0, 1.65);
    let started;
    let previousFrame = performance.now();
    let slowFrames = 0;
    function advance(now) {
      started ??= now;
      slowFrames = now - previousFrame > 72 ? slowFrames + 1 : 0;
      previousFrame = now;
      if (slowFrames === 3) {
        motionTooSlow = true;
        textures.clear();
        finish(commit);
        return;
      }
      const t = Math.min(1, (now - started) / duration);
      const easing = t * t * (3 - 2 * t) + carry * t * (1 - t) ** 2;
      let position = from + direction * distance * easing;
      if (!turn.hard && commit && t > .85 && t < 1) position -= Math.sin((t - .85) / .15 * Math.PI) * .004 * distance;
      paint(clamp(position, 0, 1));
      if (t === 1) finish(commit);
      else turn.frame = requestAnimationFrame(advance);
    }
    turn.frame = requestAnimationFrame(advance);
  }

  function takeStep() {
    if (turning || loading || page === requested) return;
    const target = page + Math.sign(requested - page);
    const source = page;
    const ticket = navigation;
    const nextEntry = prepare(target);
    const facesReady = !compact.matches && !reduced.matches && !motionTooSlow && paper?.ready;
    const conditions = facesReady ? [prepare(source).ready, window.PaperTexture.prepare()] : [];
    loading = Promise.all([nextEntry.ready, ...conditions]);
    loading.then(() => {
      if (ticket !== navigation) return;
      loading = null;
      if (page === requested || turning) return;
      if (page !== source || Math.sign(requested - page) !== Math.sign(target - source)) return takeStep();
      if (begin(target)) settle(true);
      else {
        display(target, reader.dataset.demonstration ? "replace" : "push");
        takeStep();
      }
    });
  }

  function move(amount, internal = false) {
    if (!internal) stopDemonstration();
    requested = clamp(requested + amount, 0, lastPage);
    if (turning?.preview) {
      if (turning.target === requested) {
        promotePreview();
        settle(true);
        return;
      }
      finish(false, false);
    }
    takeStep();
  }

  function jump(index, historyMode = "push", internal = false) {
    if (!internal) stopDemonstration();
    pointer = null;
    finish(false, false);
    requested = index;
    const ticket = ++navigation;
    const entry = prepare(index);
    if (entry.loaded) {
      loading = null;
      display(index, historyMode);
    } else {
      loading = entry.ready;
      entry.ready.then(() => {
        if (ticket !== navigation) return;
        loading = null;
        display(index, historyMode);
        takeStep();
      });
    }
  }

  function stopDemonstration() {
    clearTimeout(demonstrationTimer);
    demonstrationTimer = undefined;
    delete reader.dataset.demonstration;
  }

  function startDemonstration() {
    stopDemonstration();
    reader.dataset.demonstration = "active";
    const started = performance.now();
    let cue = 0;
    function advance() {
      const [, id, transition] = demonstration[cue++];
      if (!id) {
        stopDemonstration();
        return;
      }
      const target = pages.findIndex(entry => entry.id === id);
      if (transition === "turn" && target === page + 1 && !loading && !turning) move(1, true);
      else jump(target, "replace", true);
      const [at, following] = demonstration[cue];
      if (following) prepare(pages.findIndex(entry => entry.id === following));
      demonstrationTimer = setTimeout(advance, Math.max(0, started + at - performance.now()));
    }
    advance();
  }

  const tocLinks = [];
  function buildContents() {
    const group = get("toc-body");
    let list;
    for (const [index, entry] of pages.entries()) {
      if (entry.chapter !== pages[index - 1]?.chapter) {
        const heading = document.createElement("h3");
        heading.textContent = entry.chapter;
        list = document.createElement("ol");
        list.start = index + 1;
        group.append(heading, list);
      }
      const item = document.createElement("li");
      const link = document.createElement("a");
      const number = document.createElement("span");
      number.className = "toc-number";
      number.textContent = pad(index + 1);
      number.setAttribute("aria-hidden", "true");
      link.href = `#${entry.id}`;
      link.append(number, entry.name);
      link.addEventListener("click", event => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        toc.close();
        jump(index);
      });
      tocLinks.push(link);
      item.append(link);
      list.append(item);
    }
  }

  contents.addEventListener("click", () => {
    stopDemonstration();
    if (turning?.preview) finish(false, false);
    for (const [index, link] of tocLinks.entries()) {
      if (index === page) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    toc.showModal();
    tocLinks[page].focus();
  });
  toc.addEventListener("click", event => {
    if (event.target === toc) toc.close();
  });

  for (const [button, direction] of [[previous, -1], [next, 1], [edgePrev, -1], [edgeNext, 1]]) {
    button.addEventListener("click", () => {
      if (performance.now() >= suppressClick) move(direction);
    });
  }

  book.addEventListener("pointerdown", event => {
    if (!event.isPrimary || event.button !== 0 || (turning && !turning.preview) || loading || toc.open || event.target.closest("a")) return;
    const edge = event.target.closest(".turn-edge");
    if (!edge && !(compact.matches && event.pointerType === "touch")) return;
    stopDemonstration();
    const bounds = spread.getBoundingClientRect();
    pointer = {
      id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, lastX: event.clientX,
      width: bounds.width / (compact.matches ? 1 : 2), height: bounds.height, top: bounds.top,
      direction: edge === edgePrev ? -1 : edge === edgeNext ? 1 : 0, velocity: 0, dragged: false,
    };
  });

  window.addEventListener("pointermove", event => {
    if (pointer?.id !== event.pointerId) {
      if (!pointer && event.pointerType === "mouse" && !reader.dataset.demonstration) {
        const edge = event.target.closest(".turn-edge");
        const bounds = edge?.getBoundingClientRect();
        const grip = bounds ? (event.clientY - bounds.top) / bounds.height : .5;
        const direction = edge === edgePrev ? -1 : 1;
        const corner = edge && (grip < .19 || grip > .81);
        if (turning?.preview && (!corner || turning.target !== page + direction)) finish(false, false);
        if (!corner) hoverRequest = undefined;
        else if (!turning && !loading && !compact.matches && !reduced.matches && !motionTooSlow && paper?.ready) {
          const target = page + direction;
          if (page <= 0 || page >= lastPage || target <= 0 || target >= lastPage) return;
          const source = page;
          const ticket = navigation;
          const request = hoverRequest = {};
          Promise.all([prepare(source).ready, prepare(target).ready, window.PaperTexture.prepare()]).then(() => {
            if (hoverRequest === request && page === source && navigation === ticket && !reader.dataset.demonstration) {
              liftPreview(direction, grip);
            }
          });
        }
      }
      return;
    }
    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;
    if (!pointer.dragged) {
      if (Math.abs(dx) < 9 || Math.abs(dx) <= Math.abs(dy)) return;
      pointer.direction ||= Math.sign(-dx);
      if (dx * pointer.direction >= 0) return;
      if (!pages[page + pointer.direction]) return;
      pointer.dragged = true;
      book.setPointerCapture(event.pointerId);
      if (turning?.preview && turning.target === page + pointer.direction) promotePreview();
      else {
        if (turning?.preview) finish(false, false);
        begin(page + pointer.direction);
      }
    }
    pointer.velocity = (event.clientX - pointer.lastX) / Math.max(1, event.timeStamp - pointer.time);
    pointer.time = event.timeStamp;
    pointer.lastX = event.clientX;
    if (!turning) return;
    turning.grip = clamp((pointer.y - pointer.top + .55 * dy) / pointer.height, 0, 1);
    turning.progress = paper.follow(Math.max(0, -dx * pointer.direction));
    if (!turning.frame) turning.frame = requestAnimationFrame(() => {
      turning.frame = 0;
      paint(turning.progress);
    });
  });

  function release(event) {
    if (pointer?.id !== event.pointerId) return;
    const drag = pointer;
    pointer = null;
    if (!drag.dragged) return;
    suppressClick = performance.now() + 360;
    const distance = (drag.x - event.clientX) * drag.direction;
    const speed = event.timeStamp - drag.time < 120 ? -drag.velocity * drag.direction : 0;
    const commit = event.type === "pointerup" && (distance > drag.width * .31 || (distance > 32 && speed > .48));
    if (turning) {
      cancelAnimationFrame(turning.frame);
      if (commit) requested = turning.target;
      settle(commit, speed);
    } else if (commit) move(drag.direction);
  }

  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);
  book.addEventListener("pointerleave", () => {
    hoverRequest = undefined;
    if (turning?.preview && !pointer) finish(false, false);
  });
  spread.addEventListener("click", event => {
    if (performance.now() < suppressClick || !event.target.closest(".jacket") || event.target.closest("a")) return;
    if (page === 0) move(1);
    if (page === lastPage) move(-1);
  });

  function wakeControls() {
    clearTimeout(chromeTimer);
    reader.classList.remove("controls-hidden");
    if (document.fullscreenElement === reader) chromeTimer = setTimeout(() => {
      if (!toc.open && !reader.querySelector(".controls :focus-visible")) reader.classList.add("controls-hidden");
    }, 2500);
  }

  fullscreen.hidden = !reader.requestFullscreen || !document.fullscreenEnabled;
  fullscreen.addEventListener("click", () => {
    const operation = document.fullscreenElement ? document.exitFullscreen() : reader.requestFullscreen();
    operation.catch(() => {});
  });
  document.addEventListener("fullscreenchange", () => {
    const active = document.fullscreenElement === reader;
    fullscreen.setAttribute("aria-pressed", String(active));
    fullscreen.textContent = active ? "退出全屏" : "全屏";
    wakeControls();
  });
  window.addEventListener("pointermove", wakeControls, { passive: true });
  reader.addEventListener("focusin", wakeControls);
  toc.addEventListener("close", wakeControls);
  document.addEventListener("keydown", event => {
    wakeControls();
    if (toc.open || event.altKey || event.ctrlKey || event.metaKey || event.target.matches("input, textarea, select, [contenteditable]")) return;
    const changes = { ArrowLeft: -1, PageUp: -1, ArrowRight: 1, PageDown: 1 };
    if (event.code === "KeyD" && !event.repeat) {
      event.preventDefault();
      if (reader.dataset.demonstration) jump(page, "none");
      else startDemonstration();
    } else if (event.key === "Escape" && reader.dataset.demonstration) {
      jump(page, "none");
    } else if (event.key in changes) {
      event.preventDefault();
      move(changes[event.key]);
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      jump(event.key === "Home" ? 0 : lastPage);
    }
  });

  function responsive() {
    const destination = requested;
    textures.clear();
    if (turning) {
      const active = Boolean(reader.dataset.demonstration);
      jump(destination, destination === page ? "none" : active ? "replace" : "push", active);
    }
    else {
      stack(page);
      prepareNeighbors();
    }
  }

  modelCanvas.addEventListener("webglcontextlost", event => {
    event.preventDefault();
    model = null;
    stack(page);
  });
  modelCanvas.addEventListener("webglcontextrestored", () => {
    startModel();
    stack(page);
  });

  canvas.addEventListener("webglcontextlost", event => {
    event.preventDefault();
    if (turning) finish(turning.target === requested);
    paper = null;
    textures.clear();
  });
  canvas.addEventListener("webglcontextrestored", () => {
    try { paper = window.createPaperRenderer(canvas, get("turn-shadow")); } catch { paper = null; }
    prepareNeighbors();
  });
  compact.addEventListener("change", responsive);
  reduced.addEventListener("change", responsive);
  let size = "";
  new ResizeObserver(() => {
    const measured = `${stage.clientWidth}:${spread.clientWidth}:${compact.matches ? "auto" : spread.clientHeight}`;
    if (measured === size) return;
    size = measured;
    responsive();
  }).observe(stage);
  window.addEventListener("hashchange", () => jump(byHash(), "none"));

  buildContents();
  display(page, "none");
})();
