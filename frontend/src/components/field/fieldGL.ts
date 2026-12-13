// The pilot's line checks as ink dots on paper, in plain WebGL2 (no library, a few KB). Each dot is a lit
// sphere impostor; case 708's missed line is a ring. One light rig (a key light and a sky/ground fill),
// ACES filmic tone mapping, fog toward the paper. render(p): p = 0 sits on case 708's nine lines (the mark),
// p = 1 pulls back to the whole field.
import { FIELD_CASES, CASE708_PATTERN } from "../../data/pilotField";

export type FieldScene = { render: (p: number) => void; resize: () => void; dispose: () => void };

const VS = `#version 300 es
in vec2 a_corner; in vec3 a_pos; in vec3 a_col; in float a_kind; in float a_lit;
uniform mat4 u_view; uniform mat4 u_proj; uniform float u_r; uniform float u_others;
out vec2 v_uv; out vec3 v_col; out float v_kind; out float v_depth; out float v_alpha;
void main() {
  vec4 c = u_view * vec4(a_pos, 1.0); c.xy += a_corner * u_r;
  gl_Position = u_proj * c; v_uv = a_corner; v_col = a_col; v_kind = a_kind; v_depth = -c.z; v_alpha = mix(u_others, 1.0, a_lit);
}`;
const FS = `#version 300 es
precision highp float;
in vec2 v_uv; in vec3 v_col; in float v_kind; in float v_depth; in float v_alpha; out vec4 o;
uniform vec3 u_light; uniform vec3 u_paper; uniform float u_fog;
vec3 aces(vec3 x) { return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main() {
  float d = length(v_uv); float aa = fwidth(d) * 1.5; vec3 n; float a;
  if (v_kind < 0.5) {
    if (d > 1.0) discard;
    n = vec3(v_uv, sqrt(max(0.0, 1.0 - d * d))); a = 1.0 - smoothstep(1.0 - aa, 1.0, d);
  } else {
    float t = (d - 0.72) / 0.28; if (abs(t) > 1.0) discard;
    n = normalize(vec3(v_uv / max(d, 1e-4) * t, sqrt(max(0.0, 1.0 - t * t)))); a = 1.0 - smoothstep(1.0 - aa / 0.28, 1.0, abs(t));
  }
  vec3 L = normalize(u_light);
  float dif = max(dot(n, L), 0.0);
  vec3 fill = mix(vec3(0.55, 0.50, 0.44), vec3(1.0, 0.97, 0.92), n.y * 0.5 + 0.5);
  float spec = pow(max(dot(reflect(-L, n), vec3(0.0, 0.0, 1.0)), 0.0), 40.0) * 0.25;
  vec3 col = aces((v_col * (0.5 * fill + 0.8 * dif) + spec) * 1.1);
  col = pow(col, vec3(1.0 / 2.2));
  col = mix(col, u_paper, 0.45 * smoothstep(u_fog, u_fog * 2.2, v_depth));
  if (v_alpha < 0.01) discard;
  o = vec4(col, a * v_alpha);
}`;

const lin = (hex: string) => [1, 3, 5].map((i) => Math.pow(parseInt(hex.slice(i, i + 2), 16) / 255, 2.2));
const srgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const DIM = lin("#C9BFAD"), MET = lin("#1F6B4A"), MISS = lin("#A2321F"), PAPER = srgb("#F3EFE6");

function perspective(fovy: number, aspect: number, near: number, far: number) {
  const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
}
function lookAt(e: number[], t: number[], up: number[]) {
  let z = [e[0] - t[0], e[1] - t[1], e[2] - t[2]]; const zl = Math.hypot(...z); z = z.map((v) => v / zl);
  let x = [up[1] * z[2] - up[2] * z[1], up[2] * z[0] - up[0] * z[2], up[0] * z[1] - up[1] * z[0]]; const xl = Math.hypot(...x); x = x.map((v) => v / xl);
  const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]);
}

// Clusters of 3 answers, each answer's lines in rows of 3; 16 cases in a grid of `cols` columns
// (4 on landscape screens, 2 on portrait ones, so the whole field fits the frame at the end).
function layout(cols: number) {
  const S = 1, COL = 1.5, GAP = 4.5, W = 9 * S + 2 * COL;
  const pos: number[] = [], col: number[] = [], kind: number[] = [], lit: number[] = [];
  let focus = [0, 0], y0 = 0;
  for (let r = 0; r < FIELD_CASES.length / cols; r++) {
    const row = FIELD_CASES.slice(r * cols, r * cols + cols);
    const h = Math.max(...row.map((c) => Math.max(...c.n.map((n) => Math.ceil(n / 3)))));
    row.forEach((c, k) => {
      const x0 = k * (W + GAP);
      c.n.forEach((n, j) => {
        const on = c.is708 && j === 0;
        for (let i = 0; i < n; i++) {
          pos.push(x0 + j * (3 * S + COL) + (i % 3) * S, -(y0 + Math.floor(i / 3) * S), 0);
          const met = on && CASE708_PATTERN[i] === "1", miss = on && CASE708_PATTERN[i] === "0";
          col.push(...(met ? MET : miss ? MISS : DIM)); kind.push(miss ? 1 : 0); lit.push(on ? 1 : 0);
        }
        if (on) focus = [x0 + j * (3 * S + COL) + S, -(y0 + S)];
      });
    });
    y0 += h * S + GAP;
  }
  const xs = pos.filter((_, i) => i % 3 === 0), ys = pos.filter((_, i) => i % 3 === 1);
  const box = { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
  return { pos: new Float32Array(pos), col: new Float32Array(col), kind: new Float32Array(kind), lit: new Float32Array(lit), count: kind.length, focus, box };
}
type Layout = ReturnType<typeof layout>;
const colsFor = (aspect: number) => (aspect >= 1 ? 4 : 2);
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const TILT = (55 * Math.PI) / 180;
const endEye = (L: Layout, d: number) => {
  const cx = (L.box.minX + L.box.maxX) / 2, cy = (L.box.minY + L.box.maxY) / 2;
  return { eye: [cx, cy - d * Math.sin(TILT), d * Math.cos(TILT)], target: [cx, cy, 0] };
};
// Column-major 4x4 times (x, y, 0, 1), then the perspective divide: where a field corner lands on screen.
function ndc(view: Float32Array, proj: Float32Array, x: number, y: number) {
  const v = [0, 1, 2, 3].map((i) => view[i] * x + view[4 + i] * y + view[12 + i]);
  const c = [0, 1, 3].map((i) => proj[i] * v[0] + proj[4 + i] * v[1] + proj[8 + i] * v[2] + proj[12 + i] * v[3]);
  return [c[0] / c[2], c[1] / c[2]];
}
// The closest end distance at which every corner of the field stays inside 90% of the frame.
function fitEnd(L: Layout, aspect: number) {
  const proj = perspective((35 * Math.PI) / 180, aspect, 0.1, 400);
  const corners = [[L.box.minX - 0.6, L.box.minY - 0.6], [L.box.maxX + 0.6, L.box.minY - 0.6], [L.box.minX - 0.6, L.box.maxY + 0.6], [L.box.maxX + 0.6, L.box.maxY + 0.6]];
  let lo = 5, hi = 800;
  for (let i = 0; i < 28; i++) {
    const d = (lo + hi) / 2, { eye, target } = endEye(L, d), view = lookAt(eye, target, [0, 1, 0]);
    const fits = corners.every(([x, y]) => ndc(view, proj, x, y).every((q) => Math.abs(q) <= 0.9));
    if (fits) hi = d; else lo = d;
  }
  return hi;
}

// p = 0: straight on to case 708's nine (the mark). p = 1: tilted back 55 degrees with the whole field in frame.
function cameraAt(L: Layout, aspect: number, dEnd: number, p: number) {
  const k = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
  const d0 = Math.max(9.5, 5.6 / (0.63 * aspect));
  const A = [L.focus[0], L.focus[1], d0], At = [L.focus[0], L.focus[1], 0];
  const { eye: B, target: Bt } = endEye(L, dEnd);
  const mix = (a: number[], b: number[]) => a.map((v, i) => v + (b[i] - v) * k);
  return { eye: mix(A, B), target: mix(At, Bt) };
}

export function mountField(canvas: HTMLCanvasElement): FieldScene | null {
  const gl = canvas.getContext("webgl2", { antialias: true, alpha: false, premultipliedAlpha: false });
  if (!gl) return null;
  const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || "shader"); return s; };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
  const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const qloc = gl.getAttribLocation(prog, "a_corner"); gl.enableVertexAttribArray(qloc); gl.vertexAttribPointer(qloc, 2, gl.FLOAT, false, 0, 0);
  const attrs: [string, number][] = [["a_pos", 3], ["a_col", 3], ["a_kind", 1], ["a_lit", 1]];
  const bufs = attrs.map(([name, size]) => {
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    const loc = gl.getAttribLocation(prog, name); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(loc, 1);
    return b;
  });
  let L: Layout = layout(4), cols = 0, dEnd = 60;
  const upload = (c: number) => {
    cols = c; L = layout(c);
    [L.pos, L.col, L.kind, L.lit].forEach((data, i) => { gl.bindBuffer(gl.ARRAY_BUFFER, bufs[i]); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); });
  };
  const u = (n: string) => gl.getUniformLocation(prog, n);
  gl.uniform1f(u("u_r"), 0.34); gl.uniform3f(u("u_light"), -0.45, 0.7, 0.75); gl.uniform3f(u("u_paper"), PAPER[0], PAPER[1], PAPER[2]);
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.clearColor(PAPER[0], PAPER[1], PAPER[2], 1);
  let aspect = 1;
  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight;
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); gl.viewport(0, 0, canvas.width, canvas.height); aspect = w / Math.max(h, 1);
    if (colsFor(aspect) !== cols) upload(colsFor(aspect));
    dEnd = fitEnd(L, aspect);
  };
  const render = (p: number) => {
    const { eye, target } = cameraAt(L, aspect, dEnd, Math.min(1, Math.max(0, p)));
    gl.uniformMatrix4fv(u("u_view"), false, lookAt(eye, target, [0, 1, 0]));
    gl.uniformMatrix4fv(u("u_proj"), false, perspective((35 * Math.PI) / 180, aspect, 0.1, 400));
    gl.uniform1f(u("u_others"), smooth(0.04, 0.4, p));
    gl.uniform1f(u("u_fog"), Math.hypot(eye[0] - target[0], eye[1] - target[1], eye[2] - target[2]) * 0.8);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, L.count);
  };
  resize();
  return { render, resize, dispose: () => { [quad, ...bufs].forEach((b) => gl.deleteBuffer(b)); gl.deleteVertexArray(vao); gl.deleteProgram(prog); } };
}

// The still for phones without WebGL2: the same field, flat, case 708's nine lit.
export function drawPoster(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d"); if (!ctx) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight;
  const L = layout(colsFor(w / Math.max(h, 1)));
  canvas.width = w * dpr; canvas.height = h * dpr; ctx.scale(dpr, dpr);
  const xs = Array.from(L.pos.filter((_, i) => i % 3 === 0)), ys = Array.from(L.pos.filter((_, i) => i % 3 === 1));
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const s = Math.min((w - 40) / (maxX - minX + 1), (h - 40) / (maxY - minY + 1));
  const ox = (w - (maxX - minX) * s) / 2, oy = (h - (maxY - minY) * s) / 2;
  for (let i = 0; i < L.count; i++) {
    const x = ox + (L.pos[i * 3] - minX) * s, y = oy + (maxY - L.pos[i * 3 + 1]) * s;
    const c = [L.col[i * 3], L.col[i * 3 + 1], L.col[i * 3 + 2]].map((v) => Math.round(Math.pow(v, 1 / 2.2) * 255));
    ctx.beginPath(); ctx.arc(x, y, s * 0.34, 0, Math.PI * 2);
    if (L.kind[i]) { ctx.lineWidth = s * 0.16; ctx.strokeStyle = `rgb(${c})`; ctx.stroke(); } else { ctx.fillStyle = `rgb(${c})`; ctx.fill(); }
  }
}
