"use strict";

window.BookLeaves = (() => {
  const { title, photos, sources } = window.EDITION;
  const clusters = ["leadership", "people", "theory", "people", "security", "solidarity", "security", "solidarity", "leadership"];

  function element(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value) node.textContent = value;
    return node;
  }

  function imageFor(key, className) {
    const [caption, , focus] = photos[key];
    const image = element("img", className);
    image.style.objectPosition = focus;
    image.alt = caption;
    image.src = `assets/${key}.webp`;
    image.decoding = "async";
    image.draggable = false;
    return image;
  }

  function captionFor(key, className) {
    const [caption, source, , author, licenseId = "by-sa"] = photos[key];
    const label = element("figcaption", className, caption);
    label.dataset.source = source;
    if (author) {
      const origin = element("a", "", author);
      origin.href = sources[source][2];
      const license = element("a", "", licenseId === "by" ? "CC BY 4.0" : "CC BY-SA 4.0");
      license.href = `https://creativecommons.org/licenses/${licenseId}/4.0/`;
      for (const link of [origin, license]) {
        link.target = "_blank";
        link.rel = "noopener noreferrer";
      }
      label.append(" · ", origin, " · ", license);
    }
    return label;
  }

  function picture(key, variant = "") {
    const figure = element("figure", `plate ${variant}`);
    figure.append(imageFor(key, "plate-image"), captionFor(key));
    return figure;
  }

  function fusion(items) {
    const diagram = element("div", "fusion");
    const nodes = items.map(([name, description], index) => {
      const node = element("div", `fusion-node fusion-${index}`);
      node.append(element("h3", "", name), element("p", "", description));
      return node;
    });
    const connector = style => {
      const line = element("div", `fusion-connector ${style}`);
      line.setAttribute("aria-hidden", "true");
      line.append(element("span"), element("span"));
      if (style !== "down") line.append(element("i", "fusion-beam"));
      return line;
    };
    const feedback = element("div", "fusion-feedback", "↑ 实践检验与反馈");
    diagram.append(nodes[0], connector("split"), nodes[1], nodes[2],
      connector("merge"), nodes[3], connector("down"), nodes[4], feedback);
    return diagram;
  }

  function renderEntries({ kind, items, start }) {
    if (kind === "numbered") {
      const list = element("ol", "numbered");
      list.start = start;
      for (const [index, name] of items.entries()) {
        const row = element("li");
        const number = element("span", "number", String(start + index).padStart(2, "0"));
        number.setAttribute("aria-hidden", "true");
        number.dataset.cluster = clusters[start + index - 1];
        row.append(number, element("span", "", name));
        list.append(row);
      }
      return list;
    }
    if (kind === "era") {
      const matrix = element("table", "era-matrix");
      const head = matrix.createTHead().insertRow();
      const phase = element("th", "matrix-label", "阶段");
      phase.scope = "col";
      head.append(phase);
      for (const [name, , , , years] of items) {
        const cell = element("th");
        cell.scope = "col";
        cell.append(element("time", "era-date", years), element("span", "", name));
        head.append(cell);
      }
      const body = matrix.createTBody();
      for (const [i, label] of ["任务", "成就", "承接"].entries()) {
        const row = body.insertRow();
        const cell = element("th", "matrix-label", label);
        cell.scope = "row";
        row.append(cell, ...items.map(item => element("td", "", item[i + 1])));
      }
      return matrix;
    }
    if (kind === "pairing") {
      const list = element("dl", "pairing");
      for (const [name, summary, numbers] of items) {
        const row = element("div", "pair");
        const marks = element("span", "pair-marks");
        for (const number of numbers) {
          const mark = element("span", "number", String(number).padStart(2, "0"));
          mark.dataset.cluster = clusters[number - 1];
          marks.append(mark);
        }
        const heading = element("dt");
        heading.append(marks, element("span", "", name));
        row.append(heading, element("dd", "", summary));
        list.append(row);
      }
      return list;
    }
    if (kind === "course") {
      const table = element("table", "course-matrix");
      const head = table.createTHead().insertRow();
      for (const label of ["讲话命题", "教材对读", "在全文中的作用"]) {
        const cell = element("th", "", label);
        cell.scope = "col";
        head.append(cell);
      }
      const body = table.createTBody();
      for (const [name, textbook, role] of items) {
        const row = body.insertRow();
        const heading = element("th", "", name);
        heading.scope = "row";
        row.append(heading, element("td", "", textbook), element("td", "", role));
      }
      return table;
    }
    const list = element("dl", kind === "map" ? "flow chapter-map" : kind);
    for (const [index, [name, summary, interpretation]] of items.entries()) {
      const row = element("div", "entry");
      const term = element("dt");
      if (kind === "map") {
        const link = element("a", "", name);
        link.href = `#${interpretation}`;
        term.append(link);
      } else term.textContent = name;
      const description = element("dd", "", summary);
      row.append(term, description);
      if (kind === "cycle" || kind === "journey") {
        const last = index === items.length - 1;
        if (!last || kind === "cycle") {
          const arrow = element("span", "diagram-arrow", last ? "↺" : "↓");
          arrow.setAttribute("aria-hidden", "true");
          row.append(arrow);
        }
      }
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
      case "fusion": return fusion(block.items);
      default: return renderEntries(block);
    }
  }

  function jacket(node, front) {
    if (front) {
      const artwork = element("figure", "cover-plate");
      artwork.append(imageFor("centenary-square", "cover-art"), captionFor("centenary-square", "cover-credit"));
      const heading = element("h1");
      heading.append(element("span", "", "百年回望，"), element("span", "", "何以开新局"));
      const typography = element("div", "cover-type");
      typography.append(element("p", "cover-date", "1921—2021"), heading);
      const imprint = element("div", "cover-imprint");
      imprint.append(element("p", "cover-series", "经典研读"),
        element("p", "cover-subtitle", "习近平《在庆祝中国共产党成立100周年大会上的讲话》"));
      node.append(artwork, typography, imprint);
      return;
    }
    node.append(element("p", "back-title", title), element("p", "back-line", "以史为鉴，开创未来"));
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

  return { render };
})();
