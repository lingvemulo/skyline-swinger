// Realistic-ish mud, drawn in code (no image files): each puddle gets its own
// canvas with a ragged edge that fades into the grass, lumpy wet earth, shiny
// pools of muddy water, hoof prints (in the animal pens) or tractor ruts (by
// the farmyard gate), plus a bump map and a roughness map so the water pools
// catch the light. Also Carl's muddy footprints.

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
// smooth value noise on a wrapped grid (cheap, good enough for mud)
function makeNoise(rand, n = 64) {
  const g = new Float32Array(n * n);
  for (let i = 0; i < g.length; i++) g[i] = rand();
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    let fx = x - xi, fy = y - yi;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = (i, j) => g[((j % n + n) % n) * n + ((i % n + n) % n)];
    const top = a(xi, yi) + (a(xi + 1, yi) - a(xi, yi)) * fx;
    const bot = a(xi, yi + 1) + (a(xi + 1, yi + 1) - a(xi, yi + 1)) * fx;
    return top + (bot - top) * fy;
  };
}

// opts: { rx, rz (metres), seed, prints: 'hoof' | 'tyre' | null }
// returns { mesh, pools: [{ x, z, r }] (local to the puddle centre, world units) }
export function makeMudPuddle(THREE, { rx, rz, seed = 1, prints = 'hoof', envMap = null }) {
  const rand = rng(seed * 7919 + 13);
  const noise = makeNoise(rand);
  const S = 512;
  const W = rx * 2 * 1.25, D = rz * 2 * 1.25;   // a margin round the blob for the soft edge
  const col = document.createElement('canvas'); col.width = col.height = S;
  const rough = document.createElement('canvas'); rough.width = rough.height = S;
  const bump = document.createElement('canvas'); bump.width = bump.height = S;
  const ci = col.getContext('2d').createImageData(S, S);
  const ri = rough.getContext('2d').createImageData(S, S);
  const bi = bump.getContext('2d').createImageData(S, S);

  // standing-water pools inside the mud (in "unit blob" coordinates -1..1)
  const pools = [];
  const nPools = 2 + Math.floor(rand() * 3);
  for (let i = 0; i < nPools; i++) {
    const a = rand() * Math.PI * 2, d = rand() * 0.45;
    pools.push({ u: Math.cos(a) * d, v: Math.sin(a) * d, r: 0.16 + rand() * 0.2, s: rand() * 10 });
  }
  // prints: hoof pairs (cloven) scattered, or two tyre ruts
  const marks = [];
  if (prints === 'hoof') {
    for (let i = 0; i < 26; i++) {
      const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * 0.85;
      marks.push({ u: Math.cos(a) * d, v: Math.sin(a) * d, ang: rand() * Math.PI * 2 });
    }
  }
  const rutAng = rand() * Math.PI;

  // the ragged outline: radius wobbles with angle
  const edgeAt = (ang) => 0.78 + 0.16 * (noise(Math.cos(ang) * 3 + 20, Math.sin(ang) * 3 + 20) - 0.5) * 2
    + 0.06 * (noise(Math.cos(ang) * 9 + 40, Math.sin(ang) * 9 + 40) - 0.5) * 2;

  for (let py = 0; py < S; py++) {
    for (let px = 0; px < S; px++) {
      // u,v in -1.25..1.25 across the texture; 1 = the nominal puddle edge
      const u = (px / S * 2 - 1) * 1.25, v = (py / S * 2 - 1) * 1.25;
      const r = Math.hypot(u, v), ang = Math.atan2(v, u);
      const edge = edgeAt(ang);
      const k = r / edge;                          // <1 inside the mud
      const i4 = (py * S + px) * 4;
      if (k > 1.25) { ci.data[i4 + 3] = 0; ri.data[i4] = ri.data[i4 + 1] = ri.data[i4 + 2] = 255; ri.data[i4 + 3] = 255; bi.data[i4 + 3] = 255; continue; }
      const n1 = noise(u * 9 + 5, v * 9 + 5), n2 = noise(u * 27 + 9, v * 27 + 9), n3 = noise(u * 70, v * 70);
      const lumps = n1 * 0.55 + n2 * 0.3 + n3 * 0.15;          // 0..1
      // wetness: wetter towards the middle, patchy
      let wet = Math.min(1, Math.max(0, (1 - k) * 1.6 + (n1 - 0.5) * 0.8));
      // pools of muddy water
      let water = 0;
      for (const p of pools) {
        const pr = p.r * (0.85 + 0.3 * noise(u * 6 + p.s, v * 6 + p.s));
        const d = Math.hypot(u - p.u, v - p.v) / pr;
        water = Math.max(water, Math.min(1, Math.max(0, (1 - d) * 4)));
      }
      // prints pressed into the mud
      let dent = 0;
      for (const m of marks) {
        const du = u - m.u, dv = v - m.v;
        const cu = du * Math.cos(m.ang) + dv * Math.sin(m.ang), cv = -du * Math.sin(m.ang) + dv * Math.cos(m.ang);
        // two halves of a cloven hoof
        for (const side of [-1, 1]) {
          const e = Math.hypot((cu - side * 0.022) / 0.02, cv / 0.034);
          if (e < 1) dent = Math.max(dent, 1 - e * e);
        }
      }
      if (prints === 'tyre') {
        const cu = u * Math.cos(rutAng) + v * Math.sin(rutAng), cv = -u * Math.sin(rutAng) + v * Math.cos(rutAng);
        for (const off of [-0.32, 0.32]) {
          const d = Math.abs(cv - off) / 0.09;
          if (d < 1 && Math.abs(cu) < 1.1) {
            const tread = (Math.sin(cu * 120) > 0.2 ? 0.25 : 0);
            dent = Math.max(dent, (1 - d * d) * (0.8 + tread));
            wet = Math.max(wet, 0.8 * (1 - d));
          }
        }
      }
      wet = Math.min(1, wet + dent * 0.5);

      // colour: drier mud is lighter and greyer, wet mud dark and rich
      let R = 138 - 46 * wet + (lumps - 0.5) * 46;
      let G = 104 - 36 * wet + (lumps - 0.5) * 34;
      let B = 68 - 24 * wet + (lumps - 0.5) * 20;
      R -= dent * 26; G -= dent * 20; B -= dent * 13;
      // muddy water: smooth brown water with the pale sky reflected in it (brighter towards the far side)
      const sky = 0.35 + 0.25 * (1 - (v + 1.25) / 2.5);
      const wr = 70 + (170 - 70) * sky, wg = 58 + (182 - 58) * sky, wb = 42 + (196 - 42) * sky;
      R = R + (wr - R) * water; G = G + (wg - G) * water; B = B + (wb - B) * water;
      // soft, ragged edge into the grass: fade out + a few grass-coloured specks
      let alpha = 1;
      if (k > 0.92) alpha = Math.max(0, 1 - (k - 0.92) / 0.33) * (0.65 + 0.35 * n2);
      if (k > 0.85 && n3 > 0.72) alpha *= 0.4;
      ci.data[i4] = R; ci.data[i4 + 1] = G; ci.data[i4 + 2] = B; ci.data[i4 + 3] = alpha * 255;
      // roughness (green channel): water ~glassy, wet mud satin, dry mud matt
      const rgh = Math.max(0.04, 0.92 - wet * 0.5 - water * 0.85 + (n3 - 0.5) * 0.08);
      ri.data[i4] = ri.data[i4 + 1] = ri.data[i4 + 2] = rgh * 255; ri.data[i4 + 3] = 255;
      // bumps: lumps up, prints and pools down (pools flat)
      const h = water > 0.5 ? 0.25 : 0.5 + (lumps - 0.5) * 0.7 - dent * 0.45 - water * 0.25;
      bi.data[i4] = bi.data[i4 + 1] = bi.data[i4 + 2] = Math.max(0, Math.min(255, h * 255)); bi.data[i4 + 3] = 255;
    }
  }
  col.getContext('2d').putImageData(ci, 0, 0);
  rough.getContext('2d').putImageData(ri, 0, 0);
  bump.getContext('2d').putImageData(bi, 0, 0);

  const map = new THREE.CanvasTexture(col); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  const mat = new THREE.MeshStandardMaterial({
    map, transparent: true, depthWrite: false,
    roughnessMap: new THREE.CanvasTexture(rough), roughness: 1, metalness: 0,
    bumpMap: new THREE.CanvasTexture(bump), bumpScale: 0.06,
    polygonOffset: true, polygonOffsetFactor: -2,
  });
  if (envMap) { mat.envMap = envMap; mat.envMapIntensity = 0.6; }
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(W, D), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  return {
    mesh,
    pools: pools.map(p => ({ x: p.u * W / 2.5, z: p.v * D / 2.5, r: p.r * (W + D) / 5 })), // canvas top = world -z
  };
}

// a muddy boot print (sole + heel), drawn once and shared
let printTex = null;
export function footprintTexture(THREE) {
  if (printTex) return printTex;
  const c = document.createElement('canvas'); c.width = 64; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(52,34,18,1)';
  g.beginPath(); g.ellipse(32, 40, 20, 34, 0, 0, Math.PI * 2); g.fill();   // front of the foot
  g.beginPath(); g.ellipse(32, 100, 15, 20, 0, 0, Math.PI * 2); g.fill();  // heel
  // tread lines
  g.strokeStyle = 'rgba(30,18,8,1)'; g.lineWidth = 3;
  for (let y = 14; y < 70; y += 9) { g.beginPath(); g.moveTo(16, y); g.lineTo(48, y); g.stroke(); }
  for (let y = 88; y < 116; y += 8) { g.beginPath(); g.moveTo(20, y); g.lineTo(44, y); g.stroke(); }
  printTex = new THREE.CanvasTexture(c);
  printTex.colorSpace = THREE.SRGBColorSpace;
  return printTex;
}
