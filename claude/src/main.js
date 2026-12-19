import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

const params = new URLSearchParams(location.search);
const simulatedNow = Date.parse(params.get('now') || '');
const timeOffset = Number.isNaN(simulatedNow) ? 0 : simulatedNow - Date.now();
const FREEZE = params.has('freeze') && !Number.isNaN(simulatedNow); // for screenshots
const now = () => new Date(FREEZE ? simulatedNow : Date.now() + timeOffset);

const qualityParam = params.get('quality');
const LOW = qualityParam === 'low' ||
  (!qualityParam && (matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 600));
const ADAPTIVE = !qualityParam;
const REDUCED_MOTION = matchMedia('(prefers-reduced-motion: reduce)').matches;

const COUNT = LOW
  ? { text: 9 * 520, ribbon: 1200, bulbs: 110, foliage: 2600, baubles: 34, snow: 1000, stars: 800, ground: 1200, sparks: 700 }
  : { text: 9 * 900, ribbon: 2000, bulbs: 170, foliage: 5200, baubles: 52, snow: 1800, stars: 1500, ground: 2400, sparks: 1000 };

const TREE_H = 5.2;              // tree height in world units, base at y = 0
const TREE_R = 2.0;              // tree base radius
const STAR_TOP = TREE_H + 0.35;  // top of the star
const TEXT_Z = 0.8;              // depth of the countdown plane
const GLYPH_DEPTH = 0.14;        // particle depth of a glyph, relative to its size
const BASE_PITCH = 0.06;         // camera looks slightly down

const MORPH = {
  intro: { dur: 2.2, spread: 1.0, swirl: 2.6 },
  relayout: { dur: 1.1, spread: 0.35, swirl: 1.2 },
  tick: REDUCED_MOTION ? { dur: 0.3, spread: 0.05, swirl: 0 } : { dur: 0.6, spread: 0.24, swirl: 0.55 },
};

const SPARK_COLORS = [[1.5, 1.1, 0.5], [1.5, 1.5, 1.5], [1.5, 0.3, 0.25], [0.4, 1.5, 0.6], [0.6, 0.9, 1.6]];

const pad2 = (n) => String(n).padStart(2, '0');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const easeOutCubic = (k) => 1 - Math.pow(1 - k, 3);

// ---------------------------------------------------------------------------
// Time
// ---------------------------------------------------------------------------

// Counts down to local midnight on 25 December. Christmas Day itself shows a
// message; from Boxing Day the countdown targets next year's Christmas.
function getState(date) {
  const year = date.getFullYear();
  const christmas = new Date(year, 11, 25);
  if (date >= christmas && date < new Date(year, 11, 26)) return { mode: 'christmas', target: christmas };
  const target = date < christmas ? christmas : new Date(year + 1, 11, 25);
  let s = Math.ceil((target - date) / 1000);
  const days = Math.floor(s / 86400);
  s -= days * 86400;
  const hours = Math.floor(s / 3600);
  s -= hours * 3600;
  const minutes = Math.floor(s / 60);
  return { mode: 'countdown', target, days, hours, minutes, seconds: s - minutes * 60 };
}

const untilEl = document.getElementById('until');
const srEl = document.getElementById('sr-status');
let lastSr = '';

function updateText(st) {
  if (st.mode === 'christmas') {
    untilEl.textContent = 'Merry Christmas! The countdown restarts on Boxing Day.';
    document.title = 'Merry Christmas!';
    if (lastSr !== 'xmas') {
      srEl.textContent = 'It is Christmas Day. Merry Christmas!';
      lastSr = 'xmas';
    }
    return;
  }
  const date = st.target.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  untilEl.textContent = `until Christmas Day · ${date}`;
  document.title = `${st.days}d ${pad2(st.hours)}h ${pad2(st.minutes)}m ${pad2(st.seconds)}s · Christmas countdown`;
  const sr = `${st.days} days, ${st.hours} hours and ${st.minutes} minutes until Christmas Day.`;
  if (sr !== lastSr) {
    srEl.textContent = sr;
    lastSr = sr;
  }
}

// ---------------------------------------------------------------------------
// Fallback without WebGL
// ---------------------------------------------------------------------------

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

function startFallback() {
  document.body.classList.add('no-webgl');
  const box = document.getElementById('fallback');
  box.hidden = false;
  const out = box.querySelector('.fb-time');
  const tick = () => {
    const st = getState(now());
    out.textContent = st.mode === 'christmas'
      ? 'Merry Christmas!'
      : `${st.days}d ${pad2(st.hours)}h ${pad2(st.minutes)}m ${pad2(st.seconds)}s`;
    updateText(st);
    setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
  };
  tick();
}

// ---------------------------------------------------------------------------
// Glyph sampling: draw a character on a canvas and keep its filled pixels
// ---------------------------------------------------------------------------

const GLYPH_PX = 180;
const glyphCanvas = document.createElement('canvas');
glyphCanvas.width = glyphCanvas.height = GLYPH_PX;
const gctx = glyphCanvas.getContext('2d', { willReadFrequently: true });
const FONT = `800 ${GLYPH_PX}px "Segoe UI", Roboto, "Helvetica Neue", Helvetica, Arial, sans-serif`;
gctx.font = FONT;
const refMetrics = gctx.measureText('0');
const INK_H = (refMetrics.actualBoundingBoxAscent + refMetrics.actualBoundingBoxDescent) / GLYPH_PX || 0.72;
const BASELINE = GLYPH_PX / 2 + (refMetrics.actualBoundingBoxAscent - refMetrics.actualBoundingBoxDescent) / 2;

const advances = new Map();
function advance(ch) {
  if (!advances.has(ch)) {
    gctx.font = FONT;
    advances.set(ch, gctx.measureText(ch).width / GLYPH_PX);
  }
  return advances.get(ch);
}
const DIGIT_ADV = Math.max(...'0123456789'.split('').map(advance));

const glyphCache = new Map();
function sampleGlyph(ch) {
  let g = glyphCache.get(ch);
  if (g) return g;
  const W = GLYPH_PX;
  gctx.clearRect(0, 0, W, W);
  gctx.font = FONT;
  gctx.fillStyle = '#fff';
  gctx.textAlign = 'center';
  gctx.textBaseline = 'alphabetic';
  gctx.fillText(ch, W / 2, BASELINE);
  const d = gctx.getImageData(0, 0, W, W).data;
  const fill = [];
  const edge = [];
  for (let y = 1; y < W - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = (y * W + x) * 4 + 3;
      if (d[i] < 128) continue;
      const isEdge = d[i - 4] < 128 || d[i + 4] < 128 || d[i - W * 4] < 128 || d[i + W * 4] < 128;
      (isEdge ? edge : fill).push(x / W - 0.5, 0.5 - y / W);
    }
  }
  g = { fill, edge };
  glyphCache.set(ch, g);
  return g;
}

// Random point inside a glyph, in a unit box centred on 0. A share of the
// points sits on the outline so the shapes stay crisp.
function pickPoint(g) {
  const useEdge = g.edge.length && (Math.random() < 0.35 || !g.fill.length);
  const a = useEdge ? g.edge : g.fill;
  const n = a.length >> 1;
  if (!n) return [0, 0];
  const i = ((Math.random() * n) | 0) * 2;
  const j = 1 / GLYPH_PX;
  return [a[i] + (Math.random() - 0.5) * j, a[i + 1] + (Math.random() - 0.5) * j];
}

// ---------------------------------------------------------------------------
// Layouts
// ---------------------------------------------------------------------------

const ROW_STEP = INK_H + 0.62;        // row height in glyph sizes: digits + label + gap
const LABEL_DROP = INK_H / 2 + 0.14;  // label top below a row centre, in glyph sizes
const TRACKING = 0.04;                // extra letter spacing for the message, in glyph sizes

function countdownLayout(st, portrait) {
  const S = portrait ? 1.5 : 1.6;
  const units = [String(st.days).padStart(2, '0'), pad2(st.hours), pad2(st.minutes), pad2(st.seconds)];
  const adv = DIGIT_ADV * S;
  const gap = 0.45 * S;
  const rows = portrait ? [[0, 1], [2, 3]] : [[0, 1, 2, 3]];
  const bottomY = STAR_TOP + 0.45 + 0.8 * S;
  const glyphs = [];
  const labels = [];
  let width = 0;
  rows.forEach((row, r) => {
    const y = bottomY + (rows.length - 1 - r) * ROW_STEP * S;
    const widths = row.map((u) => units[u].length * adv);
    const total = widths.reduce((a, b) => a + b, 0) + gap * (row.length - 1);
    width = Math.max(width, total);
    let x = -total / 2;
    row.forEach((u, c) => {
      const str = units[u];
      for (let i = 0; i < str.length; i++) {
        glyphs.push({ ch: str[i], x: x + adv * (i + 0.5), y, size: S, key: `${u}.${str.length - i}` });
      }
      labels.push({ index: u, x: x + widths[c] / 2, y: y - LABEL_DROP * S });
      x += widths[c] + gap;
    });
  });
  const top = bottomY + (rows.length - 1) * ROW_STEP * S + (INK_H / 2) * S;
  return { glyphs, labels, width, top };
}

const lineWidth = (s) => [...s].reduce((w, ch) => w + advance(ch), 0) + TRACKING * (s.length - 1);

function christmasLayout(portrait, width) {
  const lines = ['MERRY', 'CHRISTMAS'];
  const maxS = portrait ? 1.35 : 1.5;
  const sizes = lines.map((l) => Math.min(maxS, width / lineWidth(l)));
  const ys = [];
  ys[1] = STAR_TOP + 0.65 + (INK_H / 2) * sizes[1];
  ys[0] = ys[1] + (INK_H / 2) * (sizes[0] + sizes[1]) + 0.35 * sizes[0];
  const glyphs = [];
  let lineMax = 0;
  lines.forEach((line, r) => {
    const S = sizes[r];
    lineMax = Math.max(lineMax, lineWidth(line) * S);
    let x = (-lineWidth(line) * S) / 2;
    [...line].forEach((ch, i) => {
      const a = advance(ch) * S;
      glyphs.push({ ch, x: x + a / 2, y: ys[r], size: S, key: `m${r}.${i}` });
      x += a + TRACKING * S;
    });
  });
  return { glyphs, width: lineMax, top: ys[0] + (INK_H / 2) * sizes[0] };
}

// ---------------------------------------------------------------------------
// Shaders
// ---------------------------------------------------------------------------

const U = { time: { value: 0 }, scale: { value: 1 } };

const FRAG = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float d2 = dot(c, c);
  if (d2 > 1.0) discard;
  float core = exp(-d2 * 7.0);
  float halo = exp(-sqrt(d2) * 3.0) * 0.15;
  gl_FragColor = vec4(vColor, (core + halo) * (1.0 - d2) * vAlpha);
}`;

// Stars, ground glitter and the tree. aChase > 0 marks ribbon particles,
// which get a wave of light travelling up the spiral.
const STATIC_VERT = /* glsl */ `
attribute vec3 aColor;
attribute float aSize;
attribute float aPhase;
attribute float aChase;
uniform float uTime;
uniform float uScale;
uniform float uTwinkle;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float b = 1.0 - uTwinkle * (0.5 + 0.5 * sin(uTime * (0.8 + 2.4 * fract(aPhase * 13.7)) + aPhase * 6.2832));
  if (aChase > 0.0) {
    float wave = 0.5 + 0.5 * sin(aChase * 42.0 - uTime * 3.0);
    b = 0.35 + 1.7 * pow(wave, 8.0);
  }
  gl_PointSize = min(aSize * uScale / -mv.z, 96.0);
  vColor = aColor * b;
  vAlpha = 1.0;
}`;

const TEXT_VERT = /* glsl */ `
attribute vec3 aColor;
attribute float aSize;
attribute float aPhase;
uniform float uTime;
uniform float uScale;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec3 p = position + 0.01 * vec3(
    sin(uTime * 1.9 + aPhase * 40.0),
    cos(uTime * 1.6 + aPhase * 31.0),
    sin(uTime * 1.3 + aPhase * 23.0));
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = min(aSize * uScale / -mv.z, 64.0);
  vColor = aColor * (0.82 + 0.18 * sin(uTime * 4.0 + aPhase * 60.0));
  vAlpha = 1.0;
}`;

const SNOW_VERT = /* glsl */ `
attribute vec3 aSeed;
attribute float aSize;
attribute float aSpeed;
uniform float uTime;
uniform float uScale;
uniform float uWind;
uniform vec3 uMin;
uniform vec3 uSize;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec3 p = uMin + aSeed * uSize;
  p.y = uMin.y + mod(aSeed.y * uSize.y - uTime * aSpeed, uSize.y);
  p.x += sin(uTime * (0.4 + aSeed.x * 0.8) + aSeed.z * 20.0) * 0.4 + uWind * (0.6 + aSeed.z * 0.8);
  p.x = uMin.x + mod(p.x - uMin.x, uSize.x);
  p.z += cos(uTime * (0.3 + aSeed.y * 0.7) + aSeed.x * 15.0) * 0.3;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = min(aSize * uScale / -mv.z, 40.0);
  float h = (p.y - uMin.y) / uSize.y;
  vAlpha = smoothstep(0.0, 0.06, h) * smoothstep(1.0, 0.9, h) * smoothstep(1.0, 4.0, -mv.z);
  vColor = vec3(0.78, 0.86, 1.0) * 0.2;
}`;

const SPARK_VERT = /* glsl */ `
attribute vec3 aColor;
attribute float aSize;
attribute float aAlpha;
uniform float uScale;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = aAlpha > 0.0 ? min(aSize * uScale / -mv.z, 64.0) : 0.0;
  vColor = aColor;
  vAlpha = aAlpha;
}`;

function pointsMaterial(vertexShader, uniforms = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: U.time, uScale: U.scale, ...uniforms },
    vertexShader,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

function makePoints(attributes, vertexShader, uniforms) {
  const g = new THREE.BufferGeometry();
  for (const [name, array, size] of attributes) g.setAttribute(name, new THREE.BufferAttribute(array, size));
  const p = new THREE.Points(g, pointsMaterial(vertexShader, uniforms));
  p.frustumCulled = false;
  return p;
}

// ---------------------------------------------------------------------------
// Particle text: one pool of particles shared by all glyphs
// ---------------------------------------------------------------------------

const PAL_GOLD = (v, glyph, glitter, out, j) => {
  const k = glitter ? 0.7 : 0.22 + Math.random() * 0.06;
  out[j] = k;
  out[j + 1] = (0.6 + 0.32 * v) * k;
  out[j + 2] = (0.26 + 0.5 * v) * k;
};

const XMAS_COLORS = [[1, 0.16, 0.14], [1, 0.72, 0.28], [0.3, 1, 0.45], [1, 0.95, 0.88]];
const PAL_XMAS = (v, glyph, glitter, out, j) => {
  const c = XMAS_COLORS[glyph % XMAS_COLORS.length];
  const k = (glitter ? 0.7 : 0.22 + Math.random() * 0.06) * (0.75 + 0.25 * v);
  out[j] = c[0] * k;
  out[j + 1] = c[1] * k;
  out[j + 2] = c[2] * k;
};

class ParticleText {
  constructor(count) {
    this.count = count;
    this.pos = new Float32Array(count * 3);
    this.from = new Float32Array(count * 3);
    this.to = new Float32Array(count * 3);
    this.swirl = new Float32Array(count * 3);
    this.start = new Float32Array(count).fill(-1);
    this.len = new Float32Array(count);
    this.color = new Float32Array(count * 3);
    this.size = new Float32Array(count);
    const phase = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const r = 10 * Math.cbrt(Math.random());
      const a = Math.random() * Math.PI * 2;
      const z = Math.random() * 2 - 1;
      const q = Math.sqrt(1 - z * z);
      this.pos[i * 3] = Math.cos(a) * q * r;
      this.pos[i * 3 + 1] = 5 + Math.sin(a) * q * r;
      this.pos[i * 3 + 2] = -2 + z * r;
      // Fewer particles on phones, so each one is a little bigger.
      this.size[i] = (Math.random() < 0.06 ? 0.08 : 0.045 + Math.random() * 0.02) * (LOW ? 1.3 : 1);
      phase[i] = Math.random();
    }
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('aColor', new THREE.BufferAttribute(this.color, 3).setUsage(THREE.DynamicDrawUsage));
    this.geometry.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    this.geometry.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    this.points = new THREE.Points(this.geometry, pointsMaterial(TEXT_VERT));
    this.points.frustumCulled = false;
    this.slots = [];
    this.palette = null;
    this.busyUntil = 0;
  }

  // Shows a list of glyphs. If only characters changed, only those glyphs
  // re-form; any other change re-forms everything.
  show(glyphs, t, palette, first) {
    const n = glyphs.length;
    const same = !first && palette === this.palette && n === this.slots.length &&
      glyphs.every((g, k) => {
        const s = this.slots[k];
        return g.key === s.key && g.x === s.x && g.y === s.y && g.size === s.size;
      });
    if (same) {
      glyphs.forEach((g, k) => {
        const s = this.slots[k];
        if (s.ch !== g.ch) {
          s.ch = g.ch;
          this.morph(s, k, t, MORPH.tick);
        }
      });
      return;
    }
    this.palette = palette;
    this.slots = glyphs.map((g, k) => ({ ...g, i0: Math.floor((k * this.count) / n), i1: Math.floor(((k + 1) * this.count) / n) }));
    const opts = first ? MORPH.intro : MORPH.relayout;
    this.slots.forEach((s, k) => this.morph(s, k, t, opts));
  }

  morph(slot, k, t, { dur, spread, swirl }) {
    const g = sampleGlyph(slot.ch);
    const { pos, from, to } = this;
    for (let i = slot.i0; i < slot.i1; i++) {
      const j = i * 3;
      from[j] = pos[j];
      from[j + 1] = pos[j + 1];
      from[j + 2] = pos[j + 2];
      const [lx, ly] = pickPoint(g);
      to[j] = slot.x + lx * slot.size;
      to[j + 1] = slot.y + ly * slot.size;
      to[j + 2] = TEXT_Z + (Math.random() - 0.5) * GLYPH_DEPTH * slot.size;
      this.swirl[j] = (Math.random() - 0.5) * swirl;
      this.swirl[j + 1] = (Math.random() - 0.5) * swirl;
      this.swirl[j + 2] = (0.3 + Math.random()) * swirl;
      this.start[i] = t + Math.random() * spread;
      this.len[i] = dur * (0.75 + Math.random() * 0.5);
      this.palette(clamp(ly / INK_H + 0.5, 0, 1), k, this.size[i] > 0.075 * (LOW ? 1.3 : 1), this.color, j);
    }
    this.busyUntil = Math.max(this.busyUntil, t + spread + dur * 1.25);
    this.geometry.attributes.aColor.needsUpdate = true;
  }

  update(t) {
    if (t > this.busyUntil + 0.1) return;
    const { pos, from, to, swirl, start, len } = this;
    for (let i = 0; i < this.count; i++) {
      const s = start[i];
      if (s < 0 || t < s) continue;
      let k = (t - s) / len[i];
      if (k >= 1) {
        k = 1;
        start[i] = -1;
      }
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      const a = Math.sin(Math.PI * e);
      const j = i * 3;
      pos[j] = from[j] + (to[j] - from[j]) * e + swirl[j] * a;
      pos[j + 1] = from[j + 1] + (to[j + 1] - from[j + 1]) * e + swirl[j + 1] * a;
      pos[j + 2] = from[j + 2] + (to[j + 2] - from[j + 2]) * e + swirl[j + 2] * a;
    }
    this.geometry.attributes.position.needsUpdate = true;
  }
}

// ---------------------------------------------------------------------------
// Sparkles for taps and Christmas Day fireworks
// ---------------------------------------------------------------------------

class Sparks {
  constructor(n) {
    this.n = n;
    this.next = 0;
    this.awake = false;
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n).fill(1);
    this.max = new Float32Array(n).fill(1);
    this.alpha = new Float32Array(n);
    this.color = new Float32Array(n * 3);
    this.size = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.color, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geometry = g;
    this.points = new THREE.Points(g, pointsMaterial(SPARK_VERT));
    this.points.frustumCulled = false;
  }

  burst(origin, count, speed) {
    for (let c = 0; c < count; c++) {
      const i = this.next;
      this.next = (this.next + 1) % this.n;
      const j = i * 3;
      const z = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const q = Math.sqrt(1 - z * z);
      const v = speed * (0.35 + Math.random() * 0.65);
      this.pos[j] = origin.x;
      this.pos[j + 1] = origin.y;
      this.pos[j + 2] = origin.z;
      this.vel[j] = Math.cos(a) * q * v;
      this.vel[j + 1] = Math.sin(a) * q * v + speed * 0.25;
      this.vel[j + 2] = z * v;
      this.life[i] = 0;
      this.max[i] = 0.9 + Math.random() * 0.9;
      const col = SPARK_COLORS[(Math.random() * SPARK_COLORS.length) | 0];
      this.color[j] = col[0];
      this.color[j + 1] = col[1];
      this.color[j + 2] = col[2];
      this.size[i] = 0.05 + Math.random() * 0.07;
    }
    this.geometry.attributes.aColor.needsUpdate = true;
    this.geometry.attributes.aSize.needsUpdate = true;
    this.awake = true;
  }

  update(dt) {
    if (!this.awake) return;
    let alive = false;
    const drag = Math.exp(-dt * 1.4);
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] >= this.max[i]) {
        this.alpha[i] = 0;
        continue;
      }
      alive = true;
      this.life[i] += dt;
      const j = i * 3;
      this.vel[j] *= drag;
      this.vel[j + 1] = this.vel[j + 1] * drag - 2.0 * dt;
      this.vel[j + 2] *= drag;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += this.vel[j + 2] * dt;
      const k = this.life[i] / this.max[i];
      this.alpha[i] = Math.max(0, 1 - k) * (0.75 + 0.25 * Math.sin(this.life[i] * 30 + i));
    }
    this.geometry.attributes.position.needsUpdate = true;
    this.geometry.attributes.aAlpha.needsUpdate = true;
    this.awake = alive;
  }
}

// ---------------------------------------------------------------------------
// Scenery
// ---------------------------------------------------------------------------

function buildSky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color(0.0005, 0.001, 0.005) },
      uHorizon: { value: new THREE.Color(0.006, 0.012, 0.04) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop;
      uniform vec3 uHorizon;
      varying vec3 vDir;
      void main() {
        float h = clamp(vDir.y, 0.0, 1.0);
        gl_FragColor = vec4(mix(uHorizon, uTop, smoothstep(0.0, 0.6, h)), 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(120, 32, 16), mat);
  sky.renderOrder = -1;
  return sky;
}

function buildStars() {
  const n = COUNT.stars;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const size = new Float32Array(n);
  const phase = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const y = 0.02 + Math.random() * 0.95;
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y) * 80;
    pos[i * 3] = Math.cos(a) * r;
    pos[i * 3 + 1] = y * 56 - 2;
    pos[i * 3 + 2] = Math.sin(a) * r;
    const b = 0.1 + Math.pow(Math.random(), 3) * 0.8;
    col[i * 3] = 0.75 * b;
    col[i * 3 + 1] = 0.82 * b;
    col[i * 3 + 2] = b;
    size[i] = 0.12 + Math.random() * 0.22;
    phase[i] = Math.random();
  }
  return makePoints(
    [['position', pos, 3], ['aColor', col, 3], ['aSize', size, 1], ['aPhase', phase, 1], ['aChase', new Float32Array(n), 1]],
    STATIC_VERT,
    { uTwinkle: { value: 0.7 } },
  );
}

function buildGround() {
  const n = COUNT.ground;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const size = new Float32Array(n);
  const phase = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = -2.4 * Math.log(1 - Math.random() * 0.93);
    const a = Math.random() * Math.PI * 2;
    pos[i * 3] = Math.cos(a) * r;
    pos[i * 3 + 1] = Math.random() * 0.03;
    pos[i * 3 + 2] = Math.sin(a) * r;
    const glitter = Math.random() < 0.05;
    const b = glitter ? 0.6 : 0.04 + Math.random() * 0.08;
    col[i * 3] = 0.62 * b;
    col[i * 3 + 1] = 0.72 * b;
    col[i * 3 + 2] = b;
    size[i] = glitter ? 0.07 : 0.04 + Math.random() * 0.025;
    phase[i] = Math.random();
  }
  return makePoints(
    [['position', pos, 3], ['aColor', col, 3], ['aSize', size, 1], ['aPhase', phase, 1], ['aChase', new Float32Array(n), 1]],
    STATIC_VERT,
    { uTwinkle: { value: 0.85 } },
  );
}

function buildLightPool() {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(1.0, 0.55, 0.22).multiplyScalar(0.07) } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        gl_FragColor = vec4(uColor, exp(-d * d * 4.0) * (1.0 - smoothstep(0.8, 1.0, d)));
      }`,
  });
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), mat);
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.01;
  return pool;
}

function buildSnow() {
  const n = COUNT.snow;
  const seed = new Float32Array(n * 3);
  const size = new Float32Array(n);
  const speed = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    seed[i * 3] = Math.random();
    seed[i * 3 + 1] = Math.random();
    seed[i * 3 + 2] = Math.random();
    size[i] = 0.04 + Math.random() * 0.07;
    speed[i] = 0.35 + Math.random() * 0.6;
  }
  return makePoints(
    [['position', new Float32Array(n * 3), 3], ['aSeed', seed, 3], ['aSize', size, 1], ['aSpeed', speed, 1]],
    SNOW_VERT,
    {
      uWind: { value: 0 },
      uMin: { value: new THREE.Vector3(-16, -1.5, -14) },
      uSize: { value: new THREE.Vector3(32, 14, 22) },
    },
  );
}

function makeStar() {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.15 : 0.36;
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    if (i) shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.08, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.03, bevelSegments: 2,
  });
  geo.center();
  const gold = new THREE.Color(1.0, 0.72, 0.28);
  const mat = new THREE.MeshStandardMaterial({
    color: gold, emissive: gold, emissiveIntensity: 0.9, metalness: 0.5, roughness: 0.35,
  });
  return new THREE.Mesh(geo, mat);
}

function buildTree() {
  const group = new THREE.Group();
  const data = []; // x, y, z, r, g, b, size, chase
  const add = (x, y, z, r, g, b, s, chase = 0) => data.push(x, y, z, r, g, b, s, chase);
  const y0 = 0.12;
  const h = TREE_H - 0.3;
  const turns = 6.25;
  const radiusAt = (t) => TREE_R * (1 - t) * 0.98 + 0.04;

  // Two light ribbons spiralling up the tree.
  const perStrand = COUNT.ribbon / 2;
  const ribbonColors = [[1.0, 0.72, 0.35], [1.0, 0.25, 0.28]];
  for (let s = 0; s < 2; s++) {
    const c = ribbonColors[s];
    for (let i = 0; i < perStrand; i++) {
      const t = i / perStrand;
      const a = t * turns * Math.PI * 2 + s * Math.PI;
      const r = radiusAt(t) + (Math.random() - 0.5) * 0.03;
      const y = y0 + t * h + (Math.random() - 0.5) * 0.03;
      add(Math.cos(a) * r, y, Math.sin(a) * r, c[0] * 0.5, c[1] * 0.5, c[2] * 0.5, 0.05 + Math.random() * 0.02, 0.001 + t);
    }
  }

  // Bulbs along the ribbons.
  const bulbColors = [[1, 0.85, 0.55], [1, 0.2, 0.15], [0.25, 1, 0.45], [0.35, 0.55, 1], [1, 0.6, 0.1]];
  for (let i = 0; i < COUNT.bulbs; i++) {
    const t = (i + 0.5) / COUNT.bulbs;
    const a = t * turns * Math.PI * 2 + (i % 2) * Math.PI;
    const r = radiusAt(t) + 0.02;
    const c = bulbColors[i % bulbColors.length];
    add(Math.cos(a) * r, y0 + t * h, Math.sin(a) * r, c[0] * 1.3, c[1] * 1.3, c[2] * 1.3, 0.13);
  }

  // Foliage: a haze of green points filling the cone, denser near its surface.
  for (let i = 0; i < COUNT.foliage; i++) {
    const depth = Math.cbrt(Math.random());
    const r = TREE_R * 0.95 * depth * Math.pow(Math.random(), 0.35);
    const a = Math.random() * Math.PI * 2;
    const g = 0.18 + Math.random() * 0.22;
    add(Math.cos(a) * r, y0 + (1 - depth) * h, Math.sin(a) * r, 0.03, g, 0.08 + Math.random() * 0.08, 0.045 + Math.random() * 0.03);
  }

  // Baubles.
  const baubleColors = [[1, 0.1, 0.12], [1, 0.72, 0.18], [0.85, 0.9, 1], [0.75, 0.15, 0.85], [0.2, 0.5, 1]];
  for (let i = 0; i < COUNT.baubles; i++) {
    const t = 0.06 + Math.random() * 0.82;
    const a = Math.random() * Math.PI * 2;
    const r = radiusAt(t) * 0.92;
    const c = baubleColors[i % baubleColors.length];
    add(Math.cos(a) * r, y0 + t * h, Math.sin(a) * r, c[0] * 0.9, c[1] * 0.9, c[2] * 0.9, 0.16 + Math.random() * 0.06);
  }

  const n = data.length / 8;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const size = new Float32Array(n);
  const phase = new Float32Array(n);
  const chase = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 8;
    pos.set(data.slice(o, o + 3), i * 3);
    col.set(data.slice(o + 3, o + 6), i * 3);
    size[i] = data[o + 6];
    chase[i] = data[o + 7];
    phase[i] = Math.random();
  }
  group.add(makePoints(
    [['position', pos, 3], ['aColor', col, 3], ['aSize', size, 1], ['aPhase', phase, 1], ['aChase', chase, 1]],
    STATIC_VERT,
    { uTwinkle: { value: 0.45 } },
  ));

  const star = makeStar();
  star.position.y = y0 + h + 0.15;
  group.add(star);

  const halo = makePoints(
    [
      ['position', new Float32Array([0, star.position.y, 0]), 3],
      ['aColor', new Float32Array([0.22, 0.14, 0.05]), 3],
      ['aSize', new Float32Array([1.5]), 1],
      ['aPhase', new Float32Array([0.3]), 1],
      ['aChase', new Float32Array([0]), 1],
    ],
    STATIC_VERT,
    { uTwinkle: { value: 0.25 } },
  );
  group.add(halo);

  return { group, star };
}

// ---------------------------------------------------------------------------
// App
// ---------------------------------------------------------------------------

function start() {
  const canvas = document.getElementById('scene');
  const labelsEl = document.getElementById('labels');
  const labelEls = [...labelsEl.children];

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  let pixelRatio = Math.min(window.devicePixelRatio || 1, LOW ? 1.5 : 2);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 400);

  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(innerWidth, innerHeight);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.6, 0.4, 0.3);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  scene.add(new THREE.AmbientLight(0xffffff, 0.4));
  const sun = new THREE.DirectionalLight(0xffffff, 2.0);
  sun.position.set(3, 8, 6);
  scene.add(sun);

  const tree = buildTree();
  const snow = buildSnow();
  const text = new ParticleText(COUNT.text);
  const sparks = new Sparks(COUNT.sparks);
  scene.add(buildSky(), buildStars(), buildGround(), buildLightPool(), tree.group, snow, text.points, sparks.points);

  // --- camera framing -------------------------------------------------------
  const view = { yaw: 0, pitch: 0, yawT: 0, pitchT: 0, dist: 0, distT: 0, targetY: 3.5, targetYT: 3.5 };
  let box = null;

  function fitCamera() {
    if (!box) return;
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const halfH = ((box.maxY - box.minY) / 2) * 1.06;
    const halfW = box.halfW * 1.08;
    view.distT = Math.max(halfH / tanV, halfW / (tanV * camera.aspect)) + TEXT_Z + 0.4;
    view.targetYT = (box.minY + box.maxY) / 2;
    if (!view.dist) {
      view.dist = view.distT * 1.5;  // start further out and dolly in
      view.targetY = view.targetYT;
    }
  }

  function setBox(layout) {
    const next = { minY: -0.6, maxY: layout.top + 0.3, halfW: Math.max(TREE_R + 0.3, layout.width / 2 + 0.25) };
    if (!box || next.maxY !== box.maxY || next.halfW !== box.halfW) {
      box = next;
      fitCamera();
    }
  }

  function updateScale() {
    const v = renderer.getDrawingBufferSize(new THREE.Vector2());
    U.scale.value = v.y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  }

  // --- state ----------------------------------------------------------------
  let t = 0;
  let lastKey = '';
  let first = true;
  let forceLayout = true;
  let portrait = innerWidth < innerHeight;
  let labelSlots = null;
  let mode = '';
  let nextFirework = 0;

  function applyState(st) {
    const cd = countdownLayout(st.mode === 'countdown' ? st : { days: 0, hours: 0, minutes: 0, seconds: 0 }, portrait);
    if (st.mode === 'christmas') {
      const msg = christmasLayout(portrait, cd.width);
      setBox({ top: Math.max(cd.top, msg.top), width: Math.max(cd.width, msg.width) });
      text.show(msg.glyphs, t, PAL_XMAS, first);
      labelSlots = null;
    } else {
      setBox(cd);
      text.show(cd.glyphs, t, PAL_GOLD, first);
      labelSlots = cd.labels;
    }
    if (mode !== st.mode) {
      mode = st.mode;
      labelsEl.classList.toggle('hidden', !labelSlots);
    }
    first = false;
    updateText(st);
  }

  // --- interaction ----------------------------------------------------------
  let dragging = false;
  let lastInteraction = -10;
  let swayAmt = 0;
  let down = null;
  const hover = { x: 0, y: 0, sx: 0, sy: 0 };
  const wind = { v: 0, offset: 0 };
  const raycaster = new THREE.Raycaster();
  const textPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -TEXT_Z);
  const hit = new THREE.Vector3();

  function burstAt(clientX, clientY) {
    const ndc = new THREE.Vector2((clientX / innerWidth) * 2 - 1, -(clientY / innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    if (!raycaster.ray.intersectPlane(textPlane, hit)) return;
    sparks.burst(hit, LOW ? 70 : 110, 3.0);
    wind.v += (Math.random() < 0.5 ? -1 : 1) * 1.6;
  }

  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    canvas.setPointerCapture(e.pointerId);
    down = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, time: performance.now(), moved: 0 };
    lastInteraction = t;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') {
      hover.x = e.clientX / innerWidth - 0.5;
      hover.y = e.clientY / innerHeight - 0.5;
    }
    if (!dragging || !down) return;
    const dx = e.clientX - down.lx;
    const dy = e.clientY - down.ly;
    down.lx = e.clientX;
    down.ly = e.clientY;
    down.moved += Math.abs(dx) + Math.abs(dy);
    view.yawT = clamp(view.yawT - dx * 0.005, -0.75, 0.75);
    view.pitchT = clamp(view.pitchT + dy * 0.003, -0.15, 0.35);
    lastInteraction = t;
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!dragging) return;
    dragging = false;
    if (down && down.moved < 10 && performance.now() - down.time < 400) burstAt(e.clientX, e.clientY);
    down = null;
    lastInteraction = t;
  });
  canvas.addEventListener('pointercancel', () => {
    dragging = false;
    down = null;
  });
  canvas.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse') hover.x = hover.y = 0;
  });
  addEventListener('keydown', (e) => {
    if (e.key === ' ' || e.key === 'Enter') burstAt(innerWidth / 2, innerHeight * 0.3);
  });

  function updateCamera(dt) {
    const idle = !dragging && t - lastInteraction > 3;
    swayAmt += ((idle && !REDUCED_MOTION ? 1 : 0) - swayAmt) * Math.min(1, dt * 0.7);
    if (idle) {
      const d = Math.exp(-dt * 0.5);
      view.yawT *= d;
      view.pitchT *= d;
    }
    hover.sx += (hover.x - hover.sx) * Math.min(1, dt * 3);
    hover.sy += (hover.y - hover.sy) * Math.min(1, dt * 3);
    const k = 1 - Math.exp(-dt * 5);
    const yawGoal = view.yawT + Math.sin(t * 0.21) * 0.3 * swayAmt + hover.sx * 0.12;
    const pitchGoal = view.pitchT + Math.sin(t * 0.17 + 1.3) * 0.04 * swayAmt - hover.sy * 0.05;
    view.yaw += (yawGoal - view.yaw) * k;
    view.pitch += (pitchGoal - view.pitch) * k;
    const k2 = 1 - Math.exp(-dt * 1.6);
    view.dist += (view.distT - view.dist) * k2;
    view.targetY += (view.targetYT - view.targetY) * k2;
    const p = BASE_PITCH + view.pitch;
    camera.position.set(
      Math.sin(view.yaw) * Math.cos(p) * view.dist,
      view.targetY + Math.sin(p) * view.dist,
      Math.cos(view.yaw) * Math.cos(p) * view.dist,
    );
    camera.lookAt(0, view.targetY, 0);
  }

  const v3 = new THREE.Vector3();
  function updateLabels() {
    if (!labelSlots) return;
    for (const l of labelSlots) {
      v3.set(l.x, l.y, TEXT_Z).project(camera);
      const x = ((v3.x + 1) / 2) * innerWidth;
      const y = ((1 - v3.y) / 2) * innerHeight;
      labelEls[l.index].style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translateX(-50%)`;
    }
  }

  // --- resize & adaptive quality --------------------------------------------
  function onResize() {
    const w = innerWidth;
    const h = innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    updateScale();
    const p = w < h;
    if (p !== portrait) {
      portrait = p;
      forceLayout = true;
    }
    fitCamera();
  }
  addEventListener('resize', onResize);
  onResize();

  const perf = { stage: 0, sum: 0, n: 0 };
  function adapt(dt) {
    if (!ADAPTIVE || perf.stage >= 2 || t < 3) return;
    perf.sum += dt;
    perf.n++;
    if (perf.n < 90) return;
    const avg = perf.sum / perf.n;
    perf.sum = 0;
    perf.n = 0;
    if (avg <= 1 / 40) {
      perf.stage = 2;
    } else if (perf.stage === 0 && pixelRatio > 1) {
      pixelRatio = 1;
      renderer.setPixelRatio(1);
      composer.setPixelRatio(1);
      onResize();
      perf.stage = 1;
    } else {
      bloom.enabled = false;
      perf.stage = 2;
    }
  }

  // --- loop -----------------------------------------------------------------
  let prevMs = performance.now();
  function frame(ms) {
    const dt = Math.min(Math.max((ms - prevMs) / 1000, 0), 0.1);
    prevMs = ms;
    t += dt;
    U.time.value = t;

    const st = getState(now());
    const key = st.mode === 'christmas' ? 'xmas' : `${st.days}|${st.hours}|${st.minutes}|${st.seconds}`;
    if (key !== lastKey || forceLayout) {
      lastKey = key;
      forceLayout = false;
      applyState(st);
    }

    text.update(t);
    sparks.update(dt);

    const grow = easeOutCubic(clamp((t - 0.2) / 1.8, 0, 1));
    tree.group.scale.setScalar(Math.max(grow, 0.001));
    tree.group.rotation.y += dt * (REDUCED_MOTION ? 0.04 : 0.12);
    // Keep the star roughly facing the viewer so it never turns edge-on.
    tree.star.rotation.y = -tree.group.rotation.y + view.yaw + Math.sin(t * 0.9) * 0.45;

    wind.v *= Math.exp(-dt * 0.9);
    wind.offset += (0.12 + wind.v) * dt;
    snow.material.uniforms.uWind.value = wind.offset;

    if (mode === 'christmas' && t > nextFirework) {
      nextFirework = t + (REDUCED_MOTION ? 2.5 : 0.6 + Math.random() * 0.9);
      const o = new THREE.Vector3((Math.random() - 0.5) * 9, view.targetY + 1 + Math.random() * 4, -2 - Math.random() * 3);
      sparks.burst(o, LOW ? 70 : 120, 3.2);
    }

    updateCamera(dt);
    updateLabels();
    composer.render();
    adapt(dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // Browsers pause animation frames in background tabs, so the tab title keeps
  // counting on a timer of its own.
  const tickText = () => {
    updateText(getState(now()));
    setTimeout(tickText, 1000 - (Date.now() % 1000) + 5);
  };
  tickText();
}

if (webglAvailable()) {
  try {
    start();
  } catch (err) {
    console.error(err);
    startFallback();
  }
} else {
  startFallback();
}
