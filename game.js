// Moth & Moonflower v0.5.0 — Three.js view over the pure sim in
// physics.js. A moonlit conservatory garden: deep indigo night,
// silver-green hedges, cream moonflowers, amber lamps, patterned
// moths. Toggle lamps for free, Flutter to drift every moth one
// cell toward its nearest lit lamp, settle each on its own colour
// of moonflower before moonset. No oracle anywhere: the UI shows
// which lamps are lit and every colour — never which toggles to make.
import * as THREE from 'three';
import {
  VERSION, COLOURS, LEVELS, levelById, createState, applyToggle,
  applyFlutter, spendPollen, POLLEN_COSTS, batAt, breezeOn,
  budgetOf, scoreFor, rankFor,
} from './physics.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const unlockAll = params.get('unlock') === '1';

// ---------------- save ----------------
const SAVE_KEY = 'moth-and-moonflower-save-v1';
let save = { unlocked: 1, best: {}, pollen: 0,
  settings: { volume: 80, shake: true, flash: true, music: true, muted: false } };
try {
  const raw = localStorage.getItem(SAVE_KEY);
  if (raw) save = { ...save, ...JSON.parse(raw),
    settings: { ...save.settings, ...(JSON.parse(raw).settings || {}) } };
} catch { /* fresh garden */ }
function persist() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { /* private mode */ }
}

// ---------------- audio ----------------
let audio = null;
function ensureAudio() {
  if (audio) { if (audio.ctx.state === 'suspended') audio.ctx.resume(); return audio; }
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const master = ctx.createGain();
  master.gain.value = save.settings.muted ? 0 : save.settings.volume / 100 * 0.9;
  // Gentle bus compression so chime + whoosh + crickets sit together
  // instead of stacking into a spike on a delivery turn.
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -20; comp.ratio.value = 5;
  comp.attack.value = 0.004; comp.release.value = 0.24;
  master.connect(comp); comp.connect(ctx.destination);
  audio = { ctx, master, ambience: null };
  startAmbience();
  return audio;
}
function tone(freq, dur, { type = 'sine', gain = 0.16, slide = null, delay = 0 } = {}) {
  if (!audio) return;
  const { ctx, master } = audio;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator(); const g = ctx.createGain();
  osc.type = type; osc.frequency.setValueAtTime(freq, t);
  if (slide) osc.frequency.exponentialRampToValueAtTime(slide, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g); g.connect(master);
  osc.start(t); osc.stop(t + dur + 0.05);
}
function noiseBurst(dur, gain, freq) {
  if (!audio) return;
  const { ctx, master } = audio;
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const filter = ctx.createBiquadFilter(); filter.type = 'bandpass';
  filter.frequency.value = freq; filter.Q.value = 1.1;
  const g = ctx.createGain(); g.gain.value = gain;
  src.connect(filter); filter.connect(g); g.connect(master);
  src.start();
}
function startAmbience() {
  if (!audio || audio.ambience) return;
  const { ctx, master } = audio;
  const g = ctx.createGain(); g.gain.value = save.settings.music ? 0.035 : 0;
  g.connect(master);
  // Slow night pad: two detuned sines a fifth apart, breathing.
  [196, 294].forEach((f) => {
    const osc = ctx.createOscillator(); osc.type = 'sine'; osc.frequency.value = f;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lfoGain = ctx.createGain(); lfoGain.gain.value = 1.6;
    lfo.connect(lfoGain); lfoGain.connect(osc.frequency);
    osc.connect(g); osc.start(); lfo.start();
  });
  audio.ambience = g;
  // Occasional cricket chirps.
  const chirp = () => {
    if (save.settings.music && !save.settings.muted) {
      const base = 4200 + Math.random() * 600;
      for (let i = 0; i < 3; i++) tone(base, 0.05, { gain: 0.012, delay: i * 0.09 });
    }
    setTimeout(chirp, 2600 + Math.random() * 4200);
  };
  setTimeout(chirp, 1800);
}
// The night pad breathes up as lamps light and moths settle —
// music lift tied to garden state, never to a timer.
function liftAmbience() {
  if (!audio || !audio.ambience) return;
  const lit = state ? state.lamps.filter(Boolean).length : 0;
  const settled = state ? state.moths.filter((m) => m.delivered).length : 0;
  const target = save.settings.music ? 0.03 + lit * 0.008 + settled * 0.009 : 0;
  audio.ambience.gain.linearRampToValueAtTime(
    target, audio.ctx.currentTime + 0.8);
}
// Each lamp has its own voice on a pentatonic ladder, so the ear
// learns which lamp flared before the eye finds it.
const LAMP_VOICES = [880, 988, 1175, 1319];
const sfx = {
  toggleLit(i = 0) {
    const base = LAMP_VOICES[i % LAMP_VOICES.length];
    tone(base, 0.22, { gain: 0.11 });
    tone(base * 1.5, 0.32, { gain: 0.06, delay: 0.05 });
    noiseBurst(0.08, 0.03, 3200);
  },
  toggleDark(i = 0) {
    const base = LAMP_VOICES[i % LAMP_VOICES.length];
    tone(base * 0.75, 0.22, { gain: 0.08, slide: base * 0.5 });
  },
  flutter(moving = 1) {
    noiseBurst(0.34, 0.1 + moving * 0.02, 820 + moving * 90);
    tone(523, 0.26, { gain: 0.045, slide: 784 });
  },
  delivered(settled = 1) {
    // The arpeggio climbs as the garden fills: later blooms sing higher.
    const root = [659, 740, 831, 932][Math.min(3, settled - 1)] || 659;
    [1, 1.335, 1.782].forEach((m, i) => tone(root * m, 0.42, { gain: 0.1, delay: i * 0.085 }));
  },
  denial() {
    tone(196, 0.22, { type: 'triangle', gain: 0.13, slide: 147 });
    noiseBurst(0.07, 0.05, 300);
  },
  wrong() {
    tone(392, 0.16, { type: 'triangle', gain: 0.1, slide: 349 });
    tone(311, 0.2, { type: 'triangle', gain: 0.09, delay: 0.11, slide: 262 });
  },
  bask() { tone(1047, 0.3, { gain: 0.05 }); tone(1568, 0.24, { gain: 0.03, delay: 0.07 }); },
  shadow() { noiseBurst(0.18, 0.05, 520); tone(330, 0.2, { gain: 0.04, slide: 294 }); },
  moonset(left) {
    // A low silver tick as the moon thins; pitch rises with urgency.
    tone(left <= 1 ? 1568 : 1175, 0.16, { gain: 0.07 });
    if (left <= 1) tone(2093, 0.22, { gain: 0.05, delay: 0.14 });
  },
  won() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.55, { gain: 0.11, delay: i * 0.12 })); },
  lost() { [392, 330, 262].forEach((f, i) => tone(f, 0.5, { type: 'triangle', gain: 0.1, delay: i * 0.18 })); },
  breeze() { noiseBurst(0.5, 0.07, 1500); tone(659, 0.4, { gain: 0.03, slide: 988 }); },
  batScare() {
    tone(1568, 0.16, { type: 'triangle', gain: 0.09, slide: 784 });
    tone(2093, 0.12, { type: 'triangle', gain: 0.06, slide: 1047, delay: 0.07 });
    noiseBurst(0.16, 0.06, 2400);
  },
  pollen() { [988, 1319, 1568].forEach((f, i) => tone(f, 0.3, { gain: 0.07, delay: i * 0.06 })); },
  hush() { tone(523, 0.45, { gain: 0.06, slide: 392 }); noiseBurst(0.3, 0.03, 700); },
  hover() { tone(1175, 0.06, { gain: 0.025 }); },
  click() { tone(784, 0.09, { gain: 0.06 }); },
};

// ---------------- renderer / scene ----------------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.31;
$('canvas-wrap').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x141a3d, 26, 58);
const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 140);

const hemi = new THREE.HemisphereLight(0x9db1e2, 0x24382e, 1.0);
scene.add(hemi);
const moonLight = new THREE.DirectionalLight(0xdfe8ff, 1.75);
moonLight.position.set(-9, 15, -6);
moonLight.castShadow = true;
moonLight.shadow.mapSize.set(2048, 2048);
moonLight.shadow.camera.left = -11; moonLight.shadow.camera.right = 11;
moonLight.shadow.camera.top = 11; moonLight.shadow.camera.bottom = -11;
moonLight.shadow.bias = -0.0004;
scene.add(moonLight);
const fill = new THREE.DirectionalLight(0xffd9a0, 0.28);
fill.position.set(8, 6, 9);
scene.add(fill);
// lilac rim from behind the glasshouse so hedges, wings and the
// bat lift off the indigo instead of sinking into it
const rim = new THREE.DirectionalLight(0xb79ce0, 0.55);
rim.position.set(7, 10, -14);
scene.add(rim);

// ---------------- procedural textures ----------------
function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const lawnTex = canvasTexture(512, 512, (g, w, h) => {
  g.fillStyle = '#274435'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 8; i++) { // mowing stripes
    g.fillStyle = i % 2 ? 'rgba(255,255,230,0.05)' : 'rgba(0,0,20,0.07)';
    g.fillRect(i * w / 8, 0, w / 8, h);
  }
  for (let i = 0; i < 3400; i++) { // grass speckle
    const x = Math.random() * w; const y = Math.random() * h;
    g.fillStyle = ['#2f5240', '#1e382b', '#3a6350', '#466f57'][i % 4];
    g.fillRect(x, y, 2, 3 + Math.random() * 3);
  }
  for (let i = 0; i < 90; i++) { // tiny night daisies
    g.fillStyle = 'rgba(240,238,220,0.75)';
    g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 1.6, 0, 7); g.fill();
  }
});
lawnTex.wrapS = lawnTex.wrapT = THREE.RepeatWrapping;
lawnTex.repeat.set(7, 7);
const stoneTex = canvasTexture(256, 256, (g, w, h) => {
  g.fillStyle = '#aeb9d4'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 46; i++) { // broad mineral clouds
    g.fillStyle = ['rgba(140,155,190,0.35)', 'rgba(205,214,235,0.32)',
      'rgba(120,135,175,0.28)'][i % 3];
    g.beginPath();
    g.ellipse(Math.random() * w, Math.random() * h,
      24 + Math.random() * 52, 14 + Math.random() * 30, Math.random() * 3, 0, 7);
    g.fill();
  }
  for (let i = 0; i < 1500; i++) {
    g.fillStyle = ['#98a6c6', '#c2cbe2', '#8b9abc'][i % 3];
    g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
  }
  g.strokeStyle = 'rgba(52,62,96,0.5)'; g.lineWidth = 1.6; // hairline cracks
  for (let i = 0; i < 5; i++) {
    let x = Math.random() * w; let y = Math.random() * h;
    g.beginPath(); g.moveTo(x, y);
    for (let j = 0; j < 5; j++) { x += (Math.random() - 0.5) * 56; y += (Math.random() - 0.5) * 56; g.lineTo(x, y); }
    g.stroke();
  }
  for (let i = 0; i < 260; i++) { // moss creeping in from the edges
    const edge = i % 4;
    const x = edge === 0 ? Math.random() * 26 : edge === 1 ? w - Math.random() * 26 : Math.random() * w;
    const y = edge === 2 ? Math.random() * 26 : edge === 3 ? h - Math.random() * 26 : Math.random() * h;
    g.fillStyle = ['rgba(74,110,88,0.75)', 'rgba(96,132,104,0.65)'][i % 2];
    g.beginPath(); g.arc(x, y, 1.6 + Math.random() * 3.2, 0, 7); g.fill();
  }
  g.strokeStyle = 'rgba(38,46,80,0.65)'; g.lineWidth = 6;
  g.strokeRect(3, 3, w - 6, h - 6);
  g.strokeStyle = 'rgba(240,244,255,0.35)'; g.lineWidth = 2;
  g.strokeRect(9, 9, w - 18, h - 18);
});
// Silver-green leaf clusters for every hedge surface: clipped
// topiary, not flat green boxes. Cream blossom dots throughout.
const leafTex = canvasTexture(256, 256, (g, w, h) => {
  g.fillStyle = '#2e4d3f'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 1500; i++) {
    const x = Math.random() * w; const y = Math.random() * h;
    g.save(); g.translate(x, y); g.rotate(Math.random() * Math.PI);
    g.fillStyle = ['#41685a', '#557f6b', '#6b9478', '#37594a', '#7fa58a'][i % 5];
    g.beginPath(); g.ellipse(0, 0, 5.5 + Math.random() * 4, 2.4 + Math.random() * 1.8, 0, 0, 7); g.fill();
    g.restore();
  }
  for (let i = 0; i < 42; i++) {
    g.fillStyle = 'rgba(246,239,220,0.9)';
    g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 1.8 + Math.random() * 1.6, 0, 7); g.fill();
  }
});
leafTex.wrapS = leafTex.wrapT = THREE.RepeatWrapping;
function wingTexture(hex) {
  return canvasTexture(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const grad = g.createRadialGradient(30, 128, 10, 150, 128, 190);
    grad.addColorStop(0, hex); grad.addColorStop(0.45, hex); grad.addColorStop(1, '#f6efdc');
    g.fillStyle = grad;
    g.beginPath(); // forewing
    g.moveTo(18, 128);
    g.bezierCurveTo(70, 18, 205, 8, 240, 74);
    g.bezierCurveTo(252, 128, 170, 150, 60, 146);
    g.closePath(); g.fill();
    g.strokeStyle = 'rgba(24,28,58,0.6)'; g.lineWidth = 6; g.stroke();
    g.beginPath(); // hindwing
    g.moveTo(24, 140);
    g.bezierCurveTo(90, 150, 190, 168, 196, 214);
    g.bezierCurveTo(150, 250, 50, 226, 24, 168);
    g.closePath(); g.fill();
    g.strokeStyle = 'rgba(24,28,58,0.6)'; g.lineWidth = 6; g.stroke();
    // eye spots + banding, the moth's signature pattern
    g.fillStyle = 'rgba(24,28,58,0.85)';
    [[168, 82, 21], [132, 196, 15]].forEach(([x, y, r]) => {
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      g.fillStyle = '#fff6dd';
      g.beginPath(); g.arc(x, y, r * 0.42, 0, 7); g.fill();
      g.fillStyle = 'rgba(24,28,58,0.85)';
    });
    g.strokeStyle = 'rgba(24,28,58,0.4)'; g.lineWidth = 7;
    g.beginPath(); g.moveTo(52, 42); g.quadraticCurveTo(96, 128, 52, 214); g.stroke();
    g.beginPath(); g.moveTo(96, 30); g.quadraticCurveTo(140, 128, 96, 232); g.stroke();
  });
}
const glowTex = canvasTexture(128, 128, (g, w, h) => {
  const grad = g.createRadialGradient(64, 64, 2, 64, 64, 62);
  grad.addColorStop(0, 'rgba(255,232,180,1)');
  grad.addColorStop(0.35, 'rgba(255,200,110,0.55)');
  grad.addColorStop(1, 'rgba(255,190,90,0)');
  g.fillStyle = grad; g.fillRect(0, 0, w, h);
});

// ---------------- environment (layered backdrop) ----------------
const env = new THREE.Group();
scene.add(env);
{
  // gradient night sky dome
  const skyTex = canvasTexture(64, 512, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#0a0f30'); grad.addColorStop(0.45, '#1b2350');
    grad.addColorStop(0.75, '#2c3568'); grad.addColorStop(1, '#3d4479');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
  });
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(64, 24, 16),
    new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false }));
  env.add(sky);
  // stars
  const starGeo = new THREE.BufferGeometry();
  const starPos = [];
  for (let i = 0; i < 900; i++) {
    const a = Math.random() * Math.PI * 2;
    const e = Math.random() * Math.PI * 0.48 + 0.06;
    const r = 58;
    starPos.push(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  env.add(new THREE.Points(starGeo, new THREE.PointsMaterial({
    color: 0xe8ecff, size: 0.16, sizeAttenuation: true, fog: false,
    transparent: true, opacity: 0.9 })));
  // the moon: disc + halo, upper left where the key light sits
  const moon = new THREE.Mesh(new THREE.CircleGeometry(2.6, 40),
    new THREE.MeshBasicMaterial({ color: 0xf6efdc, fog: false }));
  moon.position.set(-19, 17.5, -34); moon.lookAt(0, 2, 10);
  env.add(moon);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: 0xdfe8ff, transparent: true, opacity: 0.75,
    depthWrite: false, fog: false }));
  halo.scale.set(17, 17, 1); halo.position.copy(moon.position);
  env.add(halo);
  // lawn
  const lawn = new THREE.Mesh(new THREE.CircleGeometry(30, 48),
    new THREE.MeshStandardMaterial({ map: lawnTex, roughness: 1 }));
  lawn.rotation.x = -Math.PI / 2; lawn.position.y = -0.06;
  lawn.receiveShadow = true;
  env.add(lawn);
  // conservatory glasshouse silhouette behind the garden
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x9fc4d8, transparent: true, opacity: 0.16, roughness: 0.15,
    metalness: 0.1, side: THREE.DoubleSide, depthWrite: false });
  const ribMat = new THREE.MeshStandardMaterial({ color: 0xc9d4ea, roughness: 0.4, metalness: 0.55 });
  const house = new THREE.Group();
  const arch = new THREE.Mesh(
    new THREE.CylinderGeometry(7.5, 7.5, 15, 24, 1, true, 0, Math.PI), glassMat);
  arch.rotation.z = Math.PI / 2; arch.rotation.y = Math.PI / 2;
  arch.position.y = 0.4;
  house.add(arch);
  for (let i = -3; i <= 3; i++) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(7.5, 0.055, 6, 32, Math.PI), ribMat);
    rib.position.set(i * 2.4, 0.4, 0);
    house.add(rib);
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 4) * Math.PI;
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 15.4, 6), ribMat);
    rail.rotation.z = Math.PI / 2;
    rail.position.set(0, 0.4 + Math.sin(a) * 7.5, Math.cos(a) * 7.5);
    house.add(rail);
  }
  // warm lamplit windows inside the glasshouse
  for (let i = -2; i <= 2; i++) {
    const win = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: 0xffc98a, transparent: true, opacity: 0.34,
      depthWrite: false }));
    win.scale.set(3.4, 4.6, 1);
    win.position.set(i * 2.9, 2.6, -1.5);
    house.add(win);
  }
  house.position.set(0, 0, -13.5);
  env.add(house);
  // layered hedge rows + trees ringing the garden
  const hedgeMatFar = new THREE.MeshStandardMaterial({ map: leafTex, color: 0x8fae9c, roughness: 1 });
  const hedgeMatMid = new THREE.MeshStandardMaterial({ map: leafTex, color: 0xa9c4b2, roughness: 1 });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x3a2f33, roughness: 1 });
  const blobGeo = new THREE.SphereGeometry(1, 10, 8);
  function hedgeRow(z, mat, scale, count, spread) {
    for (let i = 0; i < count; i++) {
      const x = -spread / 2 + (i / (count - 1)) * spread + (Math.random() - 0.5) * 0.8;
      const blob = new THREE.Mesh(blobGeo, mat);
      blob.scale.set(scale * (1.5 + Math.random()), scale * (0.9 + Math.random() * 0.5), scale);
      blob.position.set(x, scale * 0.55, z + (Math.random() - 0.5) * 0.9);
      blob.castShadow = true;
      env.add(blob);
    }
  }
  hedgeRow(-10.5, hedgeMatFar, 1.15, 13, 30);
  // foreground topiary silhouettes frame the shot (desktop + portrait)
  [[-11.5, 8.6, 1.5], [11.5, 8.6, 1.5], [-13.5, 5.5, 1.15], [13.5, 5.5, 1.15]]
    .forEach(([x, z, sc]) => {
      const blob = new THREE.Mesh(blobGeo, hedgeMatFar);
      blob.scale.set(sc * 1.7, sc, sc * 1.2);
      blob.position.set(x, sc * 0.45, z);
      env.add(blob);
    });
  hedgeRow(-8.2, hedgeMatMid, 0.85, 11, 26);
  hedgeRow(10.2, hedgeMatMid, 0.62, 10, 30);
  for (let i = 0; i < 9; i++) {
    const side = i % 2 ? 1 : -1;
    const x = side * (12 + Math.random() * 4);
    const z = -7 + i * 1.9 + Math.random();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 2.4, 7), trunkMat);
    trunk.position.set(x, 1.2, z); trunk.castShadow = true;
    env.add(trunk);
    for (let j = 0; j < 3; j++) {
      const crown = new THREE.Mesh(blobGeo, j ? hedgeMatFar : hedgeMatMid);
      const s = 1.25 - j * 0.28;
      crown.scale.set(s, s * 0.85, s);
      crown.position.set(x + (Math.random() - 0.5) * 0.7, 2.9 + j * 0.75, z + (Math.random() - 0.5) * 0.7);
      crown.castShadow = true;
      env.add(crown);
    }
  }
  // fireflies
  const ffGeo = new THREE.BufferGeometry();
  const ffPos = [];
  for (let i = 0; i < 130; i++) {
    ffPos.push((Math.random() - 0.5) * 24, 0.4 + Math.random() * 2.6, (Math.random() - 0.5) * 17);
  }
  ffGeo.setAttribute('position', new THREE.Float32BufferAttribute(ffPos, 3));
  const fireflies = new THREE.Points(ffGeo, new THREE.PointsMaterial({
    map: glowTex, color: 0xffe9a3, size: 0.34, transparent: true,
    opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }));
  fireflies.name = 'fireflies';
  env.add(fireflies);
}

// ---------------- board ----------------
const CELL = 1.18;
let level = null;
let state = null;
let board = null;
let lampViews = [];
let mothViews = [];
let flowerViews = [];
let batView = null;
let patrolMat = null;
let breezeViews = [];
let selectedLamp = 0;
let screen = 'menu';
let animating = false;
let menuAmbient = true;

function cellPos(lv, x, y) {
  return new THREE.Vector3((x - (lv.w - 1) / 2) * CELL, 0, (y - (lv.h - 1) / 2) * CELL);
}

const hedgeMat = new THREE.MeshStandardMaterial({ map: leafTex, color: 0xb9d2c2, roughness: 0.95 });
const hedgeTopMat = new THREE.MeshStandardMaterial({ map: leafTex, color: 0xd2e4d6, roughness: 0.95 });
const ironMat = new THREE.MeshStandardMaterial({ color: 0x2c3049, roughness: 0.45, metalness: 0.7 });
const brassMat = new THREE.MeshStandardMaterial({ color: 0xc9973f, roughness: 0.35, metalness: 0.8 });

function buildLamp(lampDef) {
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.075, 1.55, 8), ironMat);
  post.position.y = 0.78; post.castShadow = true;
  g.add(post);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.028, 6, 14), brassMat);
  collar.rotation.x = Math.PI / 2; collar.position.y = 1.28;
  g.add(collar);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.22, 0.16, 10), ironMat);
  base.position.y = 0.08; base.castShadow = true;
  g.add(base);
  // lantern cage: cap, finial, corner ribs, glass globe
  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.3, 6), ironMat);
  cap.position.y = 2.02; cap.castShadow = true;
  g.add(cap);
  const finial = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), brassMat);
  finial.position.y = 2.24;
  g.add(finial);
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.52, 5), ironMat);
    rib.position.set(Math.cos(a) * 0.24, 1.72, Math.sin(a) * 0.24);
    g.add(rib);
  }
  const tray = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.2, 0.07, 6), ironMat);
  tray.position.y = 1.45;
  g.add(tray);
  const globeMat = new THREE.MeshStandardMaterial({
    color: 0x8a93b8, emissive: 0xffb85c, emissiveIntensity: 0.04, roughness: 0.3 });
  const globe = new THREE.Mesh(new THREE.SphereGeometry(0.21, 18, 14), globeMat);
  globe.position.y = 1.72;
  g.add(globe);
  const light = new THREE.PointLight(0xffbe6e, 0, 9, 1.6);
  light.position.y = 1.78;
  g.add(light);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, transparent: true, opacity: 0, depthWrite: false,
    blending: THREE.AdditiveBlending }));
  glow.scale.set(2.6, 2.6, 1); glow.position.y = 1.72;
  g.add(glow);
  // number medallion so keys 1-4 read in the world
  // warm pool of lamplight on the flags when lit
  const pool = new THREE.Mesh(new THREE.CircleGeometry(1.05, 28),
    new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffbe6e,
      transparent: true, opacity: 0, depthWrite: false,
      blending: THREE.AdditiveBlending }));
  pool.rotation.x = -Math.PI / 2; pool.position.y = 0.09;
  g.add(pool);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 6, 24),
    new THREE.MeshStandardMaterial({ color: 0xc9d4ea, roughness: 0.4, metalness: 0.5,
      emissive: 0x39406e, emissiveIntensity: 0.4 }));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.05;
  g.add(ring);
  // Expanding silver ring on toggle: the flare's anticipation beat,
  // readable across the whole garden in under a second.
  const pulse = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.028, 6, 36),
    new THREE.MeshBasicMaterial({ color: 0xffd68c, transparent: true, opacity: 0,
      depthWrite: false }));
  pulse.rotation.x = Math.PI / 2; pulse.position.y = 0.07;
  g.add(pulse);
  g.userData = { lampId: lampDef.id };
  return { group: g, globe, globeMat, light, glow, pool, ring, pulse,
    flare: 0, litVisual: 0, pop: 0 };
}

function buildFlower(flowerDef) {
  const g = new THREE.Group();
  const hex = COLOURS[flowerDef.colour].hex;
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x3d6b52, roughness: 0.9 });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.85, 7), stemMat);
  stem.position.y = 0.42; stem.castShadow = true;
  g.add(stem);
  for (let i = 0; i < 3; i++) {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.24, 8, 6), stemMat);
    leaf.scale.set(1.4, 0.22, 0.6);
    const a = i / 3 * Math.PI * 2 + 0.5;
    leaf.position.set(Math.cos(a) * 0.24, 0.16 + i * 0.13, Math.sin(a) * 0.24);
    leaf.rotation.y = -a; leaf.rotation.z = 0.35;
    g.add(leaf);
  }
  const head = new THREE.Group();
  head.position.y = 0.92;
  const petalMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xf6efdc).lerp(new THREE.Color(hex), 0.42),
    emissive: new THREE.Color(hex), emissiveIntensity: 0.42,
    roughness: 0.55, side: THREE.DoubleSide });
  const petals = [];
  for (let i = 0; i < 6; i++) {
    const pivot = new THREE.Group();
    pivot.rotation.y = i / 6 * Math.PI * 2;
    const petal = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), petalMat);
    petal.scale.set(1.55, 0.14, 0.52);
    petal.position.x = 0.38;
    petal.castShadow = true;
    pivot.add(petal);
    head.add(pivot);
    petals.push(pivot);
  }
  const centreMat = new THREE.MeshStandardMaterial({
    color: hex, emissive: new THREE.Color(hex), emissiveIntensity: 0.55, roughness: 0.4 });
  // open trumpet throat in the flower's own colour
  const throat = new THREE.Mesh(
    new THREE.CylinderGeometry(0.3, 0.09, 0.34, 14, 1, true), centreMat);
  throat.position.y = 0.08;
  head.add(throat);
  const centre = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), centreMat);
  centre.scale.y = 0.6; centre.position.y = 0.1;
  head.add(centre);
  // amber stamens dusted with pollen
  const stamenMat = new THREE.MeshStandardMaterial({
    color: 0xffd68c, emissive: 0xe8a94e, emissiveIntensity: 0.9, roughness: 0.5 });
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), stamenMat);
    tip.position.set(Math.cos(a) * 0.15, 0.3, Math.sin(a) * 0.15);
    head.add(tip);
  }
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: new THREE.Color(hex), transparent: true, opacity: 0.32,
    depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.scale.set(1.7, 1.7, 1);
  head.add(glow);
  g.add(head);
  // colour ring on the soil so the match reads from any angle
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.06, 6, 28),
    new THREE.MeshStandardMaterial({ color: hex, emissive: new THREE.Color(hex),
      emissiveIntensity: 0.65, roughness: 0.5 }));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.05;
  g.add(ring);
  // Bloom-burst ring, fired when its moth settles (or shies).
  const pulse = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.035, 6, 36),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(hex), transparent: true,
      opacity: 0, depthWrite: false }));
  pulse.rotation.x = Math.PI / 2; pulse.position.y = 0.08;
  g.add(pulse);
  return { group: g, head, petals, centreMat, glow, pulse,
    bloom: 0.25, bloomTarget: 0.25, burstPulse: 0, shy: 0 };
}

function buildMoth(mothDef) {
  const g = new THREE.Group();
  const hex = COLOURS[mothDef.colour].hex;
  const bodyMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xe8ddc4).lerp(new THREE.Color(hex), 0.5),
    roughness: 0.85,
    emissive: new THREE.Color(hex), emissiveIntensity: 0.12 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 12), bodyMat);
  body.scale.set(0.82, 0.78, 1.75);
  body.castShadow = true;
  g.add(body);
  const headM = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), bodyMat);
  headM.position.set(0, 0.05, -0.3);
  g.add(headM);
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x181c38, roughness: 0.25 });
  [-1, 1].forEach((s) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), eyeMat);
    eye.position.set(s * 0.075, 0.1, -0.4);
    g.add(eye);
    // feathery antenna: curved stem + barbs
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(s * 0.05, 0.16, -0.38),
      new THREE.Vector3(s * 0.2, 0.42, -0.52),
      new THREE.Vector3(s * 0.34, 0.4, -0.34));
    const ant = new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.014, 5),
      new THREE.MeshStandardMaterial({ color: hex, roughness: 0.7 }));
    g.add(ant);
  });
  const wingMat = new THREE.MeshStandardMaterial({
    map: wingTexture(hex), transparent: true, alphaTest: 0.08,
    side: THREE.DoubleSide, roughness: 0.7,
    emissive: 0xffffff, emissiveMap: wingTexture(hex), emissiveIntensity: 0.18 });
  const wings = [];
  [-1, 1].forEach((s) => {
    const pivot = new THREE.Group();
    pivot.position.set(s * 0.07, 0.1, -0.05);
    const wing = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.86), wingMat);
    wing.rotation.x = -Math.PI / 2;
    wing.position.x = s * 0.42;
    if (s < 0) wing.scale.x = -1;
    wing.castShadow = true;
    pivot.add(wing);
    g.add(pivot);
    wings.push({ pivot, side: s });
  });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.04, 6, 24),
    new THREE.MeshStandardMaterial({ color: hex, emissive: new THREE.Color(hex),
      emissiveIntensity: 0.65, roughness: 0.5 }));
  ring.rotation.x = Math.PI / 2;
  // Not added to g: the ground ring must stay flat under the moth
  // while the body banks/pitches. buildBoard parents it to the board.
  return { group: g, wings, ring, flapPhase: Math.random() * 6, pos: new THREE.Vector3(),
    anim: null, delivered: false, land: 0, yaw: 0, bank: 0, trailAt: 0 };
}

// Moths sharing a cell fan out around it instead of merging into
// one sprite that hides the flower beneath. Delivered moths sit
// centred on their bloom. Purely visual; the sim never sees it.
function cellOffsets(moths) {
  const byCell = new Map();
  moths.forEach((m, i) => {
    if (m.delivered) return;
    const k = m.x + ',' + m.y;
    if (!byCell.has(k)) byCell.set(k, []);
    byCell.get(k).push(i);
  });
  const offsets = moths.map(() => ({ x: 0, z: 0, y: 0 }));
  for (const idxs of byCell.values()) {
    if (idxs.length < 2) continue;
    idxs.forEach((idx, j) => {
      const a = (j / idxs.length) * Math.PI * 2 + 0.6;
      offsets[idx] = { x: Math.cos(a) * 0.4, z: Math.sin(a) * 0.4, y: j * 0.17 };
    });
  }
  return offsets;
}

// The bat: a plum-dark roosting shape with scalloped wings, tall
// ears and amber eyes — nothing like a moth at a glance. It hovers
// over the cell it will occupy on the NEXT Flutter, so its patrol
// is state the player can plan around, never a surprise.
function buildBat() {
  const g = new THREE.Group();
  const furMat = new THREE.MeshStandardMaterial({
    color: 0x4d4172, roughness: 0.9,
    emissive: 0x332a58, emissiveIntensity: 0.55 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.21, 14, 12), furMat);
  body.scale.set(0.9, 1.05, 1.15);
  body.castShadow = true;
  g.add(body);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0x6b5b96, roughness: 0.95 }));
  belly.scale.set(0.85, 1, 0.7);
  belly.position.set(0, -0.05, -0.1);
  g.add(belly);
  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0xffc46e, emissive: 0xffa63e, emissiveIntensity: 1.6, roughness: 0.3 });
  const eyes = [];
  [-1, 1].forEach((side) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), eyeMat);
    eye.position.set(side * 0.085, 0.1, -0.19);
    g.add(eye);
    eyes.push(eye);
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.3, 7), furMat);
    ear.position.set(side * 0.13, 0.34, 0.02);
    ear.rotation.z = side * -0.28;
    ear.castShadow = true;
    g.add(ear);
    const earIn = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.18, 7),
      new THREE.MeshStandardMaterial({ color: 0xb79ce0, roughness: 0.8 }));
    earIn.position.set(side * 0.125, 0.33, -0.03);
    earIn.rotation.z = side * -0.28;
    g.add(earIn);
  });
  // scalloped membrane wings, authored outline
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, 0);
  wingShape.quadraticCurveTo(0.42, 0.3, 0.78, 0.24);
  wingShape.quadraticCurveTo(0.62, 0.02, 0.66, -0.16);
  wingShape.quadraticCurveTo(0.46, -0.02, 0.4, -0.24);
  wingShape.quadraticCurveTo(0.24, -0.06, 0.12, -0.22);
  wingShape.quadraticCurveTo(0.04, -0.1, 0, 0);
  const wingGeo = new THREE.ShapeGeometry(wingShape);
  const wingMat = new THREE.MeshStandardMaterial({
    color: 0x4a3d73, roughness: 0.85, side: THREE.DoubleSide,
    emissive: 0x241c44, emissiveIntensity: 0.4 });
  const wings = [];
  [-1, 1].forEach((side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.14, 0.14, 0.02);
    const wing = new THREE.Mesh(wingGeo, wingMat);
    wing.rotation.x = -Math.PI / 2;
    wing.scale.x = side;
    wing.castShadow = true;
    pivot.add(wing);
    g.add(pivot);
    wings.push({ pivot, side });
  });
  // lilac patrol ring on the soil beneath it
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.045, 6, 28),
    new THREE.MeshStandardMaterial({ color: 0xb79ce0,
      emissive: 0x8a6fd0, emissiveIntensity: 0.8, roughness: 0.5 }));
  ring.rotation.x = Math.PI / 2;
  return { group: g, wings, eyes, eyeMat, ring,
    pos: new THREE.Vector3(), flapPhase: Math.random() * 6, swoop: 0 };
}

// A breeze row: an aqua ribbon laid across the marked row with
// chevrons drifting the way it blows. It brightens when the next
// Flutter is a named breeze turn, so timing reads in the world.
function buildBreezeRow(lv, row) {
  const g = new THREE.Group();
  const p = cellPos(lv, 0, row.y);
  const ribbon = new THREE.Mesh(
    new THREE.PlaneGeometry(lv.w * CELL, CELL * 0.92),
    new THREE.MeshBasicMaterial({ color: 0x7fd1c8, transparent: true,
      opacity: 0.16, depthWrite: false }));
  ribbon.rotation.x = -Math.PI / 2;
  ribbon.position.set(0, 0.085, p.z);
  g.add(ribbon);
  const chevMat = new THREE.MeshBasicMaterial({ color: 0xc4f2ea,
    transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
  const chevrons = [];
  // a flat double-chevron arrow laid on the flags, pointing downwind
  const arrow = new THREE.Shape();
  arrow.moveTo(-0.34, 0.3); arrow.lineTo(0.06, 0); arrow.lineTo(-0.34, -0.3);
  arrow.lineTo(-0.16, 0); arrow.closePath();
  const arrowGeo = new THREE.ShapeGeometry(arrow);
  for (let x = 0; x < lv.w; x++) {
    const cp = cellPos(lv, x, row.y);
    const chev = new THREE.Mesh(arrowGeo, chevMat);
    chev.rotation.x = -Math.PI / 2;
    chev.rotation.z = row.dx > 0 ? 0 : Math.PI;
    chev.position.set(cp.x, 0.13, cp.z);
    g.add(chev);
    chevrons.push(chev);
  }
  return { group: g, ribbon, chevrons, chevMat, row };
}

function buildBoard(lv) {
  if (board) {
    scene.remove(board);
    board.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material && o.material.map && o.material.map !== glowTex
        && o.material.map !== lawnTex && o.material.map !== stoneTex) o.material.map.dispose();
    });
  }
  board = new THREE.Group();
  scene.add(board);
  // stone-flag garden bed under the grid
  const bedW = lv.w * CELL + 0.9; const bedH = lv.h * CELL + 0.9;
  const bed = new THREE.Mesh(new THREE.BoxGeometry(bedW, 0.22, bedH),
    new THREE.MeshStandardMaterial({ color: 0x2c2a44, roughness: 1 }));
  bed.position.y = -0.11; bed.receiveShadow = true;
  board.add(bed);
  const trim = new THREE.Mesh(new THREE.BoxGeometry(bedW + 0.24, 0.1, bedH + 0.24), brassMat);
  trim.position.y = -0.2;
  board.add(trim);
  const tileGeo = new THREE.BoxGeometry(CELL * 0.94, 0.07, CELL * 0.94);
  const tileMats = [0xe8ecf6, 0xc9d4ea, 0xf0e9d6, 0xbccbe4]
    .map((c) => new THREE.MeshStandardMaterial({
      map: stoneTex, color: c, roughness: 0.82 }));
  for (let y = 0; y < lv.h; y++) {
    for (let x = 0; x < lv.w; x++) {
      const tile = new THREE.Mesh(tileGeo, tileMats[((x * 7 + y * 13) % 4 + 4) % 4]);
      const p = cellPos(lv, x, y);
      tile.position.set(p.x, 0.035, p.z);
      tile.receiveShadow = true;
      board.add(tile);
    }
  }
  // stone edging + brass corner finials frame the bed
  const edgeGeo = new THREE.BoxGeometry(0.34, 0.3, 0.34);
  const edgeMat = new THREE.MeshStandardMaterial({
    map: stoneTex, color: 0x9fb0d0, roughness: 0.9 });
  const edgeAt = (x, z) => {
    const stone = new THREE.Mesh(edgeGeo, edgeMat);
    stone.position.set(x, 0.02, z);
    stone.rotation.y = ((x * 13 + z * 7) % 1) * 0.5;
    stone.castShadow = true; stone.receiveShadow = true;
    board.add(stone);
  };
  for (let x = -bedW / 2 + 0.2; x <= bedW / 2 - 0.1; x += 0.42) {
    edgeAt(x, -bedH / 2 - 0.05); edgeAt(x, bedH / 2 + 0.05);
  }
  for (let z = -bedH / 2 + 0.45; z <= bedH / 2 - 0.35; z += 0.42) {
    edgeAt(-bedW / 2 - 0.05, z); edgeAt(bedW / 2 + 0.05, z);
  }
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.62, 8), ironMat);
    post.position.set(sx * (bedW / 2 + 0.05), 0.31, sz * (bedH / 2 + 0.05));
    post.castShadow = true;
    board.add(post);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), brassMat);
    ball.position.set(post.position.x, 0.72, post.position.z);
    board.add(ball);
  });
  // hedges: clipped silver-green topiary — leaf-textured block with
  // a three-lobed crown, varied deterministically per cell
  const hedgeGeo = new THREE.BoxGeometry(CELL * 0.92, 0.72, CELL * 0.92);
  const crownGeo = new THREE.SphereGeometry(CELL * 0.42, 12, 10);
  for (const [hx, hy] of lv.hedges) {
    const p = cellPos(lv, hx, hy);
    const vary = ((hx * 31 + hy * 17) % 10) / 10;
    const block = new THREE.Mesh(hedgeGeo, hedgeMat);
    block.position.set(p.x, 0.43, p.z);
    block.rotation.y = (vary - 0.5) * 0.08;
    block.castShadow = true; block.receiveShadow = true;
    board.add(block);
    [[0, 0.92, 0, 1.05], [-0.3, 0.8, 0.22, 0.72], [0.3, 0.82, -0.2, 0.78]]
      .forEach(([ox, oy, oz, sc], ci) => {
        const crown = new THREE.Mesh(crownGeo, ci ? hedgeMat : hedgeTopMat);
        crown.scale.set(sc, sc * 0.55, sc);
        crown.position.set(p.x + ox, oy + vary * 0.06, p.z + oz);
        crown.castShadow = true;
        board.add(crown);
      });
  }
  lampViews = lv.lamps.map((lampDef) => {
    const view = buildLamp(lampDef);
    const p = cellPos(lv, lampDef.x, lampDef.y);
    view.group.position.copy(p);
    board.add(view.group);
    return view;
  });
  flowerViews = lv.flowers.map((flowerDef) => {
    const view = buildFlower(flowerDef);
    const p = cellPos(lv, flowerDef.x, flowerDef.y);
    view.group.position.copy(p);
    board.add(view.group);
    return view;
  });
  const startOffsets = cellOffsets(lv.moths);
  mothViews = lv.moths.map((mothDef, i) => {
    const view = buildMoth(mothDef);
    const p = cellPos(lv, mothDef.x, mothDef.y);
    view.pos.set(p.x + startOffsets[i].x, 1.05 + startOffsets[i].y, p.z + startOffsets[i].z);
    view.group.position.copy(view.pos);
    board.add(view.group);
    view.ring.position.set(view.pos.x, 0.06, view.pos.z);
    board.add(view.ring);
    return view;
  });
  // Depth systems in the world: breeze ribbons, the bat and its
  // patrol dots (every cell it will visit, faint; the bat itself
  // sits on next turn's cell).
  breezeViews = (lv.systems && lv.systems.breeze ? lv.systems.breeze.rows : [])
    .map((row) => {
      const view = buildBreezeRow(lv, row);
      board.add(view.group);
      return view;
    });
  batView = null; patrolMat = null;
  if (lv.systems && lv.systems.bat) {
    const dotMat = new THREE.MeshBasicMaterial({ color: 0xd3bdf2,
      transparent: true, opacity: 0.85, depthWrite: false });
    patrolMat = dotMat;
    const seen = new Set();
    for (const [px, py] of lv.systems.bat.patrol) {
      const k = px + ',' + py;
      if (seen.has(k)) continue;
      seen.add(k);
      const dp = cellPos(lv, px, py);
      const ringMark = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.04, 6, 26), dotMat);
      ringMark.rotation.x = Math.PI / 2;
      ringMark.position.set(dp.x, 0.1, dp.z);
      board.add(ringMark);
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.1, 16), dotMat);
      dot.rotation.x = -Math.PI / 2;
      dot.position.set(dp.x, 0.1, dp.z);
      board.add(dot);
    }
    batView = buildBat();
    const start = batAt(lv, 1);
    const bp = cellPos(lv, start.x, start.y);
    batView.pos.set(bp.x, 1.5, bp.z);
    batView.group.position.copy(batView.pos);
    board.add(batView.group);
    batView.ring.position.set(bp.x, 0.07, bp.z);
    board.add(batView.ring);
  }
  frameCamera(lv);
}

let camIntroAt = 0;
function frameCamera(lv) {
  const aspect = innerWidth / innerHeight;
  const portrait = aspect < 0.75;
  camera.fov = portrait ? 66 : 42;
  camera.updateProjectionMatrix();
  // Per-garden framing: tall courts (6x9) get headroom for the HUD
  // strip and lamp bar; wide gardens shift right of the garden card
  // on desktop and centre up in portrait where the card docks low.
  const needW = (lv.w * CELL) / 2 + (portrait ? 0.35 : 1.9);
  const needH = (lv.h * CELL) / 2 + (lv.h >= 8 ? 2.1 : 1.55);
  const vFov = THREE.MathUtils.degToRad(camera.fov) / 2;
  const distW = needW / (Math.tan(vFov) * aspect);
  const distH = needH / Math.tan(vFov);
  const dist = Math.max(distW, distH) * 1.03 + 1.0;
  const shiftX = portrait ? 0 : -0.65;
  camera.userData.basePos = new THREE.Vector3(shiftX,
    dist * (portrait ? 0.95 : 0.82), dist * (portrait ? 0.64 : 0.78));
  camera.userData.lookAt = new THREE.Vector3(shiftX, 0.3, lv.h >= 8 ? -0.15 : -0.4);
  camera.position.copy(camera.userData.basePos);
  camera.lookAt(camera.userData.lookAt);
  camIntroAt = performance.now();
}

// ---------------- particles ----------------
const particlePool = [];
{
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(600 * 3), 3));
  const mat = new THREE.PointsMaterial({
    map: glowTex, size: 0.3, transparent: true, opacity: 0.95,
    depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true });
  geo.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(600 * 3), 3));
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);
  particlePool.points = points;
  particlePool.items = Array.from({ length: 600 }, () => ({
    life: 0, x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0, r: 1, g: 1, b: 1 }));
  particlePool.cursor = 0;
}
function burst(pos, hex, count = 34, speed = 1.6) {
  const col = new THREE.Color(hex);
  for (let i = 0; i < count; i++) {
    const p = particlePool.items[particlePool.cursor];
    particlePool.cursor = (particlePool.cursor + 1) % particlePool.items.length;
    const a = Math.random() * Math.PI * 2;
    const up = Math.random() * 0.9 + 0.35;
    p.life = 0.75 + Math.random() * 0.55;
    p.maxLife = p.life;
    p.x = pos.x; p.y = pos.y; p.z = pos.z;
    p.vx = Math.cos(a) * speed * (0.35 + Math.random() * 0.7);
    p.vz = Math.sin(a) * speed * (0.35 + Math.random() * 0.7);
    p.vy = up * speed;
    p.r = col.r; p.g = col.g; p.b = col.b;
  }
}
function updateParticles(dt) {
  const posAttr = particlePool.points.geometry.getAttribute('position');
  const colAttr = particlePool.points.geometry.getAttribute('color');
  particlePool.items.forEach((p, i) => {
    if (p.life > 0) {
      p.life -= dt;
      p.vy -= 2.4 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.y < 0.06) { p.y = 0.06; p.vy *= -0.35; }
    } else { p.y = -10; }
    posAttr.setXYZ(i, p.x, p.y, p.z);
    const fade = Math.max(0, p.life / (p.maxLife || 1));
    colAttr.setXYZ(i, p.r * fade, p.g * fade, p.b * fade);
  });
  posAttr.needsUpdate = true;
  colAttr.needsUpdate = true;
}

// ---------------- UI helpers ----------------
let toastTimer = null;
const toastQueue = [];
function showToast(msg, kind) {
  const el = $('toast');
  $('toast-text').textContent = msg;
  el.className = 'toast show' + (kind ? ' toast-' + kind : '');
  $('sr-status').textContent = msg;
  clearTimeout(toastTimer);
  // Reading time scales with length; a queued next line cuts in
  // sooner so a busy turn never leaves stale text on screen.
  const ms = toastQueue.length ? 1700
    : Math.min(5200, Math.max(2400, 1500 + msg.length * 30));
  toastTimer = setTimeout(() => {
    if (toastQueue.length) {
      const next = toastQueue.shift();
      showToast(next.msg, next.kind);
    } else {
      el.classList.remove('show');
    }
  }, ms);
}
function toast(msg, kind = null) {
  toastQueue.length = 0; // a direct toast pre-empts the queue
  showToast(msg, kind);
}
// A busy Flutter can name three events at once. Queue them one by
// one (deliveries first, caller sorts) instead of stacking every
// sentence into a single toast that fades before it can be read.
function toastEvents(lines) {
  if (!lines.length) return;
  const shown = lines.slice(0, 3);
  if (lines.length > 3) {
    shown.push({ msg: `…and ${lines.length - 3} more stirrings in the garden.`, kind: null });
  }
  toastQueue.length = 0;
  toastQueue.push(...shown.slice(1));
  showToast(shown[0].msg, shown[0].kind);
}
function introBanner(text) {
  $('intro-text').textContent = text;
  $('intro').classList.add('show');
  setTimeout(() => $('intro').classList.remove('show'), 1700);
}
function pop(text, worldPos, size = 21) {
  const v = worldPos.clone().project(camera);
  const el = document.createElement('div');
  el.className = 'pop';
  el.textContent = text;
  el.style.left = ((v.x * 0.5 + 0.5) * 100) + '%';
  el.style.top = ((-v.y * 0.5 + 0.5) * 100) + '%';
  el.style.fontSize = size + 'px';
  $('pops').appendChild(el);
  setTimeout(() => el.remove(), 1200);
}
function denialFeedback(msg) {
  toast(msg, 'denial');
  sfx.denial();
  const bar = $('lampbar');
  bar.classList.remove('shake');
  void bar.offsetWidth;
  bar.classList.add('shake');
  const flutterBtn = $('btn-flutter');
  flutterBtn.classList.remove('denied');
  void flutterBtn.offsetWidth;
  flutterBtn.classList.add('denied');
  document.body.classList.add('denial-flash');
  setTimeout(() => document.body.classList.remove('denial-flash'), 260);
  if (save.settings.shake) shakeTrauma = Math.min(1, shakeTrauma + 0.22);
}

// ---------------- screens ----------------
const SCREENS = ['menu', 'how', 'settings', 'pause', 'complete', 'gameover'];
function showScreen(name) {
  screen = name;
  SCREENS.forEach((s) => $('screen-' + s).classList.toggle('open', s === name));
  const inGame = name === 'play' || name === 'pause';
  $('hud').classList.toggle('hidden', !inGame);
  $('gardencard').classList.toggle('hidden', !inGame);
  $('lampbar').classList.toggle('hidden', !inGame);
  $('controls-line').classList.toggle('hidden', !inGame);
  menuAmbient = name === 'menu' || name === 'how' || name === 'settings';
  if (name === 'menu') refreshMenu();
}
function refreshMenu() {
  const settled = Object.keys(save.best).length;
  $('menu-progress').textContent = settled
    ? `Garden book — ${settled} of ${LEVELS.length} gardens settled under this moon.`
    : 'Garden book — no moths settled yet. The night is yours.';
  const total = Object.values(save.best).reduce((sum, b) => sum + b.score, 0);
  $('menu-stats').textContent = (total
    ? `Tonight's settling — ${total} pts gathered in the garden book.`
    : "Tonight's settling — the garden waits on your first bloom.")
    + (save.pollen ? ` Pollen purse — ${save.pollen} grains for nectar rescues.` : '');
  const cards = $('level-cards');
  cards.innerHTML = '';
  let lastAct = null;
  LEVELS.forEach((lv) => {
    if (lv.act !== lastAct) {
      lastAct = lv.act;
      const head = document.createElement('p');
      head.className = 'act-head';
      head.innerHTML = `<span aria-hidden="true">☾</span> ${lv.act} <span aria-hidden="true">☽</span>`;
      cards.appendChild(head);
    }
    const locked = !unlockAll && lv.id > save.unlocked;
    const best = save.best[lv.id];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'level-card';
    btn.disabled = locked;
    btn.innerHTML = `<span class="lc-name">Garden ${lv.id} — ${lv.name}</span>
      <span class="lc-meta">${lv.moths.length} moths · ${lv.lamps.length} lamps · par ${lv.par} · budget ${lv.budget}${best ? ` · best ${best.score} pts in ${best.turns}` : ''}</span>
      ${best ? `<span class="lc-rank">${best.rank}</span>` : locked ? '<span class="lc-lock">☾</span>' : ''}`;
    btn.addEventListener('click', () => { ensureAudio(); sfx.click(); startLevel(lv.id); });
    btn.addEventListener('mouseenter', () => sfx.hover());
    cards.appendChild(btn);
  });
  $('btn-mute').textContent = save.settings.muted ? 'Sound: off' : 'Sound: on';
}

// ---------------- game flow ----------------
// One buffered input while moths are mid-flight: a toggle or Flutter
// pressed during the 560ms arc fires the moment they land, instead
// of being swallowed. Latest press wins; restage clears it.
let pendingAction = null;
function startLevel(id) {
  level = levelById(id) || LEVELS[0];
  state = createState(level, { pollen: save.pollen });
  selectedLamp = 0;
  animating = false;
  pendingAction = null;
  toastQueue.length = 0;
  clearTimeout(toastTimer); // no stale toast from the last garden
  $('toast').classList.remove('show');
  buildBoard(level);
  buildLampButtons();
  buildCardRows();
  $('hint').textContent = level.hint;
  showScreen('play');
  syncHud();
  liftAmbience();
  introBanner(`Garden ${level.id} — ${level.name}`);
  // The hint lives on the garden card; only toast it where the card
  // hides it (portrait), so it never duplicates on desktop.
  if (innerWidth < 760) toast(level.hint);
}
function buildLampButtons() {
  const row = $('lamp-row');
  row.innerHTML = '';
  level.lamps.forEach((lamp, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'lamp-btn';
    btn.id = 'lamp-btn-' + lamp.id;
    btn.innerHTML = `<span class="lamp-key">Lamp ${i + 1} · key ${i + 1}</span>
      <span class="lamp-name">${lamp.name}</span>
      <span class="lamp-state">dark</span>`;
    btn.addEventListener('click', () => { ensureAudio(); selectedLamp = i; toggleLamp(lamp.id); });
    btn.addEventListener('mouseenter', () => sfx.hover());
    row.appendChild(btn);
  });
}
function buildCardRows() {
  const rows = $('card-rows');
  rows.innerHTML = '';
  level.moths.forEach((moth, i) => {
    const row = document.createElement('div');
    row.className = 'card-row';
    row.id = 'card-row-' + i;
    row.innerHTML = `<span class="swatch" style="background:${COLOURS[moth.colour].hex};color:${COLOURS[moth.colour].hex}"></span>
      <span>${moth.name}, the ${COLOURS[moth.colour].name} moth</span>
      <span class="card-state">seeking</span>`;
    rows.appendChild(row);
  });
}
function syncHud() {
  if (!level || !state) return;
  const budget = budgetOf(level, state);
  const left = Math.max(0, budget - state.turns);
  $('hud-level').textContent = `Garden ${level.id} — ${level.name}`;
  $('hud-turns-left').textContent = left;
  $('hud-turns').textContent = `Turn ${state.turns} / ${budget} · par ${level.par}`;
  const settled = state.moths.filter((m) => m.delivered).length;
  $('hud-settled').textContent = `Settled ${settled}/${state.moths.length}`;
  // Projected score (mirrors scoreFor) so the number moves with
  // every toggle and turn instead of sitting at 0 until the win.
  const projected = state.status === 'won' ? scoreFor(level, state)
    : state.status === 'lost' ? 0
      : Math.max(100, 1000 + (level.budget - state.turns) * 150 - state.toggles * 5);
  $('hud-score').textContent = (state.status === 'playing' ? '~' : '') + projected + ' pts';
  $('hud-score').title = state.status === 'playing'
    ? 'Projected score if every moth settled this turn' : 'Score';
  $('hud-bar').style.width = Math.min(100, state.turns / budget * 100) + '%';
  $('hud-par-marker').style.left = (level.par / budget * 100) + '%';
  // Moonset pressure: the HUD moon thins to a crescent as turns run
  // out, the count pulses inside three turns, and the whole garden
  // vignette deepens. State only — never a suggested move.
  const spent = budget ? state.turns / budget : 0;
  document.documentElement.style.setProperty('--moon-shadow', (spent * 16).toFixed(1) + 'px');
  $('hud-moon').classList.toggle('moon-near', left <= 3 && state.status === 'playing');
  $('hud-moon').classList.toggle('moon-last', left <= 1 && state.status === 'playing');
  document.body.classList.toggle('moonset-near', left <= 3 && state.status === 'playing');
  level.lamps.forEach((lamp, i) => {
    const btn = $('lamp-btn-' + lamp.id);
    if (!btn) return;
    btn.classList.toggle('lit', state.lamps[i]);
    btn.classList.toggle('selected', i === selectedLamp);
    btn.querySelector('.lamp-state').textContent = state.lamps[i] ? 'lit — moths seek it' : 'dark';
  });
  state.moths.forEach((moth, i) => {
    const row = $('card-row-' + i);
    if (!row) return;
    row.classList.toggle('settled', moth.delivered);
    row.querySelector('.card-state').textContent = moth.delivered ? 'settled ✦' : 'seeking';
  });
  syncSystemChips();
  const anyLit = state.lamps.some(Boolean);
  $('btn-flutter').classList.toggle('ready', anyLit && state.status === 'playing');
  $('btn-flutter').classList.toggle('dark', !anyLit);
}
// The glasshouse chips tell the truth per garden: sealed "?" in
// Gardens 1-6, live state from Garden 7 (which row blows on which
// turns, where the bat patrols, what the purse holds). State only —
// never a suggested move.
function syncSystemChips() {
  const sys = level.systems || {};
  const breezeChip = $('chip-breeze');
  const batChip = $('chip-bat');
  const pollenChip = $('chip-pollen');
  if (sys.breeze) {
    const row = sys.breeze.rows[0];
    const blowsNext = breezeOn(level, state.turns + 1).length > 0;
    breezeChip.textContent = `≋ Breeze ${row.dx > 0 ? '→' : '←'} ${row.turns.join('·')}`;
    breezeChip.className = 'chip live live-breeze' + (blowsNext ? ' blowing' : '');
    breezeChip.title = `Row ${row.y + 1} from the north blows ${row.dx > 0 ? 'east' : 'west'}`
      + ` on turns ${row.turns.join(', ')}${blowsNext ? ' — it blows on your next Flutter' : ''}`;
  } else {
    breezeChip.textContent = '? Breeze';
    breezeChip.className = 'chip';
    breezeChip.title = 'Sealed — a later garden stirs';
  }
  if (sys.bat) {
    const next = batAt(level, state.turns + 1);
    batChip.textContent = state.hushed ? 'Bat hushed' : `Bat · ${next.x + 1},${next.y + 1}`;
    batChip.className = 'chip live live-bat';
    batChip.title = state.hushed
      ? 'Nectar hushes the bat for your next Flutter'
      : 'The bat patrols the lilac dots; it sits where it will be on your next Flutter';
  } else {
    batChip.textContent = '? Bat';
    batChip.className = 'chip';
    batChip.title = 'Sealed — something roosts in the eaves';
  }
  if (sys.pollen) {
    pollenChip.textContent = `✦ Pollen ${state.pollen}`;
    pollenChip.className = 'chip live live-pollen';
    pollenChip.title = 'Spare turns bank pollen; hush the bat for 2, borrow a turn for 3';
  } else {
    pollenChip.textContent = '? Pollen';
    pollenChip.className = 'chip';
    pollenChip.title = 'Sealed — the pollen purse';
  }
  $('rescue-row').classList.toggle('hidden', !sys.pollen);
  const hushBtn = $('btn-hush');
  hushBtn.classList.toggle('cant-afford',
    !sys.bat || state.pollen < POLLEN_COSTS.hush);
  hushBtn.classList.toggle('armed', !!state.hushed);
  hushBtn.innerHTML = state.hushed
    ? 'Bat hushed ✦<span>for the next Flutter</span>'
    : `Hush the bat<span>${POLLEN_COSTS.hush} pollen · key H</span>`;
  $('btn-borrow').classList.toggle('cant-afford',
    state.pollen < POLLEN_COSTS.turn);
  $('controls-line').textContent = sys.pollen
    ? 'Tap a lamp or keys 1–4 · Space flutters · H hush bat · T borrow turn · R restage · P pause · M mute'
    : 'Tap a lamp or keys 1–4 · arrows choose · Enter toggles · Space flutters · R restage · P pause · M mute';
}

// Spend pollen on a nectar rescue. Denials name themselves and cost
// nothing, like every other refusal in the garden.
function spendRescue(kind) {
  if (screen !== 'play') return { ok: false };
  if (animating) { pendingAction = { type: 'spend', kind }; return { ok: false, buffered: true }; }
  const r = spendPollen(level, state, kind);
  if (!r.ok) { denialFeedback(r.message); return r; }
  if (kind === 'hush') {
    sfx.hush();
    if (batView) {
      pop('the bat hushes…', batView.pos.clone().setY(2.1), 17);
      burst(batView.pos.clone().setY(1.6), '#ffd68c', 16, 0.7);
    }
  } else {
    sfx.pollen();
    pop('+1 turn before moonset', new THREE.Vector3(0, 2.2, 0), 18);
  }
  toast(r.events[0].message, 'good');
  syncHud();
  return r;
}
function toggleLamp(lampId) {
  if (screen !== 'play') return { ok: false };
  if (animating) { pendingAction = { type: 'toggle', lampId }; return { ok: false, buffered: true }; }
  const r = applyToggle(level, state, lampId);
  if (!r.ok) { denialFeedback(r.message); return r; }
  const idx = level.lamps.findIndex((l) => l.id === lampId);
  selectedLamp = idx;
  const view = lampViews[idx];
  view.flare = 1;
  view.pop = 1; // anticipation overshoot, settles in the loop
  if (state.lamps[idx]) {
    sfx.toggleLit(idx);
    if (save.settings.flash) {
      burst(view.group.position.clone().setY(1.85), '#ffbe6e', 18, 1.15);
    }
  } else {
    sfx.toggleDark(idx);
    if (save.settings.flash) {
      burst(view.group.position.clone().setY(1.85), '#9aa5c8', 8, 0.55);
    }
  }
  const btn = $('lamp-btn-' + lampId);
  if (btn) {
    btn.classList.remove('btn-pop');
    void btn.offsetWidth;
    btn.classList.add('btn-pop');
  }
  syncHud();
  liftAmbience();
  return r;
}
function flutter() {
  if (screen !== 'play') return { ok: false };
  if (animating) { pendingAction = { type: 'flutter' }; return { ok: false, buffered: true }; }
  const r = applyFlutter(level, state);
  if (!r.ok) { denialFeedback(r.message); return r; }
  const moving = r.events.filter((e) => e.type === 'step' || e.type === 'delivered').length;
  sfx.flutter(Math.max(1, moving));
  animating = true;
  syncHud();
  liftAmbience();
  // Animate each moth along its event path, segment by segment:
  // Flutter step, then a breeze push, then a bat scare back — the
  // whole causal chain reads in the world, in order. Poses (shy
  // dart, bask hop, hedge-shadow sink, breeze press) are segments
  // too, so a moth that steps AND shies shows both beats.
  const offsets = cellOffsets(state.moths);
  const startedAt = performance.now();
  let maxDuration = 560;
  state.moths.forEach((moth, i) => {
    const view = mothViews[i];
    const cell = cellPos(level, moth.x, moth.y);
    const rest = new THREE.Vector3(cell.x + offsets[i].x,
      moth.delivered ? 1.12 : 1.05 + offsets[i].y, cell.z + offsets[i].z);
    const segments = [];
    let cursor = view.pos.clone();
    for (const ev of r.events) {
      if (ev.moth !== moth.name || !ev.from) continue;
      if (['step', 'delivered', 'breeze', 'bat-scare'].includes(ev.type) && ev.to) {
        const toCell = cellPos(level, ev.to.x, ev.to.y);
        const isFinal = ev.to.x === moth.x && ev.to.y === moth.y;
        const to = isFinal ? rest.clone()
          : new THREE.Vector3(toCell.x, 1.05, toCell.z);
        segments.push({ kind: ev.type, from: cursor.clone(), to });
        cursor = to.clone();
      } else if (ev.type === 'wrong-flower' && ev.at) {
        const at = cellPos(level, ev.at.x, ev.at.y);
        segments.push({ kind: 'shy', from: cursor.clone(), to: cursor.clone(),
          toward: new THREE.Vector3(at.x, 1.05, at.z) });
      } else if (['bask', 'shadow', 'breeze-blocked'].includes(ev.type)) {
        segments.push({ kind: ev.type, from: cursor.clone(), to: cursor.clone() });
      }
    }
    if (!segments.length) {
      segments.push({ kind: 'hop', from: view.pos.clone(), to: rest });
    } else if (cursor.distanceTo(rest) > 0.001) {
      segments.push({ kind: 'hop', from: cursor.clone(), to: rest });
    }
    const duration = Math.min(1180, 560 + (segments.length - 1) * 300);
    maxDuration = Math.max(maxDuration, duration);
    view.anim = { segments, start: startedAt + i * 70, duration };
  });
  const kindOf = { delivered: 'good', 'wrong-flower': 'denial',
    'bat-scare': 'denial', 'bat-hushed': 'good', bask: 'good',
    shadow: null, breeze: null, 'breeze-blocked': null };
  const priority = { delivered: 0, 'bat-scare': 1, 'wrong-flower': 2,
    breeze: 3, 'breeze-blocked': 4, 'bat-hushed': 5, bask: 6, shadow: 7 };
  const notable = r.events
    .filter((e) => e.type in kindOf)
    .sort((a, b) => priority[a.type] - priority[b.type]);
  setTimeout(() => {
    animating = false;
    let settledNow = state.moths.filter((m) => m.delivered).length;
    for (const ev of r.events) {
      const idx = state.moths.findIndex((m) => m.name === ev.moth);
      const view = idx >= 0 ? mothViews[idx] : null;
      if (ev.type === 'delivered' && view) {
        view.delivered = true;
        const flower = flowerViews[level.flowers.findIndex(
          (f) => f.colour === ev.colour)];
        if (flower) { flower.bloomTarget = 1.15; flower.burstPulse = 1; }
        burst(view.pos.clone().setY(1.25), COLOURS[ev.colour].hex, 46, 2.0);
        burst(view.pos.clone().setY(1.25), '#fff6dd', 20, 1.25);
        pop(`${ev.moth} settled ✦`, view.pos.clone().setY(1.75), 22);
        sfx.delivered(settledNow);
        if (save.settings.shake) shakeTrauma = Math.min(1, shakeTrauma + 0.18);
      }
      if (ev.type === 'wrong-flower' && view) {
        sfx.wrong();
        const flower = flowerViews[level.flowers.findIndex(
          (f) => f.colour === ev.flowerColour)];
        if (flower) { flower.shy = 1; flower.burstPulse = 0.7; }
        pop(`${ev.moth} shies away`, view.pos.clone().setY(1.7), 16);
        if (save.settings.flash) {
          burst(view.pos.clone().setY(1.15), COLOURS[ev.flowerColour].hex, 12, 0.8);
        }
      }
      if (ev.type === 'bask' && view) {
        sfx.bask();
        pop(`${ev.moth} basks`, view.pos.clone().setY(1.7), 15);
        burst(view.pos.clone().setY(1.5), '#ffbe6e', 14, 0.7);
      }
      if (ev.type === 'breeze' && view) {
        sfx.breeze();
        pop(`${ev.moth} rides the breeze`, view.pos.clone().setY(1.7), 15);
        burst(view.pos.clone().setY(1.1), '#7fd1c8', 14, 0.9);
      }
      if (ev.type === 'breeze-blocked' && view) {
        pop(`${ev.moth} pressed to the hedge`, view.pos.clone().setY(1.6), 14);
      }
      if (ev.type === 'bat-scare' && view) {
        sfx.batScare();
        if (batView) batView.swoop = 1;
        pop(`the bat startles ${ev.moth}!`, view.pos.clone().setY(1.85), 17);
        burst(view.pos.clone().setY(1.3), '#b79ce0', 18, 1.1);
        if (save.settings.shake) shakeTrauma = Math.min(1, shakeTrauma + 0.16);
      }
      if (ev.type === 'bat-hushed') {
        pop('the hushed bat only blinks', batView
          ? batView.pos.clone().setY(2.1) : new THREE.Vector3(0, 2.1, 0), 15);
      }
      if (ev.type === 'shadow' && view) {
        sfx.shadow();
        pop(`${ev.moth} in hedge shadow`, view.pos.clone().setY(1.55), 15);
      }
    }
    if (notable.length) {
      toastEvents(notable.map((e) => ({ msg: e.message, kind: kindOf[e.type] })));
    }
    syncHud();
    liftAmbience();
    const budget = budgetOf(level, state);
    const left = budget - state.turns;
    if (state.status === 'playing' && left <= 3 && left > 0) sfx.moonset(left);
    if (state.status === 'won') { pendingAction = null; finishWin(); }
    else if (state.status === 'lost') { pendingAction = null; finishLoss(); }
    else if (pendingAction) {
      const next = pendingAction;
      pendingAction = null;
      if (next.type === 'toggle') toggleLamp(next.lampId);
      else if (next.type === 'spend') spendRescue(next.kind);
      else flutter();
    }
  }, maxDuration + state.moths.length * 70 + 60);
  return r;
}
function finishWin() {
  const score = scoreFor(level, state);
  const rank = rankFor(level, state.turns);
  const prev = save.best[level.id];
  if (!prev || score > prev.score) {
    save.best[level.id] = { score, rank, turns: state.turns };
  }
  save.unlocked = Math.max(save.unlocked, Math.min(LEVELS.length, level.id + 1));
  // Commit the purse: what was spent stays spent, what banked is kept.
  save.pollen = state.pollen;
  persist();
  sfx.won();
  mothViews.forEach((view, i) => {
    burst(view.pos.clone().setY(1.4), COLOURS[state.moths[i].colour].hex, 30, 2.2);
  });
  $('complete-title').textContent = `${level.name} in bloom`;
  $('complete-rank').textContent = rank;
  const spare = level.budget - state.turns;
  $('complete-text').textContent =
    `Every moth settled in ${state.turns} turns (par ${level.par}, ${Math.max(0, spare)} to spare) — ${score} pts, rank ${rank}. `
    + (state.pollenBanked > 0
      ? `Spare turns bank ${state.pollenBanked} pollen — the purse holds ${state.pollen}. `
      : '')
    + (level.id < LEVELS.length ? 'The next garden waits beyond the hedge.' : 'The whole round is settled under this moon.');
  $('btn-next').textContent = level.id < LEVELS.length ? 'Next garden' : 'Back to the garden gate';
  // Let the bloom burst land before the panel arrives, so the
  // final garden is seen settled, not hidden behind the modal.
  setTimeout(() => { if (screen === 'play') showScreen('complete'); }, 1250);
}
function finishLoss() {
  sfx.lost();
  const settled = state.moths.filter((m) => m.delivered).length;
  $('gameover-text').textContent =
    `Moonset closed ${level.name} with ${settled} of ${state.moths.length} moths settled. `
    + 'Restage and rearrange the light — toggles are free, and the nearest lit lamp always wins each moth.';
  setTimeout(() => { if (screen === 'play') showScreen('gameover'); }, 1000);
}

// ---------------- input ----------------
let shakeTrauma = 0;
$('btn-flutter').addEventListener('click', () => { ensureAudio(); flutter(); });
$('btn-play').addEventListener('click', () => {
  ensureAudio(); sfx.click();
  const first = LEVELS.find((lv) => !save.best[lv.id] && (unlockAll || lv.id <= save.unlocked));
  startLevel(first ? first.id : 1);
});
$('btn-how').addEventListener('click', () => { ensureAudio(); sfx.click(); showScreen('how'); });
$('btn-how-back').addEventListener('click', () => { sfx.click(); showScreen('menu'); });
$('btn-settings').addEventListener('click', () => { ensureAudio(); sfx.click(); showScreen('settings'); });
$('btn-settings-back').addEventListener('click', () => { sfx.click(); showScreen('menu'); });
function toggleMute() {
  ensureAudio();
  save.settings.muted = !save.settings.muted;
  if (audio) audio.master.gain.value = save.settings.muted ? 0 : save.settings.volume / 100 * 0.9;
  persist(); refreshMenu();
  toast(save.settings.muted ? 'Sound off — the garden hushes.' : 'Sound on.');
}
$('btn-mute').addEventListener('click', toggleMute);
$('btn-mute-hud').addEventListener('click', toggleMute);
$('btn-pause').addEventListener('click', () => { if (screen === 'play') showScreen('pause'); });
$('btn-resume').addEventListener('click', () => showScreen('play'));
$('btn-restage-pause').addEventListener('click', () => startLevel(level.id));
$('btn-quit-pause').addEventListener('click', () => showScreen('menu'));
$('btn-next').addEventListener('click', () => {
  if (level.id < LEVELS.length) startLevel(level.id + 1); else showScreen('menu');
});
$('btn-replay').addEventListener('click', () => startLevel(level.id));
$('btn-menu-complete').addEventListener('click', () => showScreen('menu'));
$('btn-retry').addEventListener('click', () => startLevel(level.id));
$('btn-menu-gameover').addEventListener('click', () => showScreen('menu'));
['breeze', 'bat', 'pollen'].forEach((name) => {
  $('chip-' + name).addEventListener('click', () => {
    ensureAudio();
    const sys = (level && level.systems) || {};
    const sealed = {
      breeze: 'Sealed: from Garden 7, marked rows push moths sideways on named turns.',
      bat: 'Sealed: something roosts in the conservatory eaves. Garden 8 wakes it.',
      pollen: 'Sealed: from Garden 7, spare turns bank pollen for nectar rescues.',
    };
    if (!sys[name]) { denialFeedback(sealed[name]); return; }
    sfx.click();
    if (name === 'breeze') {
      const row = sys.breeze.rows[0];
      toast(`The aqua row (row ${row.y + 1} from the north) blows ${row.dx > 0 ? 'east' : 'west'}`
        + ` on turns ${row.turns.join(', ')} — after each moth's Flutter step.`);
    } else if (name === 'bat') {
      toast(state.hushed
        ? 'The bat is hushed for your next Flutter — nectar well spent.'
        : 'The bat patrols the lilac dots, one cell each turn. It sits where it will be on your next Flutter; land on it and you are startled back.');
    } else {
      toast(`The purse holds ${state.pollen} pollen. Hush the bat for ${POLLEN_COSTS.hush} (H),`
        + ` borrow a turn for ${POLLEN_COSTS.turn} (T). Spare turns on a win bank more.`);
    }
  });
});
$('btn-hush').addEventListener('click', () => { ensureAudio(); spendRescue('hush'); });
$('btn-borrow').addEventListener('click', () => { ensureAudio(); spendRescue('turn'); });
// settings wiring
$('set-volume').value = save.settings.volume;
$('set-shake').checked = save.settings.shake;
$('set-flash').checked = save.settings.flash;
$('set-music').checked = save.settings.music;
$('set-volume').addEventListener('input', (e) => {
  save.settings.volume = Number(e.target.value); persist();
  if (audio && !save.settings.muted) audio.master.gain.value = save.settings.volume / 100 * 0.9;
});
$('set-shake').addEventListener('change', (e) => { save.settings.shake = e.target.checked; persist(); });
$('set-flash').addEventListener('change', (e) => { save.settings.flash = e.target.checked; persist(); });
$('set-music').addEventListener('change', (e) => {
  save.settings.music = e.target.checked; persist();
  if (audio && audio.ambience) audio.ambience.gain.value = save.settings.music ? 0.035 : 0;
});
// raycast lamp clicks in the 3D garden
const raycaster = new THREE.Raycaster();
renderer.domElement.addEventListener('pointerdown', (e) => {
  ensureAudio();
  if (screen !== 'play' || animating) return;
  const ndc = new THREE.Vector2(
    (e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(lampViews.map((v) => v.group), true);
  if (hits.length) {
    let node = hits[0].object;
    while (node && !node.userData.lampId) node = node.parent;
    if (node) toggleLamp(node.userData.lampId);
  }
});
addEventListener('keydown', (e) => {
  if (e.repeat) return;
  const key = e.key.toLowerCase();
  if (key === 'm') { toggleMute(); return; }
  if (screen === 'play') {
    if (key >= '1' && key <= '4') {
      const idx = Number(key) - 1;
      ensureAudio();
      if (level.lamps[idx]) toggleLamp(level.lamps[idx].id);
      else denialFeedback(`There is no lamp ${key} in this garden — only ${level.lamps.length} stand here.`);
    } else if (key === ' ') {
      e.preventDefault(); ensureAudio(); flutter();
    } else if (key === 'arrowleft' || key === 'arrowright') {
      e.preventDefault();
      selectedLamp = (selectedLamp + (key === 'arrowright' ? 1 : -1)
        + level.lamps.length) % level.lamps.length;
      sfx.hover(); syncHud();
    } else if (key === 'enter') {
      e.preventDefault(); ensureAudio(); toggleLamp(level.lamps[selectedLamp].id);
    } else if (key === 'h') { ensureAudio(); spendRescue('hush'); }
    else if (key === 't') { ensureAudio(); spendRescue('turn'); }
    else if (key === 'r') startLevel(level.id);
    else if (key === 'p' || key === 'escape') showScreen('pause');
  } else if (screen === 'pause') {
    if (key === 'p' || key === 'escape') showScreen('play');
    else if (key === 'r') startLevel(level.id);
  } else if (screen === 'menu' && (key === ' ' || key === 'enter')) {
    $('btn-play').click();
  }
});
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  if (level) frameCamera(level);
});
document.addEventListener('webglcontextlost', (e) => { e.preventDefault(); });
document.addEventListener('webglcontextrestored', () => { if (level) buildBoard(level); });

// ---------------- main loop ----------------
const clock = new THREE.Clock();
let elapsed = 0;
function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  elapsed += dt;
  const now = performance.now();
  // fireflies drift
  const ff = env.getObjectByName('fireflies');
  if (ff) {
    ff.rotation.y = Math.sin(elapsed * 0.05) * 0.06;
    ff.position.y = Math.sin(elapsed * 0.7) * 0.16;
    ff.material.opacity = 0.65 + Math.sin(elapsed * 2.1) * 0.25;
  }
  // Moonlight thins as moonset approaches (play only).
  if (state && level && screen === 'play') {
    const spentFrac = state.turns / Math.max(1, budgetOf(level, state));
    moonLight.intensity += ((1.75 - spentFrac * 0.55) - moonLight.intensity) * Math.min(1, dt * 2);
  } else {
    moonLight.intensity += (1.75 - moonLight.intensity) * Math.min(1, dt * 2);
  }
  // lamps: lit visual eases toward sim state (or ambient in menu);
  // toggle pop overshoots then settles, pulse ring expands outward
  lampViews.forEach((view, i) => {
    const target = menuAmbient ? (i % 2 === 0 ? 1 : 0.25)
      : (state && state.lamps[i] ? 1 : 0);
    view.litVisual += (target - view.litVisual) * Math.min(1, dt * 7);
    view.flare = Math.max(0, view.flare - dt * 2.6);
    view.pop = Math.max(0, view.pop - dt * 2.4);
    const popScale = 1 + Math.sin(view.pop * Math.PI) * 0.09;
    view.globe.scale.setScalar(popScale);
    const pulseT = 1 - view.pop;
    view.pulse.scale.setScalar(1 + pulseT * 3.2);
    view.pulse.material.opacity = view.pop > 0 && save.settings.flash
      ? view.pop * 0.75 : 0;
    const flicker = 0.92 + Math.sin(elapsed * 11 + i * 2.4) * 0.05
      + Math.sin(elapsed * 23 + i) * 0.03;
    view.light.intensity = view.litVisual * 14 * flicker + view.flare * 10;
    view.globeMat.emissiveIntensity = 0.04 + view.litVisual * 2.4 * flicker + view.flare * 1.6;
    view.globeMat.color.setHex(view.litVisual > 0.5 ? 0xffe0ae : 0x8a93b8);
    view.glow.material.opacity = view.litVisual * 0.75 * flicker + view.flare * 0.3;
    view.pool.material.opacity = view.litVisual * 0.42 * flicker;
    const s = 2.4 + view.flare * 1.5;
    view.glow.scale.set(s, s, 1);
    view.ring.material.emissiveIntensity =
      (screen === 'play' && i === selectedLamp) ? 1.5 + Math.sin(elapsed * 5) * 0.6 : 0.4;
  });
  // flowers bloom toward their target; burst ring + shy recoil
  flowerViews.forEach((view, i) => {
    view.bloom += (view.bloomTarget - view.bloom) * Math.min(1, dt * 3.2);
    view.burstPulse = Math.max(0, view.burstPulse - dt * 1.8);
    view.shy = Math.max(0, view.shy - dt * 2.2);
    const shyDip = Math.sin(view.shy * Math.PI) * 0.45;
    view.petals.forEach((pivot) => {
      pivot.rotation.z = (0.58 - view.bloom * 0.58) - shyDip * 0.5;
    });
    view.head.rotation.z = Math.sin(elapsed * 0.9 + i * 1.7) * 0.045
      + Math.sin(elapsed * 26) * shyDip * 0.14;
    const headScale = 1 + Math.sin(view.burstPulse * Math.PI) * 0.22;
    view.head.scale.setScalar(headScale);
    view.head.position.y = 0.92 + Math.sin(elapsed * 1.3 + i) * 0.02;
    view.glow.material.opacity = 0.22 + view.bloom * 0.5;
    const pulseT = 1 - view.burstPulse;
    view.pulse.scale.setScalar(1 + pulseT * 2.6);
    view.pulse.material.opacity = view.burstPulse > 0 && save.settings.flash
      ? view.burstPulse * 0.8 : 0;
  });
  // moths: hover, wing flap, arc animation with banking + trails
  mothViews.forEach((view, i) => {
    let flapSpeed = view.delivered ? 3.2 : 9;
    let flapAmp = view.delivered ? 0.26 : 0.4;
    let targetBank = 0;
    let pitch = 0;
    if (view.anim) {
      const tAll = Math.min(1, Math.max(0, (now - view.anim.start) / view.anim.duration));
      const segs = view.anim.segments;
      const segFloat = Math.min(segs.length - 1e-6, tAll * segs.length);
      const seg = segs[Math.floor(segFloat)];
      const t = segFloat - Math.floor(segFloat);
      const kind = seg.kind;
      // Anticipation crouch in the first beat of the first segment.
      const crouch = (Math.floor(segFloat) === 0 && t < 0.16)
        ? Math.sin(t / 0.16 * Math.PI) * 0.09 : 0;
      if (kind === 'shy') {
        // Dart 40% toward the wrong flower, recoil home.
        const out = Math.sin(Math.min(1, t * 1.15) * Math.PI) * 0.42;
        view.pos.lerpVectors(seg.from, seg.toward, out);
        view.pos.y = seg.from.y + Math.sin(t * Math.PI) * 0.3 - crouch;
        const dir = seg.toward.clone().sub(seg.from);
        if (dir.lengthSq() > 0.001) view.yaw = Math.atan2(-dir.x, -dir.z) + Math.PI;
        flapSpeed = 34; flapAmp = 0.62;
        targetBank = Math.sin(t * Math.PI) * 0.5;
      } else if (kind === 'shadow' || kind === 'breeze-blocked') {
        // Sink into hedge shadow / press against the hedge, wings folding.
        view.pos.lerpVectors(seg.from, seg.to, t);
        view.pos.y = seg.from.y - Math.sin(t * Math.PI) * 0.34;
        flapSpeed = 4; flapAmp = 0.16;
        pitch = Math.sin(t * Math.PI) * 0.22;
      } else if (kind === 'bask') {
        view.pos.lerpVectors(seg.from, seg.to, t);
        view.pos.y = seg.from.y + Math.sin(t * Math.PI) * 0.34 - crouch;
        flapSpeed = 15; flapAmp = 0.6;
        pitch = -Math.sin(t * Math.PI) * 0.18;
      } else {
        const ease = 1 - Math.pow(1 - t, 3);
        view.pos.lerpVectors(seg.from, seg.to, ease);
        view.pos.y += Math.sin(t * Math.PI)
          * (kind === 'hop' ? 0.14 : kind === 'bat-scare' ? 0.62 : 0.44) - crouch;
        const dir = seg.to.clone().sub(seg.from);
        if (dir.lengthSq() > 0.001) {
          const wantYaw = Math.atan2(-dir.x, -dir.z) + Math.PI;
          let dy = wantYaw - view.yaw;
          while (dy > Math.PI) dy -= Math.PI * 2;
          while (dy < -Math.PI) dy += Math.PI * 2;
          view.yaw += dy * Math.min(1, dt * 10);
          targetBank = THREE.MathUtils.clamp(-dy * 0.55, -0.55, 0.55)
            * Math.sin(t * Math.PI);
        }
        pitch = -Math.sin(t * Math.PI) * 0.24;
        // Wing timing: fast launch, glide at the arc's crest,
        // flare again for the landing. A scare is all panic.
        const glide = Math.sin(t * Math.PI);
        flapSpeed = kind === 'bat-scare' ? 38 : 30 - glide * 15;
        flapAmp = kind === 'bat-scare' ? 0.66 : 0.58 - glide * 0.24;
        // Pollen-dust trail while genuinely travelling; aqua on a
        // breeze ride so the push reads as wind, not flight.
        if (kind !== 'hop' && t > 0.12 && t < 0.88 && now - view.trailAt > 55
          && save.settings.flash) {
          view.trailAt = now;
          burst(view.pos.clone().setY(view.pos.y - 0.08),
            kind === 'breeze' ? '#7fd1c8' : COLOURS[state.moths[i].colour].hex,
            2, 0.22);
        }
      }
      if (tAll >= 1) {
        view.pos.copy(segs[segs.length - 1].to);
        view.anim = null;
        view.land = 1; // landing settle squash
      }
    } else if (!view.delivered && state && level && screen === 'play') {
      // Idle moths face their nearest lit lamp — the seeking rule
      // made visible in the world. No lamp lit: slow wander.
      let best = null; let bestD = Infinity;
      level.lamps.forEach((lamp, li) => {
        if (!state.lamps[li]) return;
        const d = Math.abs(lamp.x - state.moths[i].x) + Math.abs(lamp.y - state.moths[i].y);
        if (d < bestD) { bestD = d; best = lamp; }
      });
      if (best) {
        const p = cellPos(level, best.x, best.y);
        const wantYaw = Math.atan2(-(p.x - view.pos.x), -(p.z - view.pos.z)) + Math.PI;
        let dy = wantYaw - view.yaw;
        while (dy > Math.PI) dy -= Math.PI * 2;
        while (dy < -Math.PI) dy += Math.PI * 2;
        view.yaw += dy * Math.min(1, dt * 3.2);
        targetBank = THREE.MathUtils.clamp(-dy * 0.3, -0.35, 0.35);
      } else {
        view.yaw += Math.sin(elapsed * 0.6 + view.flapPhase) * dt * 0.35;
      }
    }
    view.bank += (targetBank - view.bank) * Math.min(1, dt * 8);
    view.land = Math.max(0, view.land - dt * 3.4);
    const squash = 1 - Math.sin(view.land * Math.PI) * 0.14;
    view.group.scale.set(1 + (1 - squash) * 0.7, squash, 1);
    const hover = Math.sin(elapsed * 2.4 + view.flapPhase) * 0.055;
    view.group.position.set(view.pos.x, view.pos.y + hover, view.pos.z);
    view.group.rotation.set(pitch, view.yaw, view.bank);
    view.ring.position.set(view.pos.x, 0.06, view.pos.z);
    const flap = Math.sin(elapsed * flapSpeed + view.flapPhase) * flapAmp;
    view.wings.forEach(({ pivot, side }) => {
      pivot.rotation.z = side * (0.18 + flap);
    });
  });
  // the bat: hovers over next turn's patrol cell (this turn's while
  // moths are mid-flight), wings slow and heavy, eyes amber — or
  // closed and still when hushed.
  if (batView && level && state) {
    const cell = batAt(level, animating ? Math.max(1, state.turns) : state.turns + 1);
    if (cell) {
      const p = cellPos(level, cell.x, cell.y);
      const hushed = state.hushed && !animating;
      batView.swoop = Math.max(0, batView.swoop - dt * 1.6);
      const swoopDip = Math.sin(batView.swoop * Math.PI) * 0.55;
      const target = new THREE.Vector3(p.x,
        (hushed ? 1.28 : 1.5) - swoopDip, p.z);
      batView.pos.lerp(target, Math.min(1, dt * 3.4));
      const bob = Math.sin(elapsed * 2.1 + batView.flapPhase) * 0.07;
      batView.group.position.set(batView.pos.x, batView.pos.y + bob, batView.pos.z);
      batView.group.rotation.y = Math.PI + Math.sin(elapsed * 0.7 + batView.flapPhase) * 0.35;
      batView.group.rotation.x = swoopDip * 0.5;
      const flap = hushed
        ? 0.12 + Math.sin(elapsed * 1.4 + batView.flapPhase) * 0.05
        : Math.sin(elapsed * 7.5 + batView.flapPhase) * 0.5;
      batView.wings.forEach(({ pivot, side }) => {
        pivot.rotation.z = side * (hushed ? -0.55 : 0.22 + flap);
      });
      batView.eyes.forEach((eye) => eye.scale.set(1, hushed ? 0.18 : 1, 1));
      batView.eyeMat.emissiveIntensity = hushed ? 0.25 : 1.6;
      batView.ring.position.set(batView.pos.x, 0.07, batView.pos.z);
      batView.ring.material.emissiveIntensity = hushed
        ? 0.25 : 0.75 + Math.sin(elapsed * 4) * 0.3;
    }
  }
  if (patrolMat) patrolMat.opacity = 0.72 + Math.sin(elapsed * 4) * 0.2;
  // breeze ribbons: chevrons drift the way it blows; the row
  // brightens when the next Flutter is a named breeze turn.
  breezeViews.forEach((view) => {
    const blowsNext = level && state
      && breezeOn(level, state.turns + 1).includes(view.row);
    const targetOpacity = blowsNext ? 0.36 : 0.17;
    view.ribbon.material.opacity += (targetOpacity
      - view.ribbon.material.opacity) * Math.min(1, dt * 4);
    view.chevMat.opacity = blowsNext
      ? 0.95 + Math.sin(elapsed * 6) * 0.05 : 0.8;
    const span = level.w * CELL;
    view.chevrons.forEach((chev, ci) => {
      const base = cellPos(level, ci, view.row.y).x;
      const drift = ((elapsed * (blowsNext ? 1.5 : 0.55) + ci * 0.37) % 1) - 0.5;
      chev.position.x = base + drift * CELL * view.row.dx;
      if (chev.position.x > span / 2) chev.position.x -= span;
      if (chev.position.x < -span / 2) chev.position.x += span;
    });
  });
  updateParticles(dt);
  // camera: menu drift, play framing, shake trauma
  if (camera.userData.basePos) {
    const base = camera.userData.basePos;
    const drift = menuAmbient ? Math.sin(elapsed * 0.14) * 1.5 : 0;
    shakeTrauma = Math.max(0, shakeTrauma - dt * 2.2);
    const shake = save.settings.shake ? shakeTrauma * shakeTrauma * 0.32 : 0;
    // Garden-entry dolly: settle from a touch farther/higher into
    // the framed shot over ~1s (menu keeps its slow drift instead).
    const introT = menuAmbient ? 1
      : Math.min(1, (now - camIntroAt) / 1000);
    const introEase = 1 - Math.pow(1 - introT, 3);
    const pull = 1 + (1 - introEase) * 0.13;
    camera.position.set(
      base.x + drift + (Math.random() - 0.5) * shake,
      base.y * pull + (menuAmbient ? Math.sin(elapsed * 0.11) * 0.5 : 0)
        + (Math.random() - 0.5) * shake,
      base.z * pull);
    camera.lookAt(camera.userData.lookAt);
  }
  renderer.render(scene, camera);
}

// ---------------- boot ----------------
level = LEVELS[0];
state = createState(level);
buildBoard(level);
showScreen('menu');
const deepLevel = Number(params.get('level'));
if (deepLevel && levelById(deepLevel) && (unlockAll || deepLevel <= save.unlocked)) {
  startLevel(deepLevel);
}
animate();

// Public hooks for the headless harness / playtests: the same
// inputs a player has, nothing more (no oracle).
window.__moth = {
  version: VERSION,
  screen: () => screen,
  state: () => state && JSON.parse(JSON.stringify(state)),
  level: () => level && level.id,
  startLevel: (id) => startLevel(id),
  toggle: (lampId) => toggleLamp(lampId),
  flutter: () => flutter(),
  spend: (kind) => spendRescue(kind),
  animating: () => animating,
};
