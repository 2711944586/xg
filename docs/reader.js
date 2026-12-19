"use strict";

const { pages, chapters, photos, sources } = window.REPORT;
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const book = $("#book");
const spread = $("#spread");
const curl = $("#curl");
const panel = $("#panel");
const narrow = matchMedia("(max-width:810px)");
const systemMotion = matchMedia("(prefers-reduced-motion:reduce)");
const motion = $("#motion");
const pad = value => String(value).padStart(2, "0");

let index = indexFromHash();
let animation = null;
let queued = null;
let pointer = null;
let personalMotion = false;
try { personalMotion = localStorage.getItem("xg-quiet-motion") === "1"; } catch {}
const quiet = () => systemMotion.matches || personalMotion;

function el(tag, className, value) {
  const item = document.createElement(tag);
  if (className) item.className = className;
  if (value) item.textContent = value;
  return item;
}

function link(url, label, outside = false) {
  const item = el("a", "", label);
  item.href = url;
  if (outside) {
    item.target = "_blank";
    item.rel = "noopener noreferrer";
  }
  return item;
}

function indexFromHash() {
  const found = pages.findIndex(page => "#" + page.id === location.hash);
  return Math.max(0, found);
}

function photo(name) {
  const [title, credit, url, position] = photos[name];
  const figure = el("figure", "photo-frame");
  const img = el("img");
  img.src = "assets/" + name + ".webp";
  img.alt = title;
  img.draggable = false;
  img.style.objectPosition = position;
  img.decoding = "async";
  const caption = el("figcaption");
  caption.append(el("strong", "", title), link(url, credit, true));
  figure.append(img, caption);
  return figure;
}

function detailList(rows) {
  const list = el("dl", "details");
  for (const [label, description] of rows) {
    const row = el("div");
    row.append(el("dt", "", label), el("dd", "", description));
    list.append(row);
  }
  return list;
}

function exhibit(page) {
  const type = page.layout;
  if (type === "case") {
    const pair = el("div", "photo-pair");
    pair.append(photo(page.photo), photo(page.photo2));
    return pair;
  }
  if (page.photo) return photo(page.photo);
  if (type === "sources") {
    const list = el("ul", "links");
    for (const name of page.refs) {
      const [title, , url] = sources[name];
      const item = el("li");
      item.append(link(url, title, true));
      list.append(item);
    }
    return list;
  }
  if (type === "grid" || type === "spirit") {
    const list = el("ol", type === "grid" ? "numbered" : "quad");
    for (const [label, title] of page.items) {
      const item = el("li");
      item.append(el(type === "grid" ? "span" : "strong", "", label),
        el(type === "grid" ? "strong" : "span", "", title));
      list.append(item);
    }
    return list;
  }
  const list = el("ol", "docket");
  for (const [label, title, description] of page.items) {
    const item = el("li");
    const text = el("div");
    text.append(el("strong", "", title), el("p", "", description));
    item.append(el(type === "timeline" ? "time" : "span", "left-label", label), text);
    list.append(item);
  }
  return list;
}

function createLeaves(pageIndex) {
  const page = pages[pageIndex];
  const left = el("article", "leaf left " + page.layout);
  const right = el("div", "leaf right " + (page.photo ? "visual" : ""));
  const copy = el("div", "leaf-content");
  const view = el("div", "leaf-content");
  const title = el(pageIndex ? "h2" : "h1", "page-title", page.title);
  copy.append(el("p", "kicker", page.chapter), title);
  if (page.subtitle) copy.append(el("p", "cover-subtitle", page.subtitle));
  copy.append(el("p", "lead", page.intro));
  if (page.layout === "cover") {
    const button = el("button", "cover-link", "开始翻阅  →");
    button.type = "button";
    button.dataset.turn = "1";
    copy.append(button);
  }
  if (page.stats) {
    const metrics = el("div", "metrics");
    for (const [value, label] of page.stats) {
      const stat = el("div");
      stat.append(el("strong", "", value), el("span", "", label));
      metrics.append(stat);
    }
    copy.append(metrics);
  }
  if (page.layout === "closing") {
    const discussion = el("div", "discussion");
    discussion.append(detailList(page.items), el("p", "summary", page.summary));
    copy.append(discussion);
  } else {
    if (page.summary) copy.append(el("p", "summary", page.summary));
    if (page.items && ["photo", "case", "archive"].includes(page.layout)) copy.append(detailList(page.items));
  }
  if (page.layout === "sources") {
    const list = el("div", "details");
    const label = el("strong", "", "摄影原页");
    const links = el("ul", "links");
    for (const name of Object.keys(photos)) {
      const item = el("li");
      item.append(link(photos[name][2], photos[name][0], true));
      links.append(item);
    }
    list.append(label, links);
    copy.append(list);
  }
  if (pageIndex) copy.append(el("span", "folio-print", page.chapter));
  view.append(exhibit(page), el("span", "folio-print", pad(pageIndex + 1)));
  left.append(copy);
  right.append(view);
  return [left, right];
}

function render() {
  spread.replaceChildren(...createLeaves(index));
  progress.value = index + 1;
  $("#folio").value = pad(index + 1) + " / " + pad(pages.length);
  for (const button of $$(".controls [data-turn], .corner")) {
    const next = index + Number(button.dataset.turn);
    button.disabled = next < 0 || next >= pages.length;
  }
  for (const tab of $$(".chapters a")) {
    if (tab.dataset.chapter === pages[index].chapter) tab.setAttribute("aria-current", "location");
    else tab.removeAttribute("aria-current");
  }
  for (const nearby of [pages[index - 1], pages[index + 1]]) {
    for (const name of [nearby?.photo, nearby?.photo2]) {
      if (name) new Image().src = "assets/" + name + ".webp";
    }
  }
}

function setIndex(next, historyMode) {
  index = next;
  if (historyMode && location.hash !== "#" + pages[next].id) {
    history[historyMode + "State"](null, "", "#" + pages[next].id);
  }
  render();
}

function makeFace(content, className, width, height, offset) {
  const face = el("div", "face " + className);
  const canvas = content.cloneNode(true);
  canvas.style.width = width + "px";
  canvas.style.height = height + "px";
  canvas.style.left = -offset + "px";
  face.append(canvas);
  return face;
}

function prepare(next, historyMode) {
  const forward = next > index;
  const single = narrow.matches;
  const width = book.clientWidth / (single ? 1 : 2);
  const height = book.clientHeight;
  const count = single ? 18 : 32;
  const stripWidth = width / count;
  const under = el("div", "under");
  under.inert = true;
  under.setAttribute("aria-hidden", "true");
  under.style.setProperty("--shade-direction", forward ? "90deg" : "270deg");
  if (!single) under.style.setProperty(forward ? "--shade-left" : "--shade-right", "50%");
  const target = createLeaves(next);
  const side = forward ? 1 : 0;
  let front;
  let back;
  if (single) {
    front = spread;
    back = el("div", "spread");
    back.append(...createLeaves(next));
    under.append(...target);
  } else {
    front = spread.children[side];
    back = target[1 - side];
    under.append(...[0, 1].map(position => position === side ? target[position] : el("div")));
  }
  const section = document.createDocumentFragment();
  const strips = [];
  // A leaf is a series of tangent planes. Each face crops the same full-size page.
  for (let i = 0; i < count; i++) {
    const strip = el("div", "strip");
    const offset = stripWidth * (forward ? i : count - 1 - i);
    strip.style.width = stripWidth + .6 + "px";
    strip.style.height = height + "px";
    strip.style.transformOrigin = (forward ? "left" : "right") + " center";
    strip.append(makeFace(front, "front", width, height, offset),
      makeFace(back, "back", width, height, width - offset - stripWidth));
    section.append(strip);
    strips.push(strip);
  }
  spread.after(under);
  curl.replaceChildren(section);
  if (single) spread.style.visibility = "hidden";
  else front.style.visibility = "hidden";
  // The clones carry no interaction and should never be announced by assistive technology.
  book.classList.add("turning");
  animation = { next, historyMode, forward, single, width, stripWidth, under, strips, front, p: 0, frame: 0 };
  paint(0);
  return animation;
}

function paint(progressValue) {
  const { forward, single, width, strips, stripWidth } = animation;
  animation.p = progressValue;
  const direction = forward ? 1 : -1;
  const hinge = single ? (forward ? 0 : width) : width;
  const bend = Math.sin(Math.PI * progressValue);
  let x = hinge;
  let z = .8;
  strips.forEach((strip, i) => {
    const u = (i + .5) / strips.length;
    const theta = Math.PI * progressValue + bend * (u - .4) * 1.55;
    const dx = x - (forward ? 0 : stripWidth + .6);
    strip.style.transform = "translate3d(" + dx + "px,0," + z + "px) rotateY(" +
      -direction * theta + "rad)";
    strip.style.setProperty("--shade", (bend * (.035 + .145 * Math.abs(Math.sin(theta)) + .1 * (1-u))).toFixed(3));
    x += direction * Math.cos(theta) * stripWidth;
    z += .82 * Math.sin(theta) * stripWidth;
  });
  animation.under.style.setProperty("--fold-shadow", (.62 * bend).toFixed(3));
}

function finish(commit) {
  if (!animation) return;
  const { frame, front, under, next, historyMode } = animation;
  cancelAnimationFrame(frame);
  front.style.visibility = "";
  under.remove();
  curl.replaceChildren();
  book.classList.remove("turning");
  animation = null;
  if (commit) setIndex(next, historyMode);
  if (queued) {
    const [target, mode] = queued;
    queued = null;
    go(target, mode);
  }
}

function settle(commit) {
  const start = animation.p;
  const end = commit ? 1 : 0;
  const startTime = performance.now();
  const duration = 260 + 420 * Math.abs(end - start);
  const step = now => {
    const t = Math.min(1, (now - startTime) / duration);
    const eased = t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
    paint(start + (end - start) * eased);
    if (t < 1) animation.frame = requestAnimationFrame(step);
    else finish(commit);
  };
  animation.frame = requestAnimationFrame(step);
}

function go(next, mode = "push") {
  if (next < 0 || next >= pages.length) return;
  if (animation) {
    queued = [next, mode];
    return;
  }
  if (next === index) return;
  if (quiet()) {
    setIndex(next, mode);
    return;
  }
  prepare(next, mode);
  settle(true);
}

function relative(amount) {
  return (queued?.[0] ?? animation?.next ?? index) + amount;
}

function showPanel(kind) {
  $("#panel-title").textContent = { contents: "演示目录", references: "本页来源", downloads: "汇报材料" }[kind];
  const list = el("ul", "panel-list");
  const add = (anchor, description) => {
    const row = el("li");
    row.append(anchor);
    if (description) row.append(el("p", "", description));
    list.append(row);
  };
  if (kind === "contents") {
    pages.forEach((page, i) => {
      const anchor = link("#" + page.id, page.title.replace("\n", " "));
      anchor.prepend(el("span", "", pad(i + 1)));
      add(anchor);
    });
  } else if (kind === "references") {
    const page = pages[index];
    for (const ref of page.refs) {
      const [title, description, url] = sources[ref];
      add(link(url, title, true), description);
    }
    for (const name of [page.photo, page.photo2].filter(Boolean)) {
      const [title, credit, url] = photos[name];
      add(link(url, title, true), credit);
    }
  } else {
    add(link("materials/百年回望何以开新局.pptx", "下载 PowerPoint"), pages.length + " 页，正文可编辑，演讲者备注与讲稿对应。");
    add(link("materials/百年回望何以开新局讲稿.docx", "下载 Word 讲稿"), "附逐页提示、讨论问题与参考文献。");
  }
  $("#panel-content").replaceChildren(list);
  panel.showModal();
}

document.addEventListener("click", event => {
  const control = event.target.closest("[data-turn], [data-dialog], a[href^='#']");
  if (!control || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey) return;
  if (control.dataset.turn) go(relative(Number(control.dataset.turn)));
  else if (control.dataset.dialog) showPanel(control.dataset.dialog);
  else {
    const page = pages.findIndex(entry => control.hash === "#" + entry.id);
    if (page < 0) return;
    event.preventDefault();
    if (panel.open) panel.close();
    go(page);
  }
});

book.addEventListener("pointerdown", event => {
  if (animation || event.button !== 0 || quiet() || !event.isPrimary) return;
  const corner = event.target.closest(".corner");
  if (!corner && (event.pointerType === "mouse" || event.target.closest("button,a"))) return;
  pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, direction: Number(corner?.dataset.turn), last: event.clientX };
});
window.addEventListener("pointermove", event => {
  if (event.pointerId !== pointer?.id) return;
  const dx = pointer.x - event.clientX;
  if (!animation) {
    if (Math.abs(event.clientY - pointer.y) > 18 && Math.abs(dx) < Math.abs(event.clientY - pointer.y)) {
      pointer = null;
      return;
    }
    if (Math.abs(dx) < 10) return;
    const direction = pointer.direction || Math.sign(dx);
    const next = index + direction;
    if (next < 0 || next >= pages.length || dx * direction < 0) return;
    pointer.direction = direction;
    book.setPointerCapture(event.pointerId);
    prepare(next, "push");
  }
  pointer.last = event.clientX;
  paint(Math.min(.96, Math.max(0, dx * pointer.direction / (animation.width * .85))));
});
function release(event) {
  if (event.pointerId !== pointer?.id) return;
  if (animation) {
    const distance = Math.abs(pointer.last - pointer.x);
    if (book.hasPointerCapture(event.pointerId)) book.releasePointerCapture(event.pointerId);
    settle(event.type !== "pointercancel" && (animation.p > .31 || distance > 95));
  }
  pointer = null;
}
window.addEventListener("pointerup", release);
window.addEventListener("pointercancel", release);

document.addEventListener("keydown", event => {
  if (panel.open || event.altKey || event.ctrlKey || event.metaKey || event.target.matches("input,textarea,select")) return;
  const destinations = { ArrowRight: relative(1), ArrowLeft: relative(-1), PageDown: relative(1),
    PageUp: relative(-1), Home: 0, End: pages.length - 1 };
  if (event.key in destinations) {
    event.preventDefault();
    go(destinations[event.key]);
  }
});
window.addEventListener("hashchange", () => go(indexFromHash(), ""));
window.addEventListener("resize", () => {
  if (animation) finish(!pointer);
  pointer = null;
});

function syncMotion() {
  motion.setAttribute("aria-pressed", String(quiet()));
  motion.disabled = systemMotion.matches;
}
motion.addEventListener("click", () => {
  personalMotion = !personalMotion;
  try { localStorage.setItem("xg-quiet-motion", personalMotion ? "1" : "0"); } catch {}
  if (quiet() && animation) finish(true);
  syncMotion();
});
systemMotion.addEventListener("change", () => {
  if (quiet() && animation) finish(!pointer);
  pointer = null;
  syncMotion();
});

const fullscreen = $("#fullscreen");
if (!document.fullscreenEnabled) fullscreen.hidden = true;
fullscreen.addEventListener("click", async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    fullscreen.hidden = true;
  }
});
document.addEventListener("fullscreenchange", () => {
  fullscreen.setAttribute("aria-pressed", String(Boolean(document.fullscreenElement)));
  fullscreen.firstChild.textContent = document.fullscreenElement ? "退出全屏" : "全屏";
});

for (const [chapter, id] of chapters) {
  const tab = link("#" + id, chapter);
  tab.dataset.chapter = chapter;
  $(".chapters").append(tab);
}
const progress = $("#progress");
progress.max = pages.length;
syncMotion();
render();
