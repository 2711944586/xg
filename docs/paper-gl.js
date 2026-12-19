
"use strict";

window.createPaperRenderer = function(canvas) {
  const gl = canvas.getContext("webgl", { alpha: true, antialias: true, depth: true, premultipliedAlpha: false });
  if (!gl) return null;

  function shader(type, code) {
    const program = gl.createShader(type);
    gl.shaderSource(program, code);
    gl.compileShader(program);
    if (!gl.getShaderParameter(program, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(program));
    return program;
  }

  const vertex = shader(gl.VERTEX_SHADER, `
    attribute vec3 aPosition;
    attribute vec2 aUV;
    attribute float aLight;
    uniform vec2 uSize;
    uniform vec2 uInset;
    uniform float uCamera;
    varying vec2 vUV;
    varying float vLight;
    void main() {
      vec2 point = aPosition.xy + uInset;
      vec2 screen = point / uSize * 2.0 - 1.0;
      float perspective = 1.0 - aPosition.z / uCamera;
      gl_Position = vec4(screen.x, -screen.y, -aPosition.z / (uCamera * .8), perspective);
      vUV = aUV;
      vLight = aLight;
    }
  `);
  const fragment = shader(gl.FRAGMENT_SHADER, `
    precision mediump float;
    uniform sampler2D uFront;
    uniform sampler2D uBack;
    uniform bool uForward;
    uniform float uBend;
    varying vec2 vUV;
    varying float vLight;
    void main() {
      bool rear = gl_FrontFacing == uForward;
      float x = uForward != rear ? vUV.x : 1.0 - vUV.x;
      vec3 ink = rear ? texture2D(uBack, vec2(x, vUV.y)).rgb : texture2D(uFront, vec2(x, vUV.y)).rgb;
      float fiber = fract(sin(dot(gl_FragCoord.xy, vec2(12.91, 78.23))) * 4312.23) - .5;
      float diffuse = mix(1.0, .68 + .35 * abs(vLight), uBend);
      vec3 tint = vec3(.12,.095,.075) * pow(max(0.0, abs(vLight) - .60), 2.0) * uBend;
      float edge = smoothstep(.985, 1.0, vUV.x) * uBend;
      gl_FragColor = vec4(ink * diffuse + tint + (fiber * .022 + edge * .13) * uBend, 1.0);
    }
  `);
  const program = gl.createProgram();
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  const uniform = name => gl.getUniformLocation(program, name);
  const sizeUniform = uniform("uSize");
  const insetUniform = uniform("uInset");
  const cameraUniform = uniform("uCamera");
  const directionUniform = uniform("uForward");
  const bendUniform = uniform("uBend");
  const columns = 56;
  const rows = 16;
  const stride = 6;
  const vertices = new Float32Array((columns + 1) * (rows + 1) * stride);
  const triangles = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < columns; col++) {
      const corner = row * (columns + 1) + col;
      const lower = corner + columns + 1;
      triangles.push(corner, corner + 1, lower, corner + 1, lower + 1, lower);
    }
  }
  const indexBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(triangles), gl.STATIC_DRAW);
  const mesh = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh);
  gl.bufferData(gl.ARRAY_BUFFER, vertices.byteLength, gl.DYNAMIC_DRAW);
  for (const [name, count, offset] of [["aPosition", 3, 0], ["aUV", 2, 3], ["aLight", 1, 5]]) {
    const loc = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, count, gl.FLOAT, false, stride * 4, offset * 4);
  }
  const textures = [gl.createTexture(), gl.createTexture()];
  for (const [i, name] of ["uFront", "uBack"].entries()) {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, textures[i]);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(uniform(name), i);
  }

  let geometry;
  const inset = 64;
  const camera = 4600;
  function begin(front, back, settings) {
    if (gl.isContextLost()) return false;
    geometry = settings;
    const width = settings.bookWidth + inset * 2;
    const height = settings.height + inset * 2;
    const scale = Math.min(1.65, devicePixelRatio);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(sizeUniform, width, height);
    gl.uniform2f(insetUniform, inset, inset);
    gl.uniform1f(cameraUniform, camera);
    gl.uniform1i(directionUniform, settings.forward ? 1 : 0);
    for (const [i, image] of [front, back].entries()) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    }
    canvas.hidden = false;
    return true;
  }

  function paint(progress, offset) {
    const { width, height, forward, single, hard, preview } = geometry;
    const direction = forward ? 1 : -1;
    const hinge = single ? (forward ? 0 : width) : width;
    const phase = preview ? Math.PI * progress : Math.acos(1 - 2 * progress);
    const wave = Math.max(0, Math.sin(Math.PI * progress));
    const twist = Math.max(-1, Math.min(1, offset / 110));
    const ds = width / columns;
    let edgeX = hinge;
    let edgeZ = 0;
    for (let r = 0; r <= rows; r++) {
      const v = r / rows;
      let x = hinge;
      let z = .5;
      for (let c = 0; c <= columns; c++) {
        const u = c / columns;
        // Integrate equally spaced tangents from the binding instead of stretching the sheet.
        const corner = (v - .35) * (.5 + .55 * twist);
        const curl = (u - .46) * (1.68 + corner) + corner * .3;
        const theta = phase + (hard ? 0 : wave * curl);
        const i = (r * (columns + 1) + c) * stride;
        vertices[i] = x;
        vertices[i + 1] = v * height + (hard ? 0 : twist * 13 * wave * u * u);
        vertices[i + 2] = z;
        vertices[i + 3] = u;
        vertices[i + 4] = v;
        vertices[i + 5] = Math.cos(theta - .48);
        if (c < columns) {
          x += direction * Math.cos(theta) * ds;
          z += Math.sin(theta) * ds;
        }
      }
      if (r === Math.floor(rows / 2)) {
        edgeX = x;
        edgeZ = z;
      }
    }
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform1f(bendUniform, wave * (hard ? .64 : 1));
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, vertices);
    gl.drawElements(gl.TRIANGLES, triangles.length, gl.UNSIGNED_SHORT, 0);
    return { x: edgeX, z: edgeZ };
  }

  return {
    begin,
    paint,
    clear() { canvas.hidden = true; },
    get ready() { return !gl.isContextLost(); }
  };
};
