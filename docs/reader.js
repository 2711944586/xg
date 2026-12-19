"use strict";

const { chapters, photos } = window.REPORT;
const [frontCover, ...chaptersContent] = window.REPORT.pages.map(page => ({ ...page, ...window.SCENES[page.id] }));
const { titlePage, contents, back } = window.WEB_EDITION;
const pages = [frontCover, titlePage, contents, ...chaptersContent, back];
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const book = $("#book");
const spread = $("#spread");
const curl = $("#curl");
const turnEdge = $("#turn-edge");
const castShadow = $("#cast-shadow");
const paperCanvas = $("#paper-renderer");
const panel = $("#panel");
const narrow = matchMedia("(max-width:810px)");
const systemMotion = matchMedia("(prefers-reduced-motion:reduce)");
const motion = $("#motion");
const pad = value => String(value).padStart(2, "0");

let index = indexFromHash();
let animation = null;
let queued = null;
let pointer = null;
let dragFrame = 0;
let paper = null;
try { paper = window.createPaperRenderer(paperCanvas); } catch {}
paperCanvas.addEventListener("webglcontextlost", event => {
  event.preventDefault();
  if (animation?.mesh) finish(!pointer && !animation.preview);
  paper = null;
  pointer = null;
});
const textureCache = new Map();
let textureJob = 0;
let hoverTimer = 0;
let playTimer = 0;
let speed = 1;
let delay = 12000;
let idleTimer = 0;
let personalMotion = false;
try { personalMotion = localStorage.getItem("xg-quiet-motion") === "1"; } catch {}
const quiet = () => systemMotion.matches || personalMotion;

function el(tag, className, value) {
  const item = document.createElement(tag);
  if (className) item.className = className;
  if (value) item.textContent = value;
  return item;
}

function link(url, label) {
  const item = el("a", "", label);
  item.href = url;
  return item;
}

function indexFromHash() {
  const found = pages.findIndex(page => "#" + page.id === location.hash);
  return Math.max(0, found);
}

function photo(name) {
  const [title, , , position] = photos[name];
  const figure = el("figure", "photo-frame");
  const img = el("img");
  img.src = "assets/" + name + ".webp";
  img.alt = title;
  img.draggable = false;
  img.dataset.photo = name;
  img.style.objectPosition = position;
  img.decoding = "async";
  figure.append(img);
  const labels = { archive: "中共一大会址", founding: "1949年开国大典", ladder: "搬迁前", home: "搬迁后", meeting: "虹桥基层立法联系点" };
  if (labels[name]) figure.append(el("figcaption", "", labels[name]));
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
  if (page.quote) return el("blockquote", "pull-quote", page.quote);
  if (type === "contents-page") {
    const list = el("ol", "chapter-list");
    for (const [chapter, id] of chapters) {
      const entry = el("li");
      const anchor = link("#" + id, chapter);
      anchor.append(el("span", "", pad(pages.findIndex(item => item.id === id) + 1)));
      entry.append(anchor);
      list.append(entry);
    }
    return list;
  }
  if (page.table) {
    const table = el("table", "exhibit-table");
    const header = table.createTHead().insertRow();
    header.append(...page.table.head.map(label => el("th", "", label)));
    const body = table.createTBody();
    for (const values of page.table.rows) body.insertRow().append(...values.map(value => el("td", "", value)));
    return table;
  }
  if (page.chart) {
    const list = el("dl", "exhibit-bars");
    for (const [label, value] of page.chart.values) {
      const scale = el("meter");
      scale.max = page.chart.max;
      scale.value = value;
      scale.setAttribute("aria-label", label);
      const row = el("dd", "", String(value) + (page.chart.unit ?? ""));
      row.append(scale);
      list.append(el("dt", "", label), row);
    }
    return list;
  }
  if (page.photo2) {
    const pair = el("div", "photo-pair");
    pair.append(photo(page.photo), photo(page.photo2));
    return pair;
  }
  if (page.photo) return photo(page.photo);
  if (type === "grid" || type === "spirit") {
    const list = el("ol", type === "grid" ? "numbered" : "quad");
    for (const [label, title] of page.items) {
      const item = el("li");
      item.append(el(type === "grid" ? "span" : "strong", "", label));
      if (type === "grid") item.append(el("strong", "", title));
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
  const scene = " scene-" + page.id;
  const left = el("article", "leaf left " + page.layout + scene);
  const right = el("div", "leaf right " + (page.photo ? "visual" : "") + scene);
  const copy = el("div", "leaf-content");
  const view = el("div", "leaf-content");
  const title = el(pageIndex ? "h2" : "h1", "page-title", page.title);
  if (page.layout === "back-cover") {
    left.classList.add("cover-board", "board-back");
    copy.append(el("div", "cover-rule"), title, el("p", "kicker", page.intro));
    left.append(copy);
    right.classList.add("cover-dummy");
    return [left, right];
  }
  copy.append(el("p", "kicker", page.eyebrow ?? page.chapter), title);
  if (page.subtitle) copy.append(el("p", "cover-subtitle", page.subtitle));
  copy.append(el("p", "lead", page.intro));
  if (page.layout === "cover") {
    const button = el("button", "cover-link", "开始翻阅");
    button.type = "button";
    button.dataset.turn = "1";
    button.append(el("span", "", "→"));
    copy.append(button);
  }
  if (page.stats) {
    copy.append(el("p", "metrics-heading", "到2020年底，全国脱贫攻坚成效"));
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
  if (page.layout === "cover") {
    left.classList.add("cover-dummy");
    right.classList.add("cover-board", "board-front");
    right.append(view, copy);
    view.append(photo(page.photo));
    return [left, right];
  }
  view.append(exhibit(page));
  left.append(copy);
  right.append(view);
  return [left, right];
}

function render(direction = 1, turned = false) {
  const page = pages[index];
  const leaves = createLeaves(index);
  spread.classList.toggle("arrive", !quiet());
  spread.classList.toggle("land", turned);
  spread.style.setProperty("--entry-direction", direction);
  book.dataset.scene = page.id;
  book.dataset.closed = index === 0 ? "front" : index === pages.length - 1 ? "back" : "";
  spread.replaceChildren(...leaves);
  if (!book.dataset.closed) {
    for (const picture of $$("#spread img")) {
      picture.tabIndex = 0;
      picture.setAttribute("role", "button");
      picture.setAttribute("aria-label", "放大照片，" + picture.alt);
    }
  }
  setBinding(index);
  progress.value = index + 1;
  progress.style.setProperty("--progress", (index + 1) / pages.length);
  $("#folio").value = pad(index + 1) + " / " + pad(pages.length);
  for (const button of $$(".controls [data-turn], .corner")) {
    const next = index + Number(button.dataset.turn);
    button.disabled = next < 0 || next >= pages.length;
  }
  for (const tab of $$(".chapters a")) {
    if (tab.dataset.chapter === pages[index].chapter) tab.setAttribute("aria-current", "location");
    else tab.removeAttribute("aria-current");
  }
  for (const [i, marker] of $$("#milestones span").entries()) {
    marker.classList.toggle("passed", i <= index);
    marker.classList.toggle("current", i === index);
  }
  for (const nearby of [pages[index - 1], pages[index + 1]]) {
    for (const name of [nearby?.photo, nearby?.photo2]) {
      if (name) new Image().src = "assets/" + name + ".webp";
    }
  }
  queueTextures();
  restartPlayback();
}

function setBinding(position) {
  const travel = position / (pages.length - 1);
  book.style.setProperty("--stack-left", (3 + 17 * travel) + "px");
  book.style.setProperty("--stack-right", (20 - 17 * travel) + "px");
  book.style.setProperty("--cover-shift", (position === 0 ? -25 : position === pages.length - 1 ? 25 : 0) + "%");
  book.style.setProperty("--board-left", position === 0 ? "0" : "1");
  book.style.setProperty("--board-right", position === pages.length - 1 ? "0" : "1");
}

function texture(pageIndex, side, single, width, height) {
  const key = [pageIndex, side, single, width, height].join(":");
  if (textureCache.has(key)) return textureCache.get(key);
  const leaves = createLeaves(pageIndex);
  const stage = el("div", "spread texture-stage");
  stage.style.width = (single ? width : width * 2) + "px";
  stage.style.height = height + "px";
  stage.append(...leaves);
  book.append(stage);
  try {
    const picture = window.rasterizePaper(single ? stage : leaves[side], width, height);
    textureCache.set(key, picture);
    if (textureCache.size > 14) textureCache.delete(textureCache.keys().next().value);
    return picture;
  } finally {
    stage.remove();
  }
}

function queueTextures() {
  clearTimeout(textureJob);
  if (!paper || quiet() || narrow.matches) return;
  const current = index;
  textureJob = setTimeout(async () => {
    const nearby = [current, current - 1, current + 1].filter(value => pages[value]);
    const imageNames = nearby.flatMap(value => [pages[value].photo, pages[value].photo2]).filter(Boolean);
    await document.fonts.ready;
    await Promise.all(imageNames.map(name => {
      const i = new Image();
      i.src = "assets/" + name + ".webp";
      return i.decode().catch(() => {});
    }));
    for (const pageIndex of nearby) {
      if (current !== index || animation) break;
      await new Promise(resolve => setTimeout(resolve, 25));
      if (current !== index || animation || !paper) break;
      for (const side of [0, 1]) texture(pageIndex, side, false, book.clientWidth / 2, book.clientHeight);
    }
  }, 360);
}

function setIndex(next, historyMode, turned = false) {
  const direction = next > index ? 1 : -1;
  index = next;
  if (historyMode && location.hash !== "#" + pages[next].id) {
    history[historyMode + "State"](null, "", "#" + pages[next].id);
  }
  render(direction, turned);
  if (narrow.matches && window.scrollY > 0) {
    window.scrollTo({ top: 0, behavior: quiet() ? "instant" : "smooth" });
  }
}

function makeFace(content, className, width, height, offset) {
  const face = el("div", "face " + className);
  const canvas = content.cloneNode(true);
  canvas.removeAttribute("id");
  canvas.classList.remove("arrive", "land");
  canvas.style.width = width + "px";
  canvas.style.height = height + "px";
  canvas.style.left = -offset + "px";
  face.append(canvas);
  return face;
}

function prepare(next, historyMode, preview = false) {
  // Spread turns pivot at the binding. A narrow viewport uses one continuous leaf.
  const forward = next > index;
  const single = narrow.matches;
  const width = book.clientWidth / (single ? 1 : 2);
  const height = book.clientHeight;
  const count = single ? 16 : 26;
  const stripWidth = width / count;
  const under = el("div", "under");
  under.inert = true;
  under.setAttribute("aria-hidden", "true");
  if (!single) under.style.setProperty(forward ? "--shade-left" : "--shade-right", width + "px");
  const target = createLeaves(next);
  const side = forward ? 1 : 0;
  const hard = index === 0 || index === pages.length - 1 || next === 0 || next === pages.length - 1;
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
  let mesh = false;
  if (paper?.ready && !single) {
    try {
      const start = texture(index, side, single, width, height);
      const end = texture(next, 1 - side, single, width, height);
      mesh = paper.begin(start, end, { width, height, bookWidth: book.clientWidth, forward, single, hard, preview });
    } catch { paper.clear(); }
  }
  // A leaf is a series of tangent planes. Each face crops the same full-size page.
  for (let i = 0; !mesh && i < count; i++) {
    const strip = el("div", "strip");
    const offset = stripWidth * (forward ? i : count - 1 - i);
    strip.style.width = stripWidth + .8 + "px";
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
  book.classList.toggle("hard-turn", hard);
  book.classList.toggle("preview-turn", preview);
  book.dataset.direction = forward ? "next" : "previous";
  book.dataset.engine = mesh ? "webgl" : "css";
  animation = { next, historyMode, forward, single, width, stripWidth, under, strips, front, mesh, hard, preview, p: 0, frame: 0, cornerOffset: 0 };
  paint(0);
  return animation;
}

function paint(progressValue) {
  const { forward, single, width, strips, stripWidth, hard, preview } = animation;
  animation.p = progressValue;
  const direction = forward ? 1 : -1;
  const hinge = single ? (forward ? 0 : width) : width;
  const bend = Math.sin(Math.PI * progressValue);
  let x = hinge;
  let z = .15;
  const phase = preview ? Math.PI * progressValue : Math.acos(1 - 2 * progressValue);
  const tilt = bend * animation.cornerOffset * .0011;
  if (animation.mesh) {
    ({ x, z } = paper.paint(progressValue, animation.cornerOffset));
  } else for (const [i, strip] of strips.entries()) {
    const u = (i + .5) / strips.length;
    const theta = phase + (hard ? 0 : bend * (u - .44) * 1.83);
    const dx = x - (forward ? 0 : stripWidth + .8);
    const lift = bend * u * animation.cornerOffset * .28;
    strip.style.transform = "translate3d(" + dx + "px," + lift + "px," + z + "px) rotateY(" +
      -direction * theta + "rad) skewX(" + tilt * u + "rad)";
    const lighting = Math.abs(Math.cos(theta - .45));
    strip.style.setProperty("--shade", (bend * (.04 + .32 * (1 - lighting))).toFixed(3));
    strip.style.setProperty("--light", (bend * lighting * .16).toFixed(3));
    x += direction * Math.cos(theta) * stripWidth;
    z += Math.sin(theta) * stripWidth;
  }
  const shadowX = Math.max(0, Math.min(single ? width : width * 2, x));
  animation.under.style.setProperty("--fold-shadow", (.88 * bend).toFixed(3));
  animation.under.style.setProperty("--shadow-x", shadowX + "px");
  animation.under.style.setProperty("--shadow-size", (32 + bend * 132) + "px");
  castShadow.style.setProperty("--cast-x", (shadowX + Math.max(0, z) * .12) + "px");
  castShadow.style.setProperty("--cast-width", (12 + Math.max(0, z) * .21) + "px");
  castShadow.style.opacity = String(.47 * bend);
  turnEdge.style.transform = "translate3d(" + x + "px," + (bend * animation.cornerOffset * .28) + "px," + z + "px) skewX(" + tilt + "rad)";
  turnEdge.style.opacity = String((hard ? .84 : .33) * bend);
  const position = index + (animation.next - index) * progressValue;
  if (!preview) {
    setBinding(position);
    const from = index === 0 ? -25 : index === pages.length - 1 ? 25 : 0;
    const target = animation.next === 0 ? -25 : animation.next === pages.length - 1 ? 25 : 0;
    book.style.setProperty("--cover-shift", (from + (target - from) * progressValue) + "%");
    const fade = p => Math.min(1, Math.max(0, (p - .54) / .31));
    if (index === 0 || animation.next === 0) book.style.setProperty("--board-left", fade(index === 0 ? progressValue : 1 - progressValue));
    if (index === pages.length - 1 || animation.next === pages.length - 1) {
      book.style.setProperty("--board-right", fade(index === pages.length - 1 ? progressValue : 1 - progressValue));
    }
  }
}

function finish(commit) {
  if (!animation) return;
  const { frame, front, under, next, historyMode } = animation;
  cancelAnimationFrame(frame);
  front.style.visibility = "";
  under.remove();
  curl.replaceChildren();
  paper?.clear();
  book.classList.remove("turning", "hard-turn", "preview-turn");
  turnEdge.style.opacity = "0";
  castShadow.style.opacity = "0";
  animation = null;
  if (commit) setIndex(next, historyMode, true);
  else setBinding(index);
  if (queued) {
    const [target, mode] = queued;
    queued = null;
    go(target, mode);
  }
}

function settle(commit, flickSpeed = 0) {
  const start = animation.p;
  const end = commit ? 1 : 0;
  const startTime = performance.now();
  const distance = Math.abs(end - start);
  const normalDuration = animation.hard ? 1450 : 1040;
  const duration = (commit ? (290 + (normalDuration - 290) * distance) : 260 + 260 * distance) /
    (speed * (1 + Math.min(1.6, Math.abs(flickSpeed)) * .6));
  const momentum = Math.min(2.4, Math.abs(flickSpeed) * .95);
  const step = now => {
    const t = Math.min(1, (now - startTime) / duration);
    const eased = t * t * t * (10 + t * (-15 + 6 * t)) + momentum * t * (1 - t) ** 3;
    paint(start + (end - start) * eased);
    if (t < 1) animation.frame = requestAnimationFrame(step);
    else finish(commit);
  };
  animation.frame = requestAnimationFrame(step);
}

function go(next, mode = "push") {
  if (next < 0 || next >= pages.length) return;
  clearTimeout(hoverTimer);
  if (animation?.preview) finish(false);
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
  return (queued?.[0] ?? (animation && !animation.preview ? animation.next : index)) + amount;
}

function showPanel(kind) {
  clearTimeout(playTimer);
  $("#panel-title").textContent = { contents: "演示目录", downloads: "汇报材料", settings: "演示设置", reading: "放大阅读" }[kind];
  if (kind === "settings") {
    const options = el("div", "settings-list");
    for (const [label, choices, value, setValue] of [
      ["翻页速度", [[.8, "舒缓"], [1, "标准"], [1.35, "较快"]], speed, value => { speed = value; }],
      ["自动播放间隔", [[8000, "8 秒"], [12000, "12 秒"], [20000, "20 秒"]], delay, value => { delay = value; }]
    ]) {
      const row = el("label", "", label);
      const select = el("select");
      for (const [number, name] of choices) {
        const option = el("option", "", name);
        option.value = number;
        select.append(option);
      }
      select.value = value;
      select.addEventListener("change", () => setValue(Number(select.value)));
      row.append(select);
      options.append(row);
    }
    const zoom = el("button", "panel-action", "放大阅读本页");
    zoom.addEventListener("click", () => showPanel("reading"));
    const changeMotion = el("button", "panel-action");
    const updateMotion = () => {
      changeMotion.textContent = quiet() ? "已减少动态效果" : "减少动态效果";
      changeMotion.setAttribute("aria-pressed", String(quiet()));
      changeMotion.disabled = systemMotion.matches;
    };
    changeMotion.addEventListener("click", () => { motion.click(); updateMotion(); });
    updateMotion();
    options.append(zoom, changeMotion);
    $("#panel-content").replaceChildren(options);
    if (!panel.open) panel.showModal();
    return;
  }
  if (kind === "reading") {
    const zoom = el("div", "zoom-content");
    zoom.append(...createLeaves(index));
    $("#panel-content").replaceChildren(zoom);
    if (!panel.open) panel.showModal();
    return;
  }
  const list = el("ul", "panel-list");
  const add = (anchor, description) => {
    const row = el("li");
    row.append(anchor);
    if (description) row.append(el("p", "", description));
    list.append(row);
  };
  if (kind === "contents") {
    const form = el("form", "jump-form");
    const label = el("label", "", "页码");
    const number = el("input");
    number.type = "number";
    number.required = true;
    number.min = 1;
    number.max = pages.length;
    number.value = index + 1;
    label.append(number);
    form.append(label, el("button", "panel-action", "跳转"));
    form.addEventListener("submit", event => {
      event.preventDefault();
      panel.close();
      go(number.valueAsNumber - 1);
    });
    pages.forEach((page, i) => {
      const anchor = link("#" + page.id, page.title.replace("\n", " "));
      anchor.prepend(el("span", "", pad(i + 1)));
      add(anchor);
    });
    $("#panel-content").replaceChildren(form, list);
  } else {
    add(link("materials/百年回望何以开新局.pptx", "下载 PowerPoint"), window.REPORT.pages.length + " 页，正文可编辑，演讲者备注与讲稿对应。");
    add(link("materials/百年回望何以开新局讲稿.docx", "下载 Word 讲稿"), "附逐页提示和课堂讨论问题。");
    $("#panel-content").replaceChildren(list);
  }
  panel.showModal();
}

function showPhoto(img) {
  clearTimeout(playTimer);
  const original = el("img", "zoom-photo");
  original.src = img.currentSrc || img.src;
  original.alt = img.alt;
  $("#panel-title").textContent = img.alt;
  $("#panel-content").replaceChildren(original);
  if (!panel.open) panel.showModal();
}

document.addEventListener("click", event => {
  if (event.target.matches("#spread img[data-photo]") && !animation && !book.dataset.closed) showPhoto(event.target);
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
  clearTimeout(hoverTimer);
  if (animation?.preview) finish(false);
  if (animation || event.button !== 0 || quiet() || !event.isPrimary) return;
  const corner = event.target.closest(".corner");
  if (!corner && (event.pointerType === "mouse" || event.target.closest("button,a"))) return;
  pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, direction: Number(corner?.dataset.turn),
    last: event.clientX, time: event.timeStamp, velocity: 0 };
});

for (const corner of $$(".corner")) {
  corner.addEventListener("pointerenter", event => {
    if (event.pointerType !== "mouse" || narrow.matches || quiet() || animation || corner.disabled || book.dataset.closed) return;
    hoverTimer = setTimeout(() => {
      if (pointer || animation || panel.open) return;
      prepare(index + Number(corner.dataset.turn), "push", true);
      animation.cornerOffset = -85;
      const start = performance.now();
      const tease = now => {
        const t = Math.min(1, (now - start) / 330);
        paint(.072 * (1 - (1 - t) ** 3));
        if (t < 1) animation.frame = requestAnimationFrame(tease);
      };
      animation.frame = requestAnimationFrame(tease);
    }, 180);
  });
  corner.addEventListener("pointerleave", () => {
    clearTimeout(hoverTimer);
    if (!animation?.preview) return;
    cancelAnimationFrame(animation.frame);
    settle(false);
  });
}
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
  const elapsed = event.timeStamp - pointer.time;
  if (elapsed > 0) pointer.velocity = (pointer.last - event.clientX) * pointer.direction / elapsed;
  pointer.time = event.timeStamp;
  pointer.last = event.clientX;
  pointer.proposedOffset = Math.max(-110, Math.min(110, event.clientY - pointer.y));
  pointer.proposedProgress = Math.min(.98, Math.max(0, dx * pointer.direction / (animation.width * .92)));
  if (!dragFrame) dragFrame = requestAnimationFrame(paintDrag);
});
function paintDrag() {
  dragFrame = 0;
  if (!animation || !pointer) return;
  animation.cornerOffset = pointer.proposedOffset;
  paint(pointer.proposedProgress);
}
function release(event) {
  if (event.pointerId !== pointer?.id) return;
  if (animation) {
    cancelAnimationFrame(dragFrame);
    paintDrag();
    const distance = (pointer.x - pointer.last) * pointer.direction;
    if (book.hasPointerCapture(event.pointerId)) book.releasePointerCapture(event.pointerId);
    const flick = distance > 35 && event.timeStamp - pointer.time < 90 && pointer.velocity > .5;
    const commit = event.type !== "pointercancel" && (animation.p > .25 || flick);
    settle(commit, flick ? pointer.velocity : 0);
  }
  pointer = null;
}
window.addEventListener("pointerup", release);
window.addEventListener("pointercancel", release);

document.addEventListener("keydown", event => {
  if (panel.open || event.altKey || event.ctrlKey || event.metaKey || event.target.matches("input,textarea,select")) return;
  if ((event.key === "Enter" || event.key === " ") && event.target.matches("#spread img[role='button']")) {
    event.preventDefault();
    showPhoto(event.target);
    return;
  }
  const destinations = { ArrowRight: relative(1), ArrowLeft: relative(-1), PageDown: relative(1),
    PageUp: relative(-1), Home: 0, End: pages.length - 1 };
  if (event.key in destinations) {
    event.preventDefault();
    go(destinations[event.key]);
  }
});
window.addEventListener("hashchange", () => go(indexFromHash(), ""));
window.addEventListener("resize", () => {
  cancelAnimationFrame(dragFrame);
  dragFrame = 0;
  if (animation) finish(!pointer && !animation.preview);
  pointer = null;
  textureCache.clear();
  queueTextures();
});

function syncMotion() {
  motion.setAttribute("aria-pressed", String(quiet()));
  motion.disabled = systemMotion.matches;
  document.documentElement.classList.toggle("quiet-motion", quiet());
  if (quiet()) spread.classList.remove("arrive");
}
motion.addEventListener("click", () => {
  personalMotion = !personalMotion;
  try { localStorage.setItem("xg-quiet-motion", personalMotion ? "1" : "0"); } catch {}
  if (quiet() && animation) finish(!pointer && !animation.preview);
  pointer = null;
  syncMotion();
});
systemMotion.addEventListener("change", () => {
  if (quiet() && animation) finish(!pointer && !animation.preview);
  pointer = null;
  syncMotion();
});

const fullscreen = $("#fullscreen");
const autoplay = $("#play");
function stopPlayback() {
  clearTimeout(playTimer);
  autoplay.setAttribute("aria-pressed", "false");
  autoplay.setAttribute("aria-label", "自动播放");
  autoplay.title = "自动播放";
  autoplay.textContent = "▷";
}
function restartPlayback() {
  clearTimeout(playTimer);
  if (autoplay.getAttribute("aria-pressed") !== "true" || panel.open || document.hidden) return;
  if (index === pages.length - 1) return stopPlayback();
  playTimer = setTimeout(() => go(relative(1)), delay);
}
autoplay.addEventListener("click", () => {
  if (autoplay.getAttribute("aria-pressed") === "true") return stopPlayback();
  autoplay.setAttribute("aria-pressed", "true");
  autoplay.setAttribute("aria-label", "暂停自动播放");
  autoplay.title = "暂停自动播放";
  autoplay.textContent = "Ⅱ";
  if (index === pages.length - 1) go(0);
  else restartPlayback();
});
panel.addEventListener("close", restartPlayback);
document.addEventListener("visibilitychange", restartPlayback);

function showChrome() {
  document.body.classList.remove("chrome-idle");
  clearTimeout(idleTimer);
  if (document.fullscreenElement) {
    idleTimer = setTimeout(() => {
      if (!panel.open && !document.activeElement.matches(":focus-visible")) document.body.classList.add("chrome-idle");
    }, 3000);
  }
}
document.addEventListener("pointermove", showChrome, { passive: true });
document.addEventListener("keydown", showChrome);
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
  showChrome();
});

for (const [chapter, id] of chapters) {
  const tab = link("#" + id, chapter);
  tab.dataset.chapter = chapter;
  $(".chapters").append(tab);
}
const progress = $("#progress");
progress.max = pages.length;
$("#milestones").append(...pages.map(() => el("span")));
syncMotion();
render();
