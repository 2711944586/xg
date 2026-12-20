"use strict";

window.createPaperRenderer = function createPaperRenderer(paper, shadow) {
  const gl = paper.getContext("webgl", { alpha: true, antialias: true, depth: true, premultipliedAlpha: false });
  if (!gl) return null;
  const driver = gl.getExtension("WEBGL_debug_renderer_info");
  if (driver && /swiftshader|llvmpipe|software rasterizer/i.test(gl.getParameter(driver.UNMASKED_RENDERER_WEBGL))) return null;
  const shade = shadow.getContext("2d");
  const columns = 56;
  const rows = 22;
  const pitch = columns + 1;
  const stride = 8;
  const vertices = new Float32Array(pitch * (rows + 1) * stride);
  const triangles = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const a = y * pitch + x;
      const b = a + pitch;
      triangles.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }

  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    return shader;
  }

  const program = gl.createProgram();
  const vertex = compile(gl.VERTEX_SHADER, `
    attribute vec3 aPoint;
    attribute vec2 aUV;
    attribute vec3 aNormal;
    uniform vec2 uScreen;
    uniform vec2 uInset;
    uniform float uEye;
    varying vec2 vUV;
    varying vec3 vNormal;
    void main() {
      vec2 xy = (aPoint.xy + uInset) * 2.0 / uScreen - 1.0;
      float depth = aPoint.z / uEye;
      gl_Position = vec4(xy.x, -xy.y, -.8 * depth, 1.0 - depth);
      vUV = aUV;
      vNormal = aNormal;
    }
  `);
  const fragment = compile(gl.FRAGMENT_SHADER, `
    precision mediump float;
    uniform sampler2D uFront;
    uniform sampler2D uBack;
    uniform bool uForward;
    uniform float uMotion;
    varying vec2 vUV;
    varying vec3 vNormal;
    void main() {
      bool face = gl_FrontFacing != uForward;
      float x = face == uForward ? vUV.x : 1.0 - vUV.x;
      vec3 color = face ? texture2D(uFront, vec2(x, vUV.y)).rgb : texture2D(uBack, vec2(x, vUV.y)).rgb;
      vec3 normal = normalize(vNormal) * (gl_FrontFacing ? -1.0 : 1.0);
      float angle = max(0.0, dot(normal, normalize(vec3(-.44, -.32, .84))));
      float direct = mix(1.0, .65 + angle * .40, uMotion);
      float edge = smoothstep(.997, 1.0, vUV.x) * uMotion;
      gl_FragColor = vec4(color * direct + vec3(.16,.11,.06) * edge, 1.0);
    }
  `);
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  const uniform = name => gl.getUniformLocation(program, name);
  const uniforms = Object.fromEntries(["uScreen", "uInset", "uEye", "uForward", "uMotion"].map(name => [name, uniform(name)]));

  const indices = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(triangles), gl.STATIC_DRAW);
  const mesh = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh);
  gl.bufferData(gl.ARRAY_BUFFER, vertices.byteLength, gl.DYNAMIC_DRAW);
  for (const [name, length, offset] of [["aPoint", 3, 0], ["aUV", 2, 3], ["aNormal", 3, 5]]) {
    const location = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, length, gl.FLOAT, false, stride * 4, offset * 4);
  }

  const textures = [gl.createTexture(), gl.createTexture()];
  for (const [index, name] of ["uFront", "uBack"].entries()) {
    gl.activeTexture(gl.TEXTURE0 + index);
    gl.bindTexture(gl.TEXTURE_2D, textures[index]);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.uniform1i(uniform(name), index);
  }

  let geometry;

  function begin(front, back, options) {
    if (gl.isContextLost()) return false;
    const { width, height } = options;
    const inset = Math.ceil(width * .23);
    const frameWidth = width * 2 + inset * 2;
    const frameHeight = height + inset * 2;
    const scale = Math.min(devicePixelRatio || 1, 1.5);
    const shadowScale = scale * .34;
    const eye = width * 9;
    geometry = { ...options, inset, frameWidth, frameHeight, shadowScale, eye };
    for (const canvas of [paper, shadow]) {
      const density = canvas === shadow ? shadowScale : scale;
      const pixelWidth = Math.round(frameWidth * density);
      const pixelHeight = Math.round(frameHeight * density);
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      Object.assign(canvas.style, { left: `${-inset}px`, top: `${-inset}px`, width: `${frameWidth}px`, height: `${frameHeight}px` });
      canvas.hidden = false;
    }
    gl.viewport(0, 0, paper.width, paper.height);
    gl.uniform2f(uniforms.uScreen, frameWidth, frameHeight);
    gl.uniform2f(uniforms.uInset, inset, inset);
    gl.uniform1f(uniforms.uEye, eye);
    gl.uniform1i(uniforms.uForward, options.forward ? 1 : 0);
    for (const [index, image] of [front, back].entries()) {
      gl.activeTexture(gl.TEXTURE0 + index);
      gl.bindTexture(gl.TEXTURE_2D, textures[index]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    }
    return true;
  }

  const point = (row, column) => (row * pitch + column) * stride;

  function shape(progress, grip) {
    const { width, height, forward, hard, fromDepth, toDepth } = geometry;
    const direction = forward ? 1 : -1;
    const swing = Math.sin(progress * Math.PI);
    const phase = progress * Math.PI;
    const length = width / columns;
    let lift = 0;

    for (let row = 0; row <= rows; row++) {
      const v = row / rows;
      let x = width;
      let z = .21;
      for (let column = 0; column <= columns; column++) {
        const u = column / columns;
        const i = point(row, column);
        const rise = hard ? 0 : (v - grip) * swing * u * u * width * .025;
        const stack = (fromDepth * (1 - progress) + toDepth * progress) * u;
        vertices[i] = x;
        vertices[i + 1] = v * height + rise + stack;
        vertices[i + 2] = z;
        vertices[i + 3] = u;
        vertices[i + 4] = v;
        lift = Math.max(lift, z);
        // Arc-length stays fixed. A traveling bend carries the grip force across the free edge.
        const bend = (u - .42) * (1.51 + .56 * swing) + (v - grip) * u * .93;
        const angle = phase + (hard ? 0 : swing * bend);
        x += direction * Math.cos(angle) * length;
        z += Math.sin(angle) * length;
      }
    }

    for (let row = 0; row <= rows; row++) {
      for (let column = 0; column <= columns; column++) {
        const i = point(row, column);
        const l = point(row, Math.max(0, column - 1));
        const r = point(row, Math.min(columns, column + 1));
        const t = point(Math.max(0, row - 1), column);
        const b = point(Math.min(rows, row + 1), column);
        const ux = vertices[r] - vertices[l], uy = vertices[r + 1] - vertices[l + 1], uz = vertices[r + 2] - vertices[l + 2];
        const vx = vertices[b] - vertices[t], vy = vertices[b + 1] - vertices[t + 1], vz = vertices[b + 2] - vertices[t + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const magnitude = Math.hypot(nx, ny, nz) || 1;
        vertices[i + 5] = nx / magnitude;
        vertices[i + 6] = ny / magnitude;
        vertices[i + 7] = nz / magnitude;
      }
    }
    return lift;
  }

  function cast(lift, motion) {
    const { width, height, inset, frameWidth, frameHeight, shadowScale } = geometry;
    shade.setTransform(shadowScale, 0, 0, shadowScale, 0, 0);
    shade.clearRect(0, 0, frameWidth, frameHeight);
    if (motion < .015) return;
    shade.save();
    shade.translate(inset, inset);
    shade.beginPath();
    shade.rect(0, 0, width * 2, height);
    shade.clip();
    shade.beginPath();
    function project(row, column) {
      const i = point(row, column);
      const z = vertices[i + 2];
      shade.lineTo(vertices[i] + z * .29, vertices[i + 1] + z * .17);
    }
    for (let column = 0; column <= columns; column++) project(0, column);
    for (let row = 1; row <= rows; row++) project(row, columns);
    for (let column = columns - 1; column >= 0; column--) project(rows, column);
    shade.closePath();
    shade.filter = `blur(${(2 + lift * .037) * shadowScale}px)`;
    shade.fillStyle = `rgba(46,27,17,${.28 * motion})`;
    shade.fill();
    shade.restore();
  }

  function boardEdge(motion) {
    if (motion < .025) return;
    const { inset, frameWidth, frameHeight, eye, width } = geometry;
    const project = (row, column) => {
      const i = point(row, column);
      const perspective = 1 - vertices[i + 2] / eye;
      return [(vertices[i] + inset - frameWidth / 2) / perspective + frameWidth / 2,
        (vertices[i + 1] + inset - frameHeight / 2) / perspective + frameHeight / 2];
    };
    shade.save();
    shade.lineJoin = "round";
    shade.globalAlpha = Math.min(1, motion * 2);
    shade.strokeStyle = "#602f2e";
    shade.lineWidth = Math.max(2.6, width * .007);
    shade.beginPath();
    shade.moveTo(...project(0, 0));
    shade.lineTo(...project(0, columns));
    shade.lineTo(...project(rows, columns));
    shade.lineTo(...project(rows, 0));
    shade.stroke();
    shade.restore();
  }

  return {
    begin,
    paint(progress, grip) {
      const motion = Math.sin(progress * Math.PI);
      const lift = shape(progress, grip);
      cast(lift, motion);
      if (geometry.hard) boardEdge(motion);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform1f(uniforms.uMotion, Math.min(1, motion * (geometry.hard ? .79 : 1.5)));
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, vertices);
      gl.drawElements(gl.TRIANGLES, triangles.length, gl.UNSIGNED_SHORT, 0);
    },
    clear() { paper.hidden = shadow.hidden = true; },
    get ready() { return !gl.isContextLost(); },
  };
};
