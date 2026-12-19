
"use strict";

window.rasterizePaper = function(element, width, height) {
  const canvas = document.createElement("canvas");
  const scale = Math.min(2, Math.max(1.4, devicePixelRatio));
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d", { alpha: false });
  ctx.scale(scale, scale);
  const bounds = element.getBoundingClientRect();
  ctx.fillStyle = "#f2eadd";
  ctx.fillRect(0, 0, width, height);

  function rect(node) {
    const box = node.getBoundingClientRect();
    return { x: box.x - bounds.x, y: box.y - bounds.y, w: box.width, h: box.height };
  }

  function photo(node, box, style) {
    if (!node.complete || !node.naturalWidth || !box.w || !box.h) return;
    const ratio = style.objectFit === "contain"
      ? Math.min(box.w / node.naturalWidth, box.h / node.naturalHeight)
      : Math.max(box.w / node.naturalWidth, box.h / node.naturalHeight);
    const [left, top] = style.objectPosition.split(" ").map(value => parseFloat(value) / 100);
    const w = ratio * node.naturalWidth;
    const h = ratio * node.naturalHeight;
    ctx.save();
    ctx.beginPath();
    ctx.rect(box.x, box.y, box.w, box.h);
    ctx.clip();
    ctx.drawImage(node, box.x + (box.w - w) * left, box.y + (box.h - h) * top, w, h);
    ctx.restore();
  }

  function text(textNode, style) {
    const value = textNode.nodeValue;
    if (!value.trim()) return;
    ctx.font = style.fontWeight + " " + style.fontSize + " " + style.fontFamily;
    ctx.fillStyle = style.color;
    ctx.textBaseline = "alphabetic";
    const sample = ctx.measureText("国Ag");
    const baseline = ((sample.fontBoundingBoxAscent || 0) - (sample.fontBoundingBoxDescent || 0)) / 2;
    const range = document.createRange();
    for (let start = 0; start < value.length;) {
      const char = String.fromCodePoint(value.codePointAt(start));
      range.setStart(textNode, start);
      start += char.length;
      if (!char.trim()) continue;
      range.setEnd(textNode, start);
      const box = range.getBoundingClientRect();
      if (box.width) ctx.fillText(char, box.x - bounds.x, box.y - bounds.y + box.height / 2 + baseline);
    }
  }

  function paint(node) {
    const style = getComputedStyle(node);
    if (style.display === "none" || style.visibility === "hidden") return;
    const box = rect(node);
    if (style.backgroundColor !== "rgba(0, 0, 0, 0)" && style.backgroundColor !== "transparent") {
      ctx.fillStyle = style.backgroundColor;
      ctx.fillRect(box.x, box.y, box.w, box.h);
    }
    if (node.classList.contains("leaf") && style.backgroundImage.startsWith("radial-gradient")) {
      const colors = style.backgroundImage.match(/rgba?\([^)]+\)/g);
      if (colors?.length) {
        const gradient = ctx.createRadialGradient(box.w * .2, box.y, 0, box.w * .3, box.y + box.h * .24, box.w * 1.35);
        colors.forEach((color, index) => gradient.addColorStop(index / Math.max(1, colors.length - 1), color));
        ctx.fillStyle = gradient;
        ctx.fillRect(box.x, box.y, box.w, box.h);
      }
    }
    const line = parseFloat(style.borderTopWidth);
    if (line) {
      ctx.fillStyle = style.borderTopColor;
      ctx.fillRect(box.x, box.y, box.w, line);
    }
    if (node.tagName === "IMG") photo(node, box, style);
    for (const child of node.childNodes) {
      if (child.nodeType === Node.ELEMENT_NODE) paint(child);
      else if (child.nodeType === Node.TEXT_NODE) text(child, style);
    }
    if (node.classList.contains("photo-frame") && node.closest(".board-front")) {
      const tint = ctx.createLinearGradient(0, box.y + box.h, 0, box.y);
      tint.addColorStop(.01, "#251118");
      tint.addColorStop(.28, "#351a1ef2");
      tint.addColorStop(.64, "#391d223c");
      tint.addColorStop(.83, "#391d2200");
      ctx.fillStyle = tint;
      ctx.fillRect(box.x, box.y, box.w, box.h);
    }
  }

  paint(element);
  return canvas;
};
