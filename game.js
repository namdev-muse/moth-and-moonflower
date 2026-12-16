// Moth & Moonflower v0.2.0 — Three.js view over the pure sim in
// physics.js. A moonlit conservatory garden: deep indigo night,
// silver-green hedges, cream moonflowers, amber lamps, patterned
// moths. Toggle lamps for free, Flutter to drift every moth one
// cell toward its nearest lit lamp, settle each on its own colour
// of moonflower before moonset. No oracle anywhere: the UI shows
// which lamps are lit and every colour — never which toggles to make.
import * as THREE from 'three';
import {
  VERSION, COLOURS, LEVELS, levelById, createState, applyToggle,
  applyFlutter, budgetOf, scoreFor, rankFor,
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
  master.connect(ctx.destination);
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
const sfx = {
  toggleLit() { tone(880, 0.22, { gain: 0.12 }); tone(1318, 0.3, { gain: 0.07, delay: 0.05 }); },
  toggleDark() { tone(660, 0.2, { gain: 0.09, slide: 440 }); },
  flutter() { noiseBurst(0.32, 0.14, 900); tone(523, 0.25, { gain: 0.05, slide: 784 }); },
  delivered() { [659, 880, 1175].forEach((f, i) => tone(f, 0.4, { gain: 0.11, delay: i * 0.09 })); },
  denial() { tone(196, 0.22, { type: 'triangle', gain: 0.13, slide: 147 }); },
  wrong() { tone(392, 0.18, { type: 'triangle', gain: 0.1, slide: 311 }); },
  won() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.55, { gain: 0.11, delay: i * 0.12 })); },
  lost() { [392, 330, 262].forEach((f, i) => tone(f, 0.5, { type: 'triangle', gain: 0.1, delay: i * 0.18 })); },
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
renderer.toneMappingExposure = 1.24;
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
  for (let i = 0; i < 5200; i++) { // grass speckle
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
lawnTex.repeat.set(5, 5);
const stoneTex = canvasTexture(256, 256, (g, w, h) => {
  g.fillStyle = '#5d6884'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = ['#6b7797', '#4e5975', '#7a86a5'][i % 3];
    g.fillRect(Math.random() * w, Math.random() * h, 2.5, 2.5);
  }
  g.strokeStyle = 'rgba(30,36,60,0.55)'; g.lineWidth = 5;
  g.strokeRect(3, 3, w - 6, h - 6);
});
function wingTexture(hex) {
  return canvasTexture(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const grad = g.createRadialGradient(30, 128, 10, 150, 128, 190);
    grad.addColorStop(0, '#f6efdc'); grad.addColorStop(0.55, hex); grad.addColorStop(1, hex);
    g.fillStyle = grad;
    g.beginPath(); // forewing
    g.moveTo(18, 128);
    g.bezierCurveTo(70, 18, 205, 8, 240, 74);
    g.bezierCurveTo(252, 128, 170, 150, 60, 146);
    g.closePath(); g.fill();
    g.beginPath(); // hindwing
    g.moveTo(24, 140);
    g.bezierCurveTo(90, 150, 190, 168, 196, 214);
    g.bezierCurveTo(150, 250, 50, 226, 24, 168);
    g.closePath(); g.fill();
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
  house.position.set(0, 0, -13.5);
  env.add(house);
  // layered hedge rows + trees ringing the garden
  const hedgeMatFar = new THREE.MeshStandardMaterial({ color: 0x2c4a3e, roughness: 1 });
  const hedgeMatMid = new THREE.MeshStandardMaterial({ color: 0x37594a, roughness: 1 });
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
let selectedLamp = 0;
let screen = 'menu';
let animating = false;
let menuAmbient = true;

function cellPos(lv, x, y) {
  return new THREE.Vector3((x - (lv.w - 1) / 2) * CELL, 0, (y - (lv.h - 1) / 2) * CELL);
}

const hedgeMat = new THREE.MeshStandardMaterial({ color: 0x41685a, roughness: 0.95 });
const hedgeTopMat = new THREE.MeshStandardMaterial({ color: 0x557f6b, roughness: 0.95 });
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
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 6, 24),
    new THREE.MeshStandardMaterial({ color: 0xc9d4ea, roughness: 0.4, metalness: 0.5,
      emissive: 0x39406e, emissiveIntensity: 0.4 }));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.05;
  g.add(ring);
  g.userData = { lampId: lampDef.id };
  return { group: g, globeMat, light, glow, ring, flare: 0, litVisual: 0 };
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
    color: 0xf6efdc, emissive: new THREE.Color(hex), emissiveIntensity: 0.34,
    roughness: 0.55, side: THREE.DoubleSide });
  const petals = [];
  for (let i = 0; i < 7; i++) {
    const pivot = new THREE.Group();
    pivot.rotation.y = i / 7 * Math.PI * 2;
    const petal = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), petalMat);
    petal.scale.set(1.25, 0.16, 0.55);
    petal.position.x = 0.34;
    petal.castShadow = true;
    pivot.add(petal);
    head.add(pivot);
    petals.push(pivot);
  }
  const centreMat = new THREE.MeshStandardMaterial({
    color: hex, emissive: new THREE.Color(hex), emissiveIntensity: 0.55, roughness: 0.4 });
  const centre = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), centreMat);
  centre.scale.y = 0.62;
  head.add(centre);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex, color: new THREE.Color(hex), transparent: true, opacity: 0.32,
    depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.scale.set(1.7, 1.7, 1);
  head.add(glow);
  g.add(head);
  // colour ring on the soil so the match reads from any angle
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.045, 6, 28),
    new THREE.MeshStandardMaterial({ color: hex, emissive: new THREE.Color(hex),
      emissiveIntensity: 0.5, roughness: 0.5 }));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.05;
  g.add(ring);
  return { group: g, head, petals, centreMat, glow, bloom: 0.25, bloomTarget: 0.25 };
}

function buildMoth(mothDef) {
  const g = new THREE.Group();
  const hex = COLOURS[mothDef.colour].hex;
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xe8ddc4, roughness: 0.85,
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
    const wing = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), wingMat);
    wing.rotation.x = -Math.PI / 2;
    wing.position.x = s * 0.46;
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
  g.add(ring);
  return { group: g, wings, ring, flapPhase: Math.random() * 6, pos: new THREE.Vector3(),
    anim: null, delivered: false };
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
    new THREE.MeshStandardMaterial({ color: 0x46537c, roughness: 0.9 }));
  bed.position.y = -0.11; bed.receiveShadow = true;
  board.add(bed);
  const trim = new THREE.Mesh(new THREE.BoxGeometry(bedW + 0.24, 0.1, bedH + 0.24), brassMat);
  trim.position.y = -0.2;
  board.add(trim);
  const tileGeo = new THREE.BoxGeometry(CELL * 0.94, 0.07, CELL * 0.94);
  const tileMats = [0x93a2c4, 0x7f8fb4].map((c) => new THREE.MeshStandardMaterial({
    map: stoneTex, color: c, roughness: 0.85 }));
  for (let y = 0; y < lv.h; y++) {
    for (let x = 0; x < lv.w; x++) {
      const tile = new THREE.Mesh(tileGeo, tileMats[(x + y) % 2]);
      const p = cellPos(lv, x, y);
      tile.position.set(p.x, 0.035, p.z);
      tile.receiveShadow = true;
      board.add(tile);
    }
  }
  // hedges: clipped silver-green blocks with rounded crowns
  const hedgeGeo = new THREE.BoxGeometry(CELL * 0.92, 0.78, CELL * 0.92);
  const crownGeo = new THREE.SphereGeometry(CELL * 0.5, 10, 8);
  for (const [hx, hy] of lv.hedges) {
    const p = cellPos(lv, hx, hy);
    const block = new THREE.Mesh(hedgeGeo, hedgeMat);
    block.position.set(p.x, 0.46, p.z);
    block.castShadow = true; block.receiveShadow = true;
    board.add(block);
    const crown = new THREE.Mesh(crownGeo, hedgeTopMat);
    crown.scale.set(0.95, 0.42, 0.95);
    crown.position.set(p.x, 0.88, p.z);
    crown.castShadow = true;
    board.add(crown);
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
  mothViews = lv.moths.map((mothDef) => {
    const view = buildMoth(mothDef);
    const p = cellPos(lv, mothDef.x, mothDef.y);
    view.pos.set(p.x, 1.05, p.z);
    view.group.position.copy(view.pos);
    board.add(view.group);
    return view;
  });
  frameCamera(lv);
}

function frameCamera(lv) {
  const aspect = innerWidth / innerHeight;
  camera.fov = aspect < 0.75 ? 56 : 42;
  camera.updateProjectionMatrix();
  const needW = (lv.w * CELL) / 2 + 1.6;
  const needH = (lv.h * CELL) / 2 + 1.4;
  const vFov = THREE.MathUtils.degToRad(camera.fov) / 2;
  const distW = needW / (Math.tan(vFov) * aspect);
  const distH = needH / Math.tan(vFov);
  const dist = Math.max(distW, distH) * 1.04 + 1.1;
  camera.userData.basePos = new THREE.Vector3(-0.65, dist * 0.82, dist * 0.78);
  camera.userData.lookAt = new THREE.Vector3(-0.65, 0.35, -0.4);
  camera.position.copy(camera.userData.basePos);
  camera.lookAt(camera.userData.lookAt);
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
function toast(msg, ms = 2600) {
  $('toast-text').textContent = msg;
  $('toast').classList.add('show');
  $('sr-status').textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), ms);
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
  toast(msg);
  sfx.denial();
  const bar = $('lampbar');
  bar.classList.remove('shake');
  void bar.offsetWidth;
  bar.classList.add('shake');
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
  $('menu-stats').textContent = total
    ? `Tonight's settling — ${total} pts gathered in the garden book.`
    : "Tonight's settling — the garden waits on your first bloom.";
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
function startLevel(id) {
  level = levelById(id) || LEVELS[0];
  state = createState(level, { pollen: save.pollen });
  selectedLamp = 0;
  animating = false;
  buildBoard(level);
  buildLampButtons();
  buildCardRows();
  $('hint').textContent = level.hint;
  showScreen('play');
  syncHud();
  introBanner(`Garden ${level.id} — ${level.name}`);
  toast(level.hint, 4200);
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
  $('hud-score').textContent = (state.status === 'won' ? scoreFor(level, state) : 0) + ' pts';
  $('hud-bar').style.width = Math.min(100, state.turns / budget * 100) + '%';
  $('hud-par-marker').style.left = (level.par / budget * 100) + '%';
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
  const anyLit = state.lamps.some(Boolean);
  $('btn-flutter').classList.toggle('ready', anyLit && state.status === 'playing');
  $('btn-flutter').classList.toggle('dark', !anyLit);
}
function toggleLamp(lampId) {
  if (screen !== 'play' || animating) return { ok: false };
  const r = applyToggle(level, state, lampId);
  if (!r.ok) { denialFeedback(r.message); return r; }
  const idx = level.lamps.findIndex((l) => l.id === lampId);
  selectedLamp = idx;
  lampViews[idx].flare = 1;
  if (state.lamps[idx]) {
    sfx.toggleLit();
    if (save.settings.flash) {
      burst(lampViews[idx].group.position.clone().setY(1.85), '#ffbe6e', 16, 1.1);
    }
  } else sfx.toggleDark();
  syncHud();
  return r;
}
function flutter() {
  if (screen !== 'play' || animating) return { ok: false };
  const r = applyFlutter(level, state);
  if (!r.ok) { denialFeedback(r.message); return r; }
  sfx.flutter();
  animating = true;
  syncHud();
  // Animate each moth along its event path (step / breeze / scare).
  const moves = new Map();
  for (const ev of r.events) {
    if ((ev.type === 'step' || ev.type === 'delivered' || ev.type === 'breeze'
      || ev.type === 'bat-scare') && ev.from && ev.to) {
      const idx = state.moths.findIndex((m) => m.name === ev.moth);
      if (idx >= 0) moves.set(idx, ev);
    }
  }
  const startedAt = performance.now();
  const DURATION = 560;
  state.moths.forEach((moth, i) => {
    const view = mothViews[i];
    const ev = moves.get(i);
    if (ev) {
      const from = cellPos(level, ev.from.x, ev.from.y);
      const to = cellPos(level, ev.to.x, ev.to.y);
      view.anim = {
        from: new THREE.Vector3(from.x, 1.05, from.z),
        to: new THREE.Vector3(to.x, moth.delivered ? 1.12 : 1.05, to.z),
        start: startedAt + i * 70, duration: DURATION, ev,
      };
    } else {
      view.anim = { from: view.pos.clone(), to: view.pos.clone(),
        start: startedAt + i * 70, duration: DURATION, ev: null, hop: true };
    }
  });
  const notable = r.events.filter((e) => ['delivered', 'wrong-flower', 'shadow',
    'bask', 'bat-scare', 'breeze'].includes(e.type));
  setTimeout(() => {
    animating = false;
    for (const ev of r.events) {
      if (ev.type === 'delivered') {
        const idx = state.moths.findIndex((m) => m.name === ev.moth);
        const view = mothViews[idx];
        view.delivered = true;
        const flower = flowerViews[level.flowers.findIndex(
          (f) => f.colour === ev.colour)];
        if (flower) flower.bloomTarget = 1;
        burst(view.pos.clone().setY(1.25), COLOURS[ev.colour].hex, 42, 1.9);
        burst(view.pos.clone().setY(1.25), '#fff6dd', 18, 1.2);
        pop(`${ev.moth} settled ✦`, view.pos.clone().setY(1.7), 22);
        sfx.delivered();
        if (save.settings.shake) shakeTrauma = Math.min(1, shakeTrauma + 0.18);
      }
      if (ev.type === 'wrong-flower') { sfx.wrong(); }
    }
    if (notable.length) toast(notable.map((e) => e.message).join(' '), 3400);
    syncHud();
    if (state.status === 'won') finishWin();
    else if (state.status === 'lost') finishLoss();
  }, DURATION + state.moths.length * 70 + 60);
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
  persist();
  sfx.won();
  mothViews.forEach((view, i) => {
    burst(view.pos.clone().setY(1.4), COLOURS[state.moths[i].colour].hex, 30, 2.2);
  });
  $('complete-title').textContent = `${level.name} in bloom`;
  $('complete-rank').textContent = rank;
  const spare = budgetOf(level, state) - state.turns;
  $('complete-text').textContent =
    `Every moth settled in ${state.turns} turns (par ${level.par}, ${spare} to spare) — ${score} pts, rank ${rank}. `
    + (level.id < LEVELS.length ? 'The next garden waits beyond the hedge.' : 'The whole round is settled under this moon.');
  $('btn-next').textContent = level.id < LEVELS.length ? 'Next garden' : 'Back to the garden gate';
  setTimeout(() => showScreen('complete'), 650);
}
function finishLoss() {
  sfx.lost();
  const settled = state.moths.filter((m) => m.delivered).length;
  $('gameover-text').textContent =
    `Moonset closed ${level.name} with ${settled} of ${state.moths.length} moths settled. `
    + 'Restage and rearrange the light — toggles are free, and the nearest lit lamp always wins each moth.';
  setTimeout(() => showScreen('gameover'), 650);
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
    const lines = {
      breeze: 'Sealed: in later gardens, marked rows will push moths sideways on named turns.',
      bat: 'Sealed: something roosts in the conservatory eaves. Later gardens will wake it.',
      pollen: 'Sealed: spare turns will bank pollen for nectar rescues in later gardens.',
    };
    denialFeedback(lines[name]);
  });
});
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
      if (level.lamps[idx]) { ensureAudio(); toggleLamp(level.lamps[idx].id); }
    } else if (key === ' ') {
      e.preventDefault(); ensureAudio(); flutter();
    } else if (key === 'arrowleft' || key === 'arrowright') {
      e.preventDefault();
      selectedLamp = (selectedLamp + (key === 'arrowright' ? 1 : -1)
        + level.lamps.length) % level.lamps.length;
      sfx.hover(); syncHud();
    } else if (key === 'enter') {
      e.preventDefault(); ensureAudio(); toggleLamp(level.lamps[selectedLamp].id);
    } else if (key === 'r') startLevel(level.id);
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
  // lamps: lit visual eases toward sim state (or ambient in menu)
  lampViews.forEach((view, i) => {
    const target = menuAmbient ? (i % 2 === 0 ? 1 : 0.25)
      : (state && state.lamps[i] ? 1 : 0);
    view.litVisual += (target - view.litVisual) * Math.min(1, dt * 7);
    view.flare = Math.max(0, view.flare - dt * 2.6);
    const flicker = 0.92 + Math.sin(elapsed * 11 + i * 2.4) * 0.05
      + Math.sin(elapsed * 23 + i) * 0.03;
    view.light.intensity = view.litVisual * 14 * flicker + view.flare * 10;
    view.globeMat.emissiveIntensity = 0.04 + view.litVisual * 2.4 * flicker + view.flare * 1.6;
    view.globeMat.color.setHex(view.litVisual > 0.5 ? 0xffe0ae : 0x8a93b8);
    view.glow.material.opacity = view.litVisual * 0.75 * flicker + view.flare * 0.3;
    const s = 2.4 + view.flare * 1.5;
    view.glow.scale.set(s, s, 1);
    view.ring.material.emissiveIntensity =
      (screen === 'play' && i === selectedLamp) ? 1.5 + Math.sin(elapsed * 5) * 0.6 : 0.4;
  });
  // flowers bloom toward their target; gentle sway
  flowerViews.forEach((view, i) => {
    view.bloom += (view.bloomTarget - view.bloom) * Math.min(1, dt * 3.2);
    view.petals.forEach((pivot) => {
      pivot.rotation.z = -(0.95 - view.bloom * 0.85);
    });
    view.head.rotation.z = Math.sin(elapsed * 0.9 + i * 1.7) * 0.045;
    view.head.position.y = 0.92 + Math.sin(elapsed * 1.3 + i) * 0.02;
    view.glow.material.opacity = 0.22 + view.bloom * 0.5;
  });
  // moths: hover, wing flap, arc animation
  mothViews.forEach((view, i) => {
    let flapSpeed = view.delivered ? 3.2 : 9;
    if (view.anim) {
      const t = Math.min(1, Math.max(0, (now - view.anim.start) / view.anim.duration));
      const ease = 1 - Math.pow(1 - t, 3);
      view.pos.lerpVectors(view.anim.from, view.anim.to, ease);
      view.pos.y += Math.sin(t * Math.PI) * (view.anim.hop ? 0.14 : 0.42);
      const dir = view.anim.to.clone().sub(view.anim.from);
      if (dir.lengthSq() > 0.001) {
        view.group.rotation.y = Math.atan2(-dir.x, -dir.z) + Math.PI;
      }
      flapSpeed = 26;
      if (t >= 1) { view.pos.copy(view.anim.to); view.anim = null; }
    }
    const hover = Math.sin(elapsed * 2.4 + view.flapPhase) * 0.055;
    view.group.position.set(view.pos.x, view.pos.y + hover, view.pos.z);
    view.ring.position.y = -view.pos.y - hover + 0.06;
    const flap = Math.sin(elapsed * flapSpeed + view.flapPhase) * (view.delivered ? 0.3 : 0.55);
    view.wings.forEach(({ pivot, side }) => {
      pivot.rotation.z = side * (0.18 + flap);
    });
    if (!view.anim && !view.delivered) {
      view.group.rotation.y += Math.sin(elapsed * 0.6 + view.flapPhase) * 0.0016;
    }
  });
  updateParticles(dt);
  // camera: menu drift, play framing, shake trauma
  if (camera.userData.basePos) {
    const base = camera.userData.basePos;
    const drift = menuAmbient ? Math.sin(elapsed * 0.14) * 1.5 : 0;
    shakeTrauma = Math.max(0, shakeTrauma - dt * 2.2);
    const shake = save.settings.shake ? shakeTrauma * shakeTrauma * 0.32 : 0;
    camera.position.set(
      base.x + drift + (Math.random() - 0.5) * shake,
      base.y + (menuAmbient ? Math.sin(elapsed * 0.11) * 0.5 : 0) + (Math.random() - 0.5) * shake,
      base.z);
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
  animating: () => animating,
};
