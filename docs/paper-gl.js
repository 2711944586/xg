"use strict";

window.createPaperRenderer = function createPaperRenderer(paper, shadow) {
  const gl = paper.getContext("webgl", { alpha: true, antialias: true, depth: true });
  if (!gl) return null;
  const { fit, frame, program, projection, view } = window.BookModel;
  const shade = shadow.getContext("2d");
  const driver = gl.getExtension("WEBGL_debug_renderer_info");
  const lightweight = driver && /swiftshader|llvmpipe|software rasterizer/i.test(gl.getParameter(driver.UNMASKED_RENDERER_WEBGL));
  const columns = lightweight ? 48 : 80;
  const rows = lightweight ? 16 : 26;
  const rowSize = columns + 1;
  const count = rowSize * (rows + 1);
  const stride = 8;
  const outline = [];
  const cell = (row, column) => row * rowSize + column;
  const index = (row, column) => cell(row, column) * stride;
  for (let column = 0; column <= columns; column++) outline.push(cell(0, column));
  for (let row = 1; row <= rows; row++) outline.push(cell(row, columns));
  for (let column = columns - 1; column >= 0; column--) outline.push(cell(rows, column));
  for (let row = rows - 1; row >= 0; row--) outline.push(cell(row, 0));
  const points = new Float32Array((count + (outline.length - 1) * 6) * stride);
  const triangles = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      const a = cell(row, col);
      const b = cell(row + 1, col);
      triangles.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }

  const renderer = program(gl, shaderVertex(), shaderFragment());
  gl.useProgram(renderer);
  gl.enable(gl.DEPTH_TEST);
  const indices = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(triangles), gl.STATIC_DRAW);
  const mesh = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh);
  gl.bufferData(gl.ARRAY_BUFFER, points.byteLength, gl.DYNAMIC_DRAW);
  for (const [name, length, offset] of [["aPoint", 3, 0], ["aUV", 2, 3], ["aNormal", 3, 5]]) {
    const location = gl.getAttribLocation(renderer, name);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, length, gl.FLOAT, false, stride * 4, offset * 4);
  }
  const uniform = name => gl.getUniformLocation(renderer, name);
  const motionUniform = uniform("uMotion");
  const edgeUniform = uniform("uEdge");
  const directionUniform = uniform("uForward");
  const offsetUniform = uniform("uOffset");
  const textures = ["uFront", "uBack"].map((name, slot) => {
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + slot);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.uniform1i(uniform(name), slot);
    return texture;
  });

  let geometry;
  function begin(front, back, options) {
    if (gl.isContextLost()) return false;
    const f = frame(options.width, options.height);
    const density = Math.min(devicePixelRatio || 1, lightweight ? 1 : 1.45);
    const shadowScale = lightweight ? .32 : .49;
    geometry = { ...f, ...options, shadowScale };
    fit(paper, f, density);
    fit(shadow, f, shadowScale);
    view(gl, renderer, f, paper);
    gl.uniform1i(directionUniform, options.forward ? 1 : 0);
    for (const [slot, face] of [front, back].entries()) {
      gl.activeTexture(gl.TEXTURE0 + slot);
      gl.bindTexture(gl.TEXTURE_2D, textures[slot]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, face);
    }
    return true;
  }

  function fold(progress, offset, peel = 0) {
    const locality = Math.exp(-15 * offset * offset);
    if (!geometry.hard) {
      progress -= (1 - locality) * .036 * Math.sin(Math.PI * progress) * (1 - 2 * progress);
    }
    const rotation = progress * Math.PI;
    const swing = Math.sin(rotation);
    const wave = Math.sin(Math.PI * Math.pow(progress, .73));
    const { hard } = geometry;
    const corner = hard ? 0 : peel * locality * Math.max(0, 1 - progress * 9);
    return {
      start: hard ? 1 : .83 - .49 * wave + offset * .23 * swing - .055 * corner,
      angle: hard ? rotation : rotation - .43 * wave * (1 - progress),
      radius: Math.max(.15, (.35 + .12 * Math.abs(offset)) / Math.max(.001, wave + corner * .33)),
    };
  }

  function shape(progress, grip, peel) {
    const { width, height, forward, hard, fromDepth, toDepth } = geometry;
    const sign = forward ? 1 : -1;
    const swing = Math.sin(progress * Math.PI);
    const lift = .27;
    for (let row = 0; row <= rows; row++) {
      const v = row / rows;
      const fromGrip = v - grip;
      // The fold starts at the gripped edge and travels inwards. Its diagonal
      // changes with the grip, while the strip at the binding stays straight.
      const { start, angle, radius } = fold(progress, fromGrip, peel);
      const ca = Math.cos(angle), sa = Math.sin(angle);
      for (let col = 0; col <= columns; col++) {
        const u = col / columns;
        const i = index(row, col);
        const distance = Math.max(0, u - start);
        const bend = Math.min(distance / radius, Math.max(0, Math.PI - angle) * .87);
        // Exact circular arc length, followed by a tangent when the sheet is
        // close to landing. The endpoint does not stretch as curvature grows.
        const tail = Math.max(0, distance - radius * bend);
        const along = u - distance + radius * Math.sin(bend) + tail * Math.cos(bend);
        const up = radius * (1 - Math.cos(bend)) + tail * Math.sin(bend);
        const twist = hard ? 0 : fromGrip * swing * u * u * width * .034;
        const binding = hard ? 0 : 2.4 * swing * Math.sin(Math.PI * Math.min(1, u * 1.28));
        const stack = (fromDepth * (1 - progress) + toDepth * progress) * swing * u;
        points[i] = width + width * sign * (along * ca - up * sa);
        points[i + 1] = height * v + twist;
        points[i + 2] = lift + width * (along * sa + up * ca) + binding + stack;
        points[i + 3] = u;
        points[i + 4] = v;
      }
    }
    for (let row = 0; row <= rows; row++) {
      for (let col = 0; col <= columns; col++) {
        const i = index(row, col);
        const l = index(row, Math.max(0, col - 1)), r = index(row, Math.min(columns, col + 1));
        const t = index(Math.max(0, row - 1), col), b = index(Math.min(rows, row + 1), col);
        const x = points[r] - points[l], y = points[r + 1] - points[l + 1], z = points[r + 2] - points[l + 2];
        const dx = points[b] - points[t], dy = points[b + 1] - points[t + 1], dz = points[b + 2] - points[t + 2];
        const nx = y * dz - z * dy, ny = z * dx - x * dz, nz = x * dy - y * dx;
        const norm = Math.hypot(nx, ny, nz) || 1;
        points[i + 5] = sign * nx / norm;
        points[i + 6] = sign * ny / norm;
        points[i + 7] = sign * nz / norm;
      }
    }
    if (hard) setBoardEdge();
  }

  function follow(distance) {
    const { width, hard, forward, eye } = geometry;
    const sign = forward ? 1 : -1;
    const goal = 1 - distance / width;
    let lo = 0, hi = 1;
    for (let iteration = 0; iteration < 12; iteration++) {
      const progress = (lo + hi) / 2;
      const { start, angle, radius } = fold(progress, 0);
      const arc = 1 - start;
      const bend = Math.min(arc / radius, (Math.PI - angle) * .87);
      const tail = arc - radius * bend;
      const along = start + radius * Math.sin(bend) + tail * Math.cos(bend);
      const up = radius * (1 - Math.cos(bend)) + tail * Math.sin(bend);
      const lift = along * Math.sin(angle) + up * Math.cos(angle);
      const reach = (along * Math.cos(angle) - up * Math.sin(angle) - sign * .17 * lift) /
        (1 - width * lift / eye) + (hard ? progress * .5 : 0);
      if (reach > goal) lo = progress;
      else hi = progress;
    }
    return (lo + hi) / 2;
  }

  function setBoardEdge() {
    const thickness = Math.max(4, geometry.width * .011);
    let cursor = count * stride;
    for (let i = 0; i < outline.length - 1; i++) {
      const a = outline[i] * stride;
      const b = outline[i + 1] * stride;
      for (const [from, offset] of [[a, 0], [b, 0], [b, thickness], [a, 0], [b, thickness], [a, thickness]]) {
        points.copyWithin(cursor, from, from + stride);
        for (let axis = 0; axis < 3; axis++) points[cursor + axis] -= offset * points[from + 5 + axis];
        cursor += stride;
      }
    }
  }

  function cast(motion) {
    const { width, height, inset, fullWidth, fullHeight, shadowScale } = geometry;
    shade.setTransform(shadowScale, 0, 0, shadowScale, 0, 0);
    shade.clearRect(0, 0, fullWidth, fullHeight);
    if (motion < .018) return;
    shade.save();
    shade.translate(inset, inset);
    shade.beginPath();
    shade.rect(0, 0, width * 2, height);
    shade.clip();
    // Project both horizontal silhouettes from the deformed mesh. The two
    // light footprints approximate a broad key light and sharper contact.
    for (const [softness, direction, darkness] of [[4 + width * .025 * motion, .37, .21], [1 + width * .008 * motion, .24, .25]]) {
      shade.beginPath();
      for (const at of outline) {
        const i = at * stride;
        const z = Math.max(0, points[i + 2]);
        shade.lineTo(points[i] + z * direction, points[i + 1] + z * .14);
      }
      shade.closePath();
      shade.filter = "blur(" + softness * shadowScale + "px)";
      shade.fillStyle = "rgba(54,29,18," + darkness * Math.min(1, motion * 2.4) + ")";
      shade.fill();
    }
    shade.restore();
  }

  function paint(progress, grip, peel = 0) {
    const motion = Math.max(Math.sin(progress * Math.PI), peel * .09);
    shape(progress, grip, peel);
    cast(motion);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(motionUniform, Math.min(1, motion * 1.52));
    gl.uniform1f(edgeUniform, 0);
    gl.uniform1f(offsetUniform, 0);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, points);
    if (geometry.hard) {
      const thickness = Math.max(4, geometry.width * .011);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(geometry.forward ? gl.FRONT : gl.BACK);
      gl.drawElements(gl.TRIANGLES, triangles.length, gl.UNSIGNED_SHORT, 0);
      gl.cullFace(geometry.forward ? gl.BACK : gl.FRONT);
      gl.uniform1f(offsetUniform, thickness * Math.min(1, motion * 8));
      gl.drawElements(gl.TRIANGLES, triangles.length, gl.UNSIGNED_SHORT, 0);
      gl.disable(gl.CULL_FACE);
      gl.uniform1f(offsetUniform, 0);
      gl.uniform1f(edgeUniform, Math.min(1, motion * 8));
      if (motion > .02) gl.drawArrays(gl.TRIANGLES, count, (outline.length - 1) * 6);
    } else {
      gl.drawElements(gl.TRIANGLES, triangles.length, gl.UNSIGNED_SHORT, 0);
    }
  }

  function shaderVertex() {
    return [
      projection,
      "attribute vec3 aPoint; attribute vec2 aUV; attribute vec3 aNormal;",
      "uniform float uOffset; varying vec2 vUV; varying vec3 vNormal;",
      "void main() { gl_Position = project(aPoint - aNormal * uOffset); vUV = aUV; vNormal = aNormal; }",
    ].join("\n");
  }

  function shaderFragment() {
    return [
      "precision mediump float;",
      "uniform sampler2D uFront, uBack;",
      "uniform bool uForward;",
      "uniform float uMotion, uEdge;",
      "varying vec2 vUV; varying vec3 vNormal;",
      "void main() {",
      "  bool front = gl_FrontFacing != uForward;",
      "  float x = front == uForward ? vUV.x : 1.0 - vUV.x;",
      "  vec3 color = front ? texture2D(uFront, vec2(x, vUV.y)).rgb : texture2D(uBack, vec2(x, vUV.y)).rgb;",
      "  vec3 n = normalize(vNormal) * (front ? 1.0 : -1.0);",
      "  float key = max(0.0, dot(n, normalize(vec3(-.42, -.48, .76))));",
      "  float light = mix(1.0, .66 + key * .37, uMotion);",
      "  vec3 cloth = vec3(.357,.125,.165) * (.8 + key * .23);",
      "  gl_FragColor = vec4(mix(color * light, cloth, uEdge), 1.0);",
      "}",
    ].join("\n");
  }

  return { begin, paint, follow, clear() { paper.hidden = shadow.hidden = true; }, get ready() { return !gl.isContextLost(); } };
};
