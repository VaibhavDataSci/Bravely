// Draws the walk. Between two pictures everything slides along its own path, so the camera glides instead of jumping.
// The graphics chip does the work; without one, the plain painter shows the nearest picture.

const POINTS = 'attribute vec2 p; varying vec2 v; void main() { v = vec2(p.x + 1., 1. - p.y) / 2.; gl_Position = vec4(p, 0, 1); }';
const LOOK = `precision highp float;
varying vec2 v; uniform sampler2D a, b, m; uniform vec2 reach; uniform float part, trail;
vec3 seen(vec2 d, float t) { return mix(texture2D(a, v - t * d).rgb, texture2D(b, v + (1. - t) * d).rgb, clamp(t, 0., 1.)); }
void main() {
  vec2 d = (texture2D(m, v).ra * 255. - 128.) * reach;
  vec3 c = seen(d, part);
  if (trail != 0.) { for (int k = 1; k < 7; k++) c += seen(d, part - trail * float(k) / 6.); c /= 7.; }
  gl_FragColor = vec4(c, 1);
}`;

function glPainter(canvas, { w, h, grid }) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, failIfMajorPerformanceCaveat: true });
  if (!gl || gl.getParameter(gl.MAX_TEXTURE_SIZE) < Math.max(w, h) || !gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision) return null;
  const program = gl.createProgram();
  for (const [kind, text] of [[gl.VERTEX_SHADER, POINTS], [gl.FRAGMENT_SHADER, LOOK]]) {
    const shader = gl.createShader(kind);
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.bindAttribLocation(program, 0, 'p');
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.viewport(0, 0, w, h);
  const spot = (name) => gl.getUniformLocation(program, name);
  const [reach, part, trail] = ['reach', 'part', 'trail'].map(spot);
  ['a', 'b', 'm'].forEach((name, i) => gl.uniform1i(spot(name), i));
  const texture = (unit) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, value] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, value);
    return t;
  };
  texture(2);
  const held = new Map();
  let pair = '';
  return {
    smooth: true,
    held,
    put(i, picture) {
      held.set(i, texture(0));
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, picture);
      picture.close();
    },
    drop(i) { gl.deleteTexture(held.get(i)); held.delete(i); },
    draw(lo, hi, at, blur, move) {
      if (pair !== `${lo} ${hi}`) {
        pair = `${lo} ${hi}`;
        const by = move ? move() : new Float32Array(grid[0] * grid[1] * 2);
        const most = by.reduce((m, x) => Math.max(m, Math.abs(x)), 0) || 1;
        gl.activeTexture(gl.TEXTURE2);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE_ALPHA, grid[0], grid[1], 0, gl.LUMINANCE_ALPHA, gl.UNSIGNED_BYTE, Uint8Array.from(by, (x) => Math.round((x / most) * 127) + 128));
        gl.uniform2f(reach, most / 127 / w, most / 127 / h);
      }
      [lo, hi].forEach((i, unit) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, held.get(i)); });
      gl.uniform1f(part, at);
      gl.uniform1f(trail, Math.abs(blur) < 0.04 ? 0 : blur);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    // Gives the memory back at once instead of when the browser gets to it.
    end() { held.forEach((t) => gl.deleteTexture(t)); held.clear(); gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}

function plainPainter(canvas) {
  const pen = canvas.getContext('2d', { alpha: false });
  const held = new Map();
  return {
    smooth: false,
    held,
    put(i, picture) { held.set(i, picture); },
    drop(i) { held.get(i).close(); held.delete(i); },
    draw(lo, hi, at) { pen.drawImage(held.get(at < 0.5 ? lo : hi), 0, 0); },
    end() { held.forEach((p) => p.close()); held.clear(); },
  };
}

/** Puts a fresh canvas into the stage and returns what draws on it. onLost is called when the graphics chip lets go. */
export function makePainter(host, head, { plain = false, onLost } = {}) {
  const fresh = () => {
    const canvas = Object.assign(document.createElement('canvas'), { width: head.w, height: head.h });
    host.replaceChildren(canvas);
    return canvas;
  };
  if (!plain) {
    const canvas = fresh();
    const painter = glPainter(canvas, head);
    if (painter) {
      const lost = () => onLost?.();
      canvas.addEventListener('webglcontextlost', lost);
      return { ...painter, end() { canvas.removeEventListener('webglcontextlost', lost); painter.end(); } };
    }
  }
  return plainPainter(fresh());
}
