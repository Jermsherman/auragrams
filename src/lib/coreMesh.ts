/**
 * Lightweight WebGL meshes for Heart and Cube cores.
 * Sphere keeps the original CSS OrbVisual. Callers must dispose() on unmount
 * or when the shape changes so GPU buffers are released.
 */

import {
  CORE_REST_PITCH,
  CORE_REST_YAW,
  normalizeCoreShape,
  type CoreShape,
} from "./coreShape";

export type MeshBuffers = {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint16Array;
};

type GpuMesh = {
  pos: WebGLBuffer;
  nrm: WebGLBuffer;
  idx: WebGLBuffer;
  count: number;
};

export type CoreRenderer = {
  setShape: (shape: CoreShape) => void;
  setColors: (primary: string, secondary: string, glow: string) => void;
  draw: (opts: {
    yaw: number;
    pitch: number;
    scale: number;
    bass: number;
    treble: number;
    pulse: number;
    time: number;
  }) => void;
  resize: (cssWidth: number, cssHeight: number, dpr: number) => void;
  dispose: () => void;
  readonly shape: CoreShape;
};

function heart2d(t: number): [number, number] {
  const x = 16 * Math.sin(t) ** 3;
  const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
  return [x / 18, (y + 1.2) / 18];
}

function pushTri(
  positions: number[],
  normals: number[],
  indices: number[],
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number],
) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
  const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  nx /= len; ny /= len; nz /= len;
  const base = positions.length / 3;
  for (const p of [a, b, c]) {
    positions.push(p[0], p[1], p[2]);
    normals.push(nx, ny, nz);
  }
  indices.push(base, base + 1, base + 2);
}

export function buildHeartMesh(): MeshBuffers {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const rings = 28;
  const slices = 48;
  const depth = 0.42;
  const grid: [number, number, number][][] = [];

  for (let i = 0; i <= rings; i++) {
    const v = i / rings;
    const z = (v * 2 - 1) * depth;
    const bulge = Math.cos((v * 2 - 1) * Math.PI * 0.5);
    const scale = 0.62 + 0.38 * bulge;
    const row: [number, number, number][] = [];
    for (let j = 0; j <= slices; j++) {
      const t = (j / slices) * Math.PI * 2;
      const [x, y] = heart2d(t);
      row.push([x * scale, y * scale, z * (0.75 + 0.25 * bulge)]);
    }
    grid.push(row);
  }

  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < slices; j++) {
      const a = grid[i][j];
      const b = grid[i][j + 1];
      const c = grid[i + 1][j + 1];
      const d = grid[i + 1][j];
      pushTri(positions, normals, indices, a, b, c);
      pushTri(positions, normals, indices, a, c, d);
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices),
  };
}

function roundedBoxPoint(x: number, y: number, z: number, bevel: number): [number, number, number] {
  const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
  const inner = 1 - bevel;
  const cx = Math.max(-inner, Math.min(inner, x));
  const cy = Math.max(-inner, Math.min(inner, y));
  const cz = Math.max(-inner, Math.min(inner, z));
  let dx = x - cx, dy = y - cy, dz = z - cz;
  const len = Math.hypot(dx, dy, dz);
  if (len > 1e-6 && (ax > inner || ay > inner || az > inner)) {
    dx = (dx / len) * bevel;
    dy = (dy / len) * bevel;
    dz = (dz / len) * bevel;
    return [cx + dx, cy + dy, cz + dz];
  }
  return [x, y, z];
}

export function buildCubeMesh(): MeshBuffers {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const div = 10;
  const bevel = 0.16;
  const faces: Array<(u: number, v: number) => [number, number, number]> = [
    (u, v) => [1, u, v],
    (u, v) => [-1, u, v],
    (u, v) => [u, 1, v],
    (u, v) => [u, -1, v],
    (u, v) => [u, v, 1],
    (u, v) => [u, v, -1],
  ];

  for (const face of faces) {
    const grid: [number, number, number][][] = [];
    for (let i = 0; i <= div; i++) {
      const row: [number, number, number][] = [];
      const u = (i / div) * 2 - 1;
      for (let j = 0; j <= div; j++) {
        const v = (j / div) * 2 - 1;
        row.push(roundedBoxPoint(...face(u, v), bevel));
      }
      grid.push(row);
    }
    for (let i = 0; i < div; i++) {
      for (let j = 0; j < div; j++) {
        const a = grid[i][j];
        const b = grid[i][j + 1];
        const c = grid[i + 1][j + 1];
        const d = grid[i + 1][j];
        pushTri(positions, normals, indices, a, d, c);
        pushTri(positions, normals, indices, a, c, b);
      }
    }
  }

  // Fit cube to a similar perceived size as the sphere.
  for (let i = 0; i < positions.length; i++) positions[i] *= 0.72;

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices),
  };
}

const VERT = `
attribute vec3 aPos;
attribute vec3 aNrm;
uniform mat4 uMvp;
uniform mat3 uNrm;
varying vec3 vN;
varying vec3 vP;
void main() {
  vN = normalize(uNrm * aNrm);
  vP = aPos;
  gl_Position = uMvp * vec4(aPos, 1.0);
}
`;

const FRAG = `
precision mediump float;
uniform vec3 uPrimary;
uniform vec3 uSecondary;
uniform vec3 uGlow;
uniform float uBass;
uniform float uTreble;
uniform float uPulse;
uniform float uTime;
uniform float uCube;
varying vec3 vN;
varying vec3 vP;
void main() {
  vec3 n = normalize(vN);
  vec3 light = normalize(vec3(0.45, 0.75, 0.55));
  float diff = max(dot(n, light), 0.0);
  float rim = pow(1.0 - max(dot(n, vec3(0.0, 0.0, 1.0)), 0.0), 2.2);
  float bevel = uCube * pow(1.0 - abs(n.x * n.y * n.z) * 3.4, 2.0);
  vec3 base = mix(uPrimary, uSecondary, 0.35 + 0.35 * n.y);
  vec3 color = base * (0.28 + 0.72 * diff);
  color += uGlow * rim * 0.55;
  color += uGlow * bevel * (0.18 + uTreble * 0.85);
  color += uGlow * uPulse * 0.35;
  color += uSecondary * uBass * 0.12;
  gl_FragColor = vec4(color, 0.96);
}
`;

function compile(gl: WebGLRenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type);
  if (!sh) throw new Error("shader");
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(sh) || "compile failed";
    gl.deleteShader(sh);
    throw new Error(info);
  }
  return sh;
}

function cssRgb(color: string): [number, number, number] {
  if (typeof document === "undefined") return [0.7, 0.45, 0.85];
  const c = document.createElement("canvas");
  c.width = 1;
  c.height = 1;
  const ctx = c.getContext("2d");
  if (!ctx) return [0.7, 0.45, 0.85];
  ctx.fillStyle = "#b48cff";
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 1, 1);
  const d = ctx.getImageData(0, 0, 1, 1).data;
  return [d[0] / 255, d[1] / 255, d[2] / 255];
}

function mat4Identity(): Float32Array {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

function multiply(a: Float32Array, b: Float32Array): Float32Array {
  const o = new Float32Array(16);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      o[i * 4 + j] =
        a[0 * 4 + j] * b[i * 4 + 0] +
        a[1 * 4 + j] * b[i * 4 + 1] +
        a[2 * 4 + j] * b[i * 4 + 2] +
        a[3 * 4 + j] * b[i * 4 + 3];
    }
  }
  return o;
}

function perspective(fov: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1 / Math.tan(fov / 2);
  const nf = 1 / (near - far);
  const o = mat4Identity();
  o[0] = f / aspect;
  o[5] = f;
  o[10] = (far + near) * nf;
  o[11] = -1;
  o[14] = 2 * far * near * nf;
  o[15] = 0;
  return o;
}

function translate(z: number): Float32Array {
  const o = mat4Identity();
  o[14] = z;
  return o;
}

function rotateXY(pitch: number, yaw: number): Float32Array {
  const cx = Math.cos(pitch), sx = Math.sin(pitch);
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const rx = new Float32Array([1, 0, 0, 0, 0, cx, sx, 0, 0, -sx, cx, 0, 0, 0, 0, 1]);
  const ry = new Float32Array([cy, 0, -sy, 0, 0, 1, 0, 0, sy, 0, cy, 0, 0, 0, 0, 1]);
  return multiply(ry, rx);
}

function scaleMat(s: number): Float32Array {
  const o = mat4Identity();
  o[0] = o[5] = o[10] = s;
  return o;
}

function normalMat(m: Float32Array): Float32Array {
  return new Float32Array([m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]]);
}

function uploadMesh(gl: WebGLRenderingContext, mesh: MeshBuffers): GpuMesh {
  const pos = gl.createBuffer();
  const nrm = gl.createBuffer();
  const idx = gl.createBuffer();
  if (!pos || !nrm || !idx) throw new Error("buffer");
  gl.bindBuffer(gl.ARRAY_BUFFER, pos);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.positions, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER, nrm);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.normals, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idx);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
  return { pos, nrm, idx, count: mesh.indices.length };
}

function deleteMesh(gl: WebGLRenderingContext, mesh: GpuMesh | null) {
  if (!mesh) return;
  gl.deleteBuffer(mesh.pos);
  gl.deleteBuffer(mesh.nrm);
  gl.deleteBuffer(mesh.idx);
}

export function createCoreRenderer(canvas: HTMLCanvasElement): CoreRenderer | null {
  const gl = canvas.getContext("webgl", {
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
    preserveDrawingBuffer: true,
  });
  if (!gl) return null;

  let program: WebGLProgram | null = null;
  let vs: WebGLShader | null = null;
  let fs: WebGLShader | null = null;
  let gpu: GpuMesh | null = null;
  let shape: CoreShape = "heart";
  let primary: [number, number, number] = [0.72, 0.45, 0.86];
  let secondary: [number, number, number] = [0.45, 0.32, 0.78];
  let glow: [number, number, number] = [0.85, 0.62, 1];
  let disposed = false;

  try {
    vs = compile(gl, gl.VERTEX_SHADER, VERT);
    fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
    program = gl.createProgram();
    if (!program) throw new Error("program");
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(program) || "link");
    }
  } catch {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    if (program) gl.deleteProgram(program);
    return null;
  }

  const locPos = gl.getAttribLocation(program, "aPos");
  const locNrm = gl.getAttribLocation(program, "aNrm");
  const uMvp = gl.getUniformLocation(program, "uMvp");
  const uNrm = gl.getUniformLocation(program, "uNrm");
  const uPrimary = gl.getUniformLocation(program, "uPrimary");
  const uSecondary = gl.getUniformLocation(program, "uSecondary");
  const uGlow = gl.getUniformLocation(program, "uGlow");
  const uBass = gl.getUniformLocation(program, "uBass");
  const uTreble = gl.getUniformLocation(program, "uTreble");
  const uPulse = gl.getUniformLocation(program, "uPulse");
  const uTime = gl.getUniformLocation(program, "uTime");
  const uCube = gl.getUniformLocation(program, "uCube");

  const loadShape = (next: CoreShape) => {
    const resolved = normalizeCoreShape(next);
    if (resolved === "sphere") return;
    deleteMesh(gl, gpu);
    gpu = uploadMesh(gl, resolved === "cube" ? buildCubeMesh() : buildHeartMesh());
    shape = resolved;
  };

  loadShape("heart");

  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

  return {
    get shape() {
      return shape;
    },
    setShape(next) {
      if (disposed) return;
      const resolved = normalizeCoreShape(next);
      if (resolved === "sphere" || resolved === shape) return;
      loadShape(resolved);
    },
    setColors(p, s, g) {
      primary = cssRgb(p);
      secondary = cssRgb(s);
      glow = cssRgb(g);
    },
    resize(cssWidth, cssHeight, dpr) {
      const w = Math.max(1, Math.floor(cssWidth * dpr));
      const h = Math.max(1, Math.floor(cssHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    },
    draw({ yaw, pitch, scale, bass, treble, pulse, time }) {
      if (disposed || !program || !gpu) return;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(program);

      const aspect = canvas.width / Math.max(1, canvas.height);
      // Fixed camera distance so switching cores never zooms the Aura.
      const proj = perspective(0.72, aspect, 0.1, 12);
      const view = translate(-3.15);
      const model = multiply(
        rotateXY(CORE_REST_PITCH[shape] + pitch, CORE_REST_YAW[shape] + yaw),
        scaleMat(scale),
      );
      const mvp = multiply(proj, multiply(view, model));

      gl.uniformMatrix4fv(uMvp, false, mvp);
      gl.uniformMatrix3fv(uNrm, false, normalMat(model));
      gl.uniform3fv(uPrimary, primary);
      gl.uniform3fv(uSecondary, secondary);
      gl.uniform3fv(uGlow, glow);
      gl.uniform1f(uBass, bass);
      gl.uniform1f(uTreble, treble);
      gl.uniform1f(uPulse, pulse);
      gl.uniform1f(uTime, time);
      gl.uniform1f(uCube, shape === "cube" ? 1 : 0);

      gl.bindBuffer(gl.ARRAY_BUFFER, gpu.pos);
      gl.enableVertexAttribArray(locPos);
      gl.vertexAttribPointer(locPos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, gpu.nrm);
      gl.enableVertexAttribArray(locNrm);
      gl.vertexAttribPointer(locNrm, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gpu.idx);
      gl.drawElements(gl.TRIANGLES, gpu.count, gl.UNSIGNED_SHORT, 0);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      deleteMesh(gl, gpu);
      gpu = null;
      if (program) gl.deleteProgram(program);
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      program = null;
      vs = null;
      fs = null;
      const lose = gl.getExtension("WEBGL_lose_context");
      lose?.loseContext();
    },
  };
}
