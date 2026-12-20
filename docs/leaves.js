"use strict";

window.BookLeaves = (() => {
  const { title, photos, sources } = window.EDITION;

  function element(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value) node.textContent = value;
    return node;
  }

  function picture(key, variant = "") {
    const [caption, source, focus] = photos[key];
    const figure = element("figure", `plate ${variant}`);
    const image = element("img", "plate-image");
    image.style.objectPosition = focus;
    image.alt = caption;
    image.src = `assets/${key}.webp`;
    image.decoding = "async";
    image.draggable = false;
    const label = element("figcaption", "", caption);
    label.dataset.source = source;
    figure.append(image, label);
    return figure;
  }

  function renderEntries({ kind, items, start }) {
    if (kind === "references") {
      const list = element("ul", "references");
      for (const key of items) {
        const [name, detail, address] = sources[key];
        const item = element("li");
        const link = element("a", "", name);
        link.href = address;
        item.append(link, element("span", "source-detail", detail));
        list.append(item);
      }
      return list;
    }
    if (kind === "numbered") {
      const list = element("ol", "numbered");
      list.start = start;
      for (const [index, name] of items.entries()) {
        const row = element("li");
        const number = element("span", "number", String(start + index).padStart(2, "0"));
        number.setAttribute("aria-hidden", "true");
        row.append(number, element("span", "", name));
        list.append(row);
      }
      return list;
    }
    if (kind === "era") {
      const strip = element("ol", "era");
      for (const [name, summary, key, years] of items) {
        const row = element("li", "era-entry");
        row.append(picture(key, "era-image"), element("p", "era-date", years),
          element("h3", "", name), element("p", "", summary));
        strip.append(row);
      }
      return strip;
    }
    const list = element("dl", kind === "map" ? "flow chapter-map" : kind);
    for (const [name, summary, interpretation] of items) {
      const row = element("div", "entry");
      const term = element("dt");
      if (kind === "map") {
        const link = element("a", "", name);
        link.href = `#${interpretation}`;
        term.append(link);
      } else term.textContent = name;
      const description = element("dd", "", summary);
      row.append(term, description);
      if (interpretation && kind !== "map") row.append(element("dd", "interpretation", interpretation));
      list.append(row);
    }
    return list;
  }

  function renderBlock(block) {
    const { kind, value, label } = block;
    switch (kind) {
      case "title": return element("h2", "page-title", value);
      case "small-heading": return element("h3", "small-heading", value);
      case "folio-date": return element("p", "folio-date", value);
      case "lead": return element("p", "lead", value);
      case "prose": {
        const paragraph = element("p", "prose");
        if (label) paragraph.append(element("strong", "prose-label", label));
        paragraph.append(value);
        return paragraph;
      }
      case "quote": {
        const quotation = element("figure", "quotation-block");
        const body = element("blockquote");
        for (const line of value.split("\n")) body.append(element("p", "", line));
        quotation.append(element("figcaption", "", label), body);
        return quotation;
      }
      case "photo": return picture(block.key, block.variant);
      case "gallery": {
        const gallery = element("div", `gallery ${block.variant}`);
        gallery.append(...block.keys.map(key => picture(key)));
        return gallery;
      }
      default: return renderEntries(block);
    }
  }

  function jacket(node, front) {
    if (front) {
      const heading = element("h1");
      heading.append(element("span", "", "百年回望，"), element("span", "", "何以开新局"));
      node.append(element("p", "cover-series", "经典研读"), heading,
        element("p", "cover-subtitle", "习近平《在庆祝中国共产党成立100周年大会上的讲话》"),
        picture("plaza", "cover-plate"), element("p", "cover-date", "二〇二一年七月一日"));
      return;
    }
    node.append(element("p", "back-title", title), element("p", "back-line", "由百年奋斗的历史条件，理解继续前行的要求。"));
  }

  function render(page, side) {
    const specification = page[side];
    const node = element("section", `leaf leaf-${side}`);
    if (!specification) {
      node.classList.add("empty");
      node.setAttribute("aria-hidden", "true");
    } else if (specification.style === "cover" || specification.style === "back") {
      node.classList.add("jacket", specification.style);
      jacket(node, specification.style === "cover");
    } else {
      node.classList.add(...specification.style.split(" "));
      node.append(...specification.blocks.map(renderBlock));
    }
    return node;
  }

  function images(page) {
    const keys = new Set();
    for (const side of ["left", "right"]) {
      const leaf = page?.[side];
      if (!leaf) continue;
      if (leaf.style === "cover") keys.add("plaza");
      for (const { kind, key, keys: group, items } of leaf.blocks) {
        if (kind === "photo") keys.add(key);
        if (kind === "gallery") group.forEach(value => keys.add(value));
        if (kind === "era") items.forEach(item => keys.add(item[2]));
      }
    }
    return keys;
  }

  return { render, images };
})();
