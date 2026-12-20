"use strict";

window.BookModel = (() => {
  // Both canvases and the HTML leaves share this projection. At z=0 a point
  // lands at its exact CSS position. Positive z rises toward the reader.
  const projection = `
    uniform vec2 uFrame;
    uniform float uInset;
    uniform float uEye;
    vec4 project(vec3 p) {
      vec2 q = (p.xy + vec2(-.17, p.z < 0.0 ? -.69 : .016) * p.z + uInset) * 2.0 / uFrame - 1.0;
      float depth = p.z / uEye;
      q.y *= 1.0 - max(0.0, depth) * .57;
      return vec4(q.x, -q.y, -.8 * depth, 1.0 - depth);
    }
  `;

  function frame(width, height) {
    const inset = Math.ceil(width * .42);
    return { width, height, inset, fullWidth: width * 2 + inset * 2,
      fullHeight: height + inset * 2, eye: width * 12 };
  }

  function fit(canvas, f, density) {
    const w = Math.ceil(f.fullWidth * density);
    const h = Math.ceil(f.fullHeight * density);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    Object.assign(canvas.style, { left: `${-f.inset}px`, top: `${-f.inset}px`,
      width: `${f.fullWidth}px`, height: `${f.fullHeight}px` });
    canvas.hidden = false;
  }

  function program(gl, vertex, fragment) {
    const result = gl.createProgram();
    const shaders = [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].map(([type, source]) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(result, shader);
      return shader;
    });
    gl.linkProgram(result);
    shaders.forEach(shader => gl.deleteShader(shader));
    if (!gl.getProgramParameter(result, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(result));
    return result;
  }

  function view(gl, renderer, f, canvas) {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(gl.getUniformLocation(renderer, "uFrame"), f.fullWidth, f.fullHeight);
    gl.uniform1f(gl.getUniformLocation(renderer, "uInset"), f.inset);
    gl.uniform1f(gl.getUniformLocation(renderer, "uEye"), f.eye);
  }

  function depths(position, last, width) {
    const count = last - 1;
    const left = Math.max(0, Math.min(count, position - 1));
    const unit = Math.max(.52, width * .00116);
    return { left, right: count - left, unit };
  }

  function create(canvas) {
    const gl = canvas.getContext("webgl", { alpha: true, depth: true, antialias: true, premultipliedAlpha: false });
    if (!gl) return null;
    const renderer = program(gl, `
      ${projection}
      attribute vec3 aPosition;
      attribute vec4 aMaterial;
      varying vec4 vMaterial;
      void main() {
        gl_Position = project(aPosition);
        vMaterial = aMaterial;
      }
    `, `
      precision mediump float;
      varying vec4 vMaterial;
      uniform vec2 uBuffer;
      uniform vec4 uTrim;
      uniform bool uCut;
      void main() {
        vec2 p = gl_FragCoord.xy;
        vec2 viewPoint = vec2(p.x, uBuffer.y - p.y) / uBuffer * uTrim.xy;
        vec2 xy = viewPoint - uTrim.zz;
        if (uCut && xy.x > 0.0 && xy.y > 0.0 && xy.x < (uTrim.x - 2.0*uTrim.z) && xy.y < uTrim.w) discard;
        float grain = fract(sin(dot(mod(p, 97.0), vec2(12.9898,78.233))) * 433.5453);
        float weave = .5 + .5 * sin(p.x * 2.6) * cos(p.y * 2.3);
        float center = (uTrim.x - 2.0*uTrim.z) * .5;
        float opacity = uCut ? 1.0 : 1.0 - smoothstep(.0, center * .026, abs(xy.x - center));
        gl_FragColor = vec4(vMaterial.rgb * (1.0 + (mix(grain,weave,vMaterial.a) - .5) * .16), opacity);
      }
    `);
    const stream = gl.createBuffer();
    gl.useProgram(renderer);
    gl.bindBuffer(gl.ARRAY_BUFFER, stream);
    for (const [name, size, offset] of [["aPosition", 3, 0], ["aMaterial", 4, 12]]) {
      const location = gl.getAttribLocation(renderer, name);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, 28, offset);
    }
    gl.enable(gl.DEPTH_TEST);
    let size = "";
    let f;

    function draw(width, height, position, last, hingedBoard = 0) {
      if (gl.isContextLost()) return false;
      const dimensions = `${width}:${height}:${devicePixelRatio}`;
      if (dimensions !== size) {
        f = frame(width, height);
        fit(canvas, f, Math.min(1.2, devicePixelRatio));
        view(gl, renderer, f, canvas);
        gl.uniform2f(gl.getUniformLocation(renderer, "uBuffer"), canvas.width, canvas.height);
        gl.uniform4f(gl.getUniformLocation(renderer, "uTrim"), f.fullWidth, f.fullHeight, f.inset, f.height);
        size = dimensions;
      }
      const vertices = [];
      const quad = (a, b, c, d, material, other = material) => {
        for (const [point, color] of [[a, material], [b, other], [c, other], [a, material], [c, other], [d, material]]) {
          vertices.push(...point, ...color);
        }
      };
      const { left, right, unit } = depths(position, last, width);
      const closedFront = position === 0 || hingedBoard < 0;
      const closedBack = position === last || hingedBoard > 0;
      const margin = width * .013;
      const boardDepth = Math.max(4, width * .012);
      const ox = -margin, oy = -margin, farY = height + margin * 1.19;
      const cloth = [.34, .117, .138, .85];
      const bevel = [.47, .208, .195, .88];
      const darkCloth = [.22, .064, .08, .9];
      const insetCloth = [.44, .23, .18, .38];

      for (const side of [-1, 1]) {
        if ((closedFront && side < 0) || (closedBack && side > 0)) continue;
        const layers = side < 0 ? left : right;
        const boardTop = -.45 - layers * unit;
        const lower = boardTop - boardDepth;
        const edge = side < 0 ? ox : width * 2 + margin;
        const inner = width - side * margin * .19;
        const rim = width * .0029;
        const tip = edge - side * rim;
        quad([inner, oy, boardTop], [tip, oy, boardTop], [tip, farY, boardTop], [inner, farY, boardTop], cloth, bevel);
        quad([tip, oy, boardTop], [tip, farY, boardTop], [edge, farY - rim, boardTop - rim], [edge, oy + rim, boardTop - rim], bevel);
        quad([edge, oy + rim, boardTop - rim], [edge, farY - rim, boardTop - rim], [edge, farY - rim, lower], [edge, oy + rim, lower], cloth);
        quad([inner, farY, boardTop], [tip, farY, boardTop], [edge, farY - rim, lower], [inner, farY - rim, lower], darkCloth, cloth);
        const end = width + side * (width - rim * 1.4);
        quad([inner, 0, boardTop + .14], [end, 0, boardTop + .14], [end, height + rim, boardTop + .14], [inner, height + rim, boardTop + .14], insetCloth);

        for (let layer = 0; layer < Math.ceil(layers); layer++) {
          const z = boardTop + layer * unit;
          const top = Math.min(0, z + unit);
          const shade = .70 + .12 * Math.sin(layer * 4.7 + side) ** 2;
          const paper = [shade, shade * .915, shade * .79, .18];
          const light = [shade + .09, shade * .99, shade * .85, .18];
          const lateral = width + side * (width - .26 - .47 * Math.sin(layer * 2.5));
          const front = height - .45 + .4 * Math.cos(layer * 1.7);
          const gutter = width + side * margin * .26;
          quad([gutter, front, top], [lateral, front, top], [lateral, front, z], [gutter, front, z], paper, light);
          quad([lateral, .4, top], [lateral, front, top], [lateral, front, z], [lateral, .4, z], light, paper);
        }
      }

      const spineDepth = -boardDepth - (left + right) * unit * .53;
      for (let facet = 0; facet < 12; facet++) {
        const a = facet / 12;
        const b = (facet + 1) / 12;
        const x = u => width + (u * 2 - 1) * margin * (closedFront || closedBack ? .62 : 1.12);
        const z = u => spineDepth + boardDepth * Math.sin(u * Math.PI);
        const tone = .3 + .21 * Math.sin((a + .15) * Math.PI);
        const fabric = [tone, tone * .40, tone * .42, .9];
        quad([x(a), oy, z(a)], [x(b), oy, z(b)], [x(b), farY + 1, z(b)], [x(a), farY + 1, z(a)], fabric);
        quad([x(a), farY + 1, z(a)], [x(b), farY + 1, z(b)], [x(b), farY + .75, spineDepth - 1], [x(a), farY + .75, spineDepth - 1], darkCloth, fabric);
      }
      const bodyCount = vertices.length / 7;
      if (!closedFront && !closedBack) {
        const radius = width * .026;
        for (let facet = 0; facet < 18; facet++) {
          const a = (facet - 9) / 9;
          const b = (facet - 8) / 9;
          const z = t => -radius * .31 * (1 - Math.abs(t)) ** 2;
          const tone = t => {
            const recess = (1 - Math.abs(t)) ** 3.5;
            return [.916 - recess * .17, .884 - recess * .19, .806 - recess * .20, .08];
          };
          quad([width + radius * a, .55, z(a)], [width + radius * b, .55, z(b)],
            [width + radius * b, height - .38, z(b)], [width + radius * a, height - .38, z(a)], tone(a), tone(b));
        }
      }
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vertices), gl.DYNAMIC_DRAW);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      const cut = gl.getUniformLocation(renderer, "uCut");
      gl.uniform1i(cut, 1);
      gl.drawArrays(gl.TRIANGLES, 0, bodyCount);
      gl.uniform1i(cut, 0);
      gl.drawArrays(gl.TRIANGLES, bodyCount, vertices.length / 7 - bodyCount);
      return true;
    }

    return { draw };
  }

  return { create, depths, fit, frame, program, projection, view };
})();
