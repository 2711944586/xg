"use strict";

window.PaperTexture = (() => {
  const [paper, cloth] = ["paper-grain.webp", "cloth-grain.webp?v=10"].map(path => {
    const texture = new Image();
    texture.src = `assets/${path}`;
    return texture;
  });
  let loading;
  let ready = false;

  function prepare() {
    if (!loading) loading = Promise.all([
      ...[paper, cloth].map(texture => texture.decode().catch(() => {})),
      document.fonts.load('600 32px "Edition Serif"', "百年回望"),
      document.fonts.load('750 60px "Edition Serif"', "何以开新局"),
      document.fonts.load('850 60px "Edition Serif"', "百年回望，何以开新局"),
      document.fonts.load('400 20px "Edition Sans"', "经典研读"),
      document.fonts.load('650 20px "Edition Sans"', "中国特色社会主义"),
    ]).catch(() => {}).then(async () => {
      await document.fonts.ready;
      ready = true;
    });
    return loading;
  }

  function rasterize(element) {
    const canvas = document.createElement("canvas");
    const bounds = element.getBoundingClientRect();
    const scale = Math.min(1.85, Math.max(1.34, devicePixelRatio));
    canvas.width = Math.ceil(bounds.width * scale);
    canvas.height = Math.ceil(bounds.height * scale);
    const ctx = canvas.getContext("2d", { alpha: false });
    ctx.scale(scale, scale);
    const jacket = element.classList.contains("jacket");
    const grain = jacket ? cloth : paper;
    const { width, height } = bounds;
    ctx.fillStyle = getComputedStyle(element).backgroundColor;
    ctx.fillRect(0, 0, width, height);
    if (grain.complete && grain.naturalWidth) {
      const background = ctx.createPattern(grain, "repeat");
      const left = element.classList.contains("leaf-left");
      const textureScale = (jacket ? 540 : 720) / grain.naturalWidth;
      const offsetX = jacket || left ? (width - textureScale * grain.naturalWidth) / 2 : 160;
      const offsetY = jacket || left ? (height - textureScale * grain.naturalHeight) / 2 : 280;
      background.setTransform(new DOMMatrix().translate(offsetX, offsetY).scale(textureScale));
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, width, height);
    }

    const range = document.createRange();
    const tracked = new Map();
    function showText(node, style) {
      const text = node.nodeValue;
      if (!text.trim()) return;
      const font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      ctx.font = font;
      ctx.fillStyle = style.color;
      ctx.textBaseline = "alphabetic";
      if (!tracked.has(font)) {
        const metric = ctx.measureText("国Ay");
        tracked.set(font, (metric.fontBoundingBoxAscent - metric.fontBoundingBoxDescent) / 2 || parseFloat(style.fontSize) * .33);
      }
      for (let offset = 0; offset < text.length;) {
        range.setStart(node, offset);
        const char = String.fromCodePoint(text.codePointAt(offset));
        offset += char.length;
        if (!char.trim()) continue;
        range.setEnd(node, offset);
        const rect = range.getBoundingClientRect();
        if (!rect.width || !rect.height) continue;
        const x = rect.left - bounds.left;
        const y = rect.top - bounds.top + rect.height / 2;
        ctx.fillText(char, x, y + tracked.get(font));
        if (style.textDecorationLine.includes("underline")) ctx.fillRect(x, y + rect.height * .47, rect.width, .7);
      }
    }

    function showImage(node, style, x, y, w, h) {
      if (!node.complete || !node.naturalWidth || !w || !h) return;
      const fit = style.objectFit === "contain" ? Math.min : Math.max;
      const ratio = fit(w / node.naturalWidth, h / node.naturalHeight);
      const [left, top] = style.objectPosition.split(" ").map(value => parseFloat(value) / 100);
      const iw = node.naturalWidth * ratio;
      const ih = node.naturalHeight * ratio;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.filter = style.filter;
      ctx.drawImage(node, x + (w - iw) * left, y + (h - ih) * top, iw, ih);
      ctx.restore();
    }

    function showElement(node) {
      const style = getComputedStyle(node);
      const box = node.getBoundingClientRect();
      if (style.visibility === "hidden" || style.display === "none" || (box.width <= 1 && box.height <= 1)) return;
      const x = box.x - bounds.x, y = box.y - bounds.y, w = box.width, h = box.height;
      if (node !== element && style.backgroundColor !== "rgba(0, 0, 0, 0)") {
        ctx.fillStyle = style.backgroundColor;
        ctx.fillRect(x, y, w, h);
      }
      if (["Top", "Right", "Bottom", "Left"].some(side => parseFloat(style[`border${side}Width`]))) {
        for (const [side, dx, dy, horizontal] of [["Top", 0, 0, true], ["Right", w, 0, false], ["Bottom", 0, h, true], ["Left", 0, 0, false]]) {
          const weight = parseFloat(style[`border${side}Width`]);
          if (!weight) continue;
          ctx.fillStyle = style[`border${side}Color`];
          ctx.fillRect(x + dx - (dx ? weight : 0), y + dy - (dy ? weight : 0), horizontal ? w : weight, horizontal ? weight : h);
        }
      }
      if (node instanceof HTMLImageElement) showImage(node, style, x, y, w, h);
      for (const child of node.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) showText(child, style);
        if (child.nodeType === Node.ELEMENT_NODE) showElement(child);
      }
    }

    showElement(element);
    if (!jacket) {
      const left = element.classList.contains("leaf-left");
      const gutter = left ? width : 0;
      const light = ctx.createLinearGradient(gutter, 0, left ? 0 : width, 0);
      for (const [fraction, color] of [
        [0, "#4930224d"], [.0165, "#68483225"], [.033, "#9c7f5812"],
        [.068, "#fff9e94a"], [.14, "#fff9e900"],
      ]) light.addColorStop(fraction, color);
      ctx.fillStyle = light;
      ctx.fillRect(0, 0, width, height);
    }
    return canvas;
  }

  return { prepare, rasterize, get ready() { return ready; } };
})();
