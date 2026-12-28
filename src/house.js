// Carl's beach mansion: a real house in the world (no loading, you just walk
// in). One floor with a bedroom, a suit room, a big living room + kitchen and a
// garage, plus a terrace with a raised pool. The upstairs block is only looks.
// Local coordinates: x to the east, z to the north (city side), sea at -z.
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

export const HOUSE = { x: 80, z: -291 };
// ground kept free of umbrellas etc.
export const onHousePlot = (x, z) => x > HOUSE.x - 18 && x < HOUSE.x + 27 && z > HOUSE.z - 26 && z < HOUSE.z + 22;

const H = 4.6, T = 0.3, DOOR_H = 3.4;

export function createHouse(THREE, scene, { addRoofBox, obstacles, mapShapes, buildHero, OUTFITS, envTex }) {
  const g = new THREE.Group();
  g.position.set(HOUSE.x, 0, HOUSE.z);
  scene.add(g);
  const inner = new THREE.Group(); // furniture: hidden when he's far away
  g.add(inner);
  const X = (x) => HOUSE.x + x, Z = (z) => HOUSE.z + z;
  const std = (color, roughness = 0.8, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
  const tex = (w, h, draw, rx, ry) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
    if (rx) t.repeat.set(rx, ry);
    return t;
  };
  const planks = (cols) => (c, w, h) => {
    for (let y = 0; y < 8; y++) for (let x = -1; x < 3; x++) {
      c.fillStyle = cols[Math.floor(Math.random() * cols.length)];
      c.fillRect(x * w / 2 + (y % 2) * w / 4, y * h / 8, w / 2 - 1.5, h / 8 - 1.5);
    }
  };
  const M = {
    wall: std(0xf4f1ea, 0.85), inside: std(0xe9e4da, 0.9), dark: std(0x2b2f36, 0.6), black: std(0x14161a, 0.35, { envMap: envTex, envMapIntensity: 0.5 }),
    wood: std(0xffffff, 0.55, { map: tex(256, 256, planks(['#a9764a', '#b48054', '#9c6b41', '#ab7b4f']), 1, 1) }),
    white: std(0xfafafa, 0.4), metal: std(0xc9ced4, 0.28, { metalness: 0.85, envMap: envTex }),
    glass: new THREE.MeshStandardMaterial({ color: 0xcfe9f5, roughness: 0.04, metalness: 0.3, transparent: true, opacity: 0.22, envMap: envTex, envMapIntensity: 1, side: THREE.DoubleSide, depthWrite: false }),
    glassUp: std(0x9dc3d8, 0.06, { metalness: 0.9, envMap: envTex }),
    sofa: std(0x3f6f8f, 0.95), cushion: std(0xf2a65a, 0.95), blanket: std(0x2f5d9b, 0.95), sheet: std(0xf7f7f5, 0.9), leaf: std(0x3f8f4a, 0.8), pot: std(0xd9d2c5, 0.8),
  };
  const camBlockers = [], solids = [];
  const box = (w, h, d, mat, x, y, z, parent = inner, round = 0) => {
    const m = new THREE.Mesh(round ? new RoundedBoxGeometry(w, h, d, 3, round) : new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.castShadow = parent === g; m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const solid = (x, z, hw, hd) => solids.push({ x: X(x), z: Z(z), hw, hd });

  // ---------- walls ----------
  // each wall runs along x or z; gaps are doorways [from, to]
  function wall(axis, at, from, to, { gaps = [], glass = [], mat = M.wall } = {}) {
    const cuts = [...gaps.map(q => [...q, 'gap']), ...glass.map(q => [...q, 'glass'])].sort((a, b) => a[0] - b[0]);
    const parts = []; let p = from;
    for (const [a, b, kind] of cuts) { if (a > p) parts.push([p, a, 'wall']); parts.push([a, b, kind]); p = b; }
    if (p < to) parts.push([p, to, 'wall']);
    for (const [a, b, kind] of parts) {
      const len = b - a, mid = (a + b) / 2, along = axis === 'x';
      const put = (h, y, m) => {
        const o = box(along ? len : T, h, along ? T : len, m, along ? mid : at, y, along ? at : mid, g);
        camBlockers.push(o);
        return o;
      };
      if (kind === 'gap') { put(H - DOOR_H, (H + DOOR_H) / 2, mat); continue; }
      if (kind === 'glass') {
        const o = put(H, H / 2, M.glass); o.castShadow = false; o.renderOrder = 3;
        for (let q = a; q <= b + 0.01; q += len / Math.max(1, Math.round(len / 2.4))) box(along ? 0.1 : T + 0.06, H, along ? T + 0.06 : 0.1, M.dark, along ? q : at, H / 2, along ? at : q, g);
        box(along ? len : T + 0.06, 0.12, along ? T + 0.06 : len, M.dark, along ? mid : at, 0.08, along ? at : mid, g);
      } else put(H, H / 2, mat);
      addRoofBox(X(along ? mid : at), 0, Z(along ? at : mid), along ? len : T, 4.9, along ? T : len);
      obstacles.push({ x: X(along ? mid : at), z: Z(along ? at : mid), hw: (along ? len : T) / 2, hd: (along ? T : len) / 2 });
    }
  }
  wall('x', 7.5, -13, 13, { gaps: [[0.5, 3.5]], glass: [[5, 11.5]] });
  wall('z', -13, -7.5, 7.5);
  wall('x', -7.5, -13, 13, { glass: [[-12.2, -4.6], [-3.4, 2.5], [6.5, 12.4]], gaps: [[2.5, 6.5]] });
  wall('z', 13, -7.5, 7.5, { gaps: [[2.8, 5.2]] });
  wall('z', -4, -7.35, 7.35, { gaps: [[-4.2, -1.8], [2.8, 5.2]], mat: M.inside });
  wall('x', 0.5, -12.85, -4.15, { mat: M.inside });
  wall('x', -1, 13.15, 22);
  wall('z', 22, -1, 7.5);
  wall('x', 7.5, 13.15, 22, { gaps: [[14.5, 20.5]] });

  // ---------- roof + upstairs ----------
  const slab = (w, d, x, z) => { camBlockers.push(box(w, 0.4, d, M.white, x, H + 0.2, z, g)); addRoofBox(X(x), H, Z(z), w, 0.4, d); };
  slab(27.6, 17, 0, -0.4); slab(9.6, 9.4, 18.2, 3.2);
  box(11.6, 3.4, 11.5, M.wall, -7, 6.7, -1.2, g); addRoofBox(X(-7), 5, Z(-1.2), 11.6, 3.4, 11.5);
  box(12.6, 0.35, 12.7, M.white, -7, 8.55, -1.4, g); addRoofBox(X(-7), 8.4, Z(-1.4), 12.6, 0.32, 12.7);
  box(9.8, 2.3, 0.1, M.glassUp, -7, 6.7, -6.98, g); box(6, 1.8, 0.1, M.glassUp, -7, 6.8, 4.58, g);
  box(0.1, 1.8, 7, M.glassUp, -1.18, 6.8, -1.2, g);
  // wood-clad strip by the front door + a glass rail round the roof terrace
  box(4.2, H, 0.08, M.wood, -2.1, H / 2, 7.69, g); box(1.2, H, 0.08, M.wood, 4.3, H / 2, 7.69, g);
  for (const [w, d, x, z] of [[14, 0.06, 6.4, -8.6], [14, 0.06, 6.4, 7.8], [0.06, 16.4, 13.4, -0.4]]) { const r = box(w, 1, d, M.glass, x, 5.5, z, g); r.castShadow = false; }

  // ---------- floors (thin, over the sand) ----------
  const flat = (w, d, mat, x, z, y = 0.02) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true;
    g.add(m);
    return m;
  };
  const floorTex = tex(256, 256, planks(['#c9a97c', '#d2b387', '#c0a072', '#cbab80']), 7, 4);
  const stone = tex(256, 256, (c, w, h) => {
    c.fillStyle = '#c9c5bc'; c.fillRect(0, 0, w, h);
    for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { const v = 222 + Math.random() * 14; c.fillStyle = `rgb(${v},${v - 4},${v - 12})`; c.fillRect(x * 128 + 2, y * 128 + 2, 124, 124); }
  }, 8, 4);
  flat(26, 15, std(0xffffff, 0.45, { map: floorTex, envMap: envTex, envMapIntensity: 0.25 }), 0, 0);
  flat(9, 8.5, std(0x9a9da1, 0.7), 17.5, 3.25);
  const terrace = std(0xffffff, 0.8, { map: stone });
  flat(26, 13, terrace, 0, -14); flat(4, 9, terrace, 2, 12); flat(6.4, 9, std(0xa7a49d, 0.9), 17.5, 12);

  // ---------- pool (raised, step over the edge to wade in) ----------
  const POOL = { x0: -8, x1: 8, z0: -18.5, z1: -11.5, rim: 0.8, water: 0.66 };
  const tiles = std(0xffffff, 0.4, { map: tex(128, 128, (c) => {
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { c.fillStyle = ['#4fb4d2', '#63c2dc', '#3fa6c6', '#74cfe4'][(x * 3 + y * 5) % 4]; c.fillRect(x * 32 + 1, y * 32 + 1, 30, 30); }
  }, 8, 4) });
  flat(16, 7, tiles, 0, -15, 0.03);
  const poolW = (POOL.x0 + POOL.x1) / 2, poolZ = (POOL.z0 + POOL.z1) / 2;
  for (const [w, d, x, z] of [[17, 0.5, poolW, POOL.z0 - 0.25], [17, 0.5, poolW, POOL.z1 + 0.25], [0.5, 7, POOL.x0 - 0.25, poolZ], [0.5, 7, POOL.x1 + 0.25, poolZ]]) {
    box(w, POOL.rim, d, M.white, x, POOL.rim / 2, z, g);
    addRoofBox(X(x), 0, Z(z), w, POOL.rim, d);
    obstacles.push({ x: X(x), z: Z(z), hw: w / 2, hd: d / 2 });
  }
  const ripTex = tex(256, 256, (c, w, h) => {
    c.fillStyle = '#58c4e0'; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(255,255,255,0.45)'; c.lineWidth = 2;
    for (let i = 0; i < 40; i++) { const x = Math.random() * w, y = Math.random() * h; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + 14, y - 9, x + 30, y); c.stroke(); }
  }, 4, 2);
  const water = flat(16, 7, std(0xffffff, 0.08, { map: ripTex, transparent: true, opacity: 0.62, envMap: envTex, envMapIntensity: 0.8 }), 0, -15, POOL.water);
  for (const x of [-11.2, 10.4]) { // sun loungers
    box(1.1, 0.25, 2.6, M.white, x, 0.4, -14, g, 0.08); box(1.1, 0.16, 1.2, M.cushion, x, 0.72, -12.7, g, 0.06).rotation.x = 0.6;
    solid(x, -14, 0.6, 1.4);
  }

  // ---------- furniture ----------
  const plant = (x, z) => {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.32, 0.7, 14), M.pot); p.position.set(x, 0.35, z); inner.add(p);
    for (let i = 0; i < 9; i++) {
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.5, 8, 6), M.leaf);
      l.scale.set(0.22, 1.5, 0.5); l.position.set(x + Math.cos(i * 2.4) * 0.28, 1.35 + (i % 3) * 0.2, z + Math.sin(i * 2.4) * 0.28);
      l.rotation.set(Math.sin(i * 2.4) * 0.5, -i * 2.4, -Math.cos(i * 2.4) * 0.5); inner.add(l);
    }
    solid(x, z, 0.45, 0.45);
  };
  plant(11.8, 6.4); plant(-2.9, -6.6); plant(-11.9, -6.4);
  const rug = (w, d, col, x, z) => { const m = flat(w, d, std(col, 1), x, z, 0.03); inner.attach(m); };
  // living room: sofa facing the TV on the east wall
  rug(6.5, 6, 0xe6dccb, 9, -2.6);
  box(1.7, 0.55, 4.6, M.sofa, 6.6, 0.45, -2.6, inner, 0.14); box(0.5, 1.35, 4.6, M.sofa, 5.95, 0.85, -2.6, inner, 0.16);
  for (const s of [-1, 1]) { box(1.7, 0.95, 0.45, M.sofa, 6.6, 0.6, -2.6 + s * 2.3, inner, 0.14); box(0.3, 0.7, 0.7, M.cushion, 6.4, 1.05, -2.6 + s * 1.6, inner, 0.12).rotation.z = 0.25; }
  solid(6.5, -2.6, 1.05, 2.6);
  box(1.3, 0.12, 2.4, M.wood, 9.2, 0.62, -2.6, inner, 0.04); for (const s of [-1, 1]) box(0.9, 0.55, 0.12, M.dark, 9.2, 0.3, -2.6 + s * 0.9);
  solid(9.2, -2.6, 0.65, 1.2);
  box(0.7, 0.7, 5, M.wood, 12.4, 0.4, -2.6, inner, 0.05); solid(12.4, -2.6, 0.35, 2.5);
  const tvC = document.createElement('canvas'); tvC.width = 384; tvC.height = 216;
  const tvX = tvC.getContext('2d'), tvTex = new THREE.CanvasTexture(tvC); tvTex.colorSpace = THREE.SRGBColorSpace;
  box(0.12, 2.35, 4.1, M.black, 12.76, 2.25, -2.6);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(3.9, 2.15), new THREE.MeshBasicMaterial({ map: tvTex, toneMapped: false }));
  screen.rotation.y = -Math.PI / 2; screen.position.set(12.69, 2.25, -2.6); inner.add(screen);
  // kitchen along the inner wall, with an island
  box(1.1, 1.25, 2.4, M.white, -3.25, 0.63, -0.4, inner, 0.03); box(1.2, 0.1, 2.5, M.black, -3.2, 1.3, -0.4);
  box(0.6, 1, 2.4, M.wood, -3.5, 3, -0.4, inner, 0.03);
  for (const [dx, dz] of [[-0.2, -0.3], [-0.2, 0.3], [0.25, -0.3], [0.25, 0.3]]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.02, 6, 20), M.metal); r.rotation.x = Math.PI / 2; r.position.set(-3.2 + dx, 1.36, -0.7 + dz); inner.add(r); }
  solid(-3.25, -0.4, 0.6, 1.25);
  const FR = { x: -3.2, z: 1.75 };
  box(1.2, 2.9, 1.5, M.metal, FR.x - 0.05, 1.45, FR.z, inner, 0.05);
  const fridgeIn = box(0.06, 2.6, 1.3, new THREE.MeshBasicMaterial({ color: 0xf4fbff }), FR.x + 0.54, 1.45, FR.z);
  const food = new THREE.Group(); inner.add(food);
  [[0xe84a3f, 0.7, -0.35], [0xffb52e, 0.7, 0.1], [0x5bb450, 1.45, -0.3], [0xf06fa8, 1.45, 0.25], [0x4aa3e0, 2.2, -0.1], [0xfff2b0, 2.2, 0.35]].forEach(([c, y, dz]) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), std(c, 0.5)); m.position.set(FR.x + 0.62, y, FR.z + dz); food.add(m); });
  const fridgeDoor = new THREE.Group(); fridgeDoor.position.set(FR.x + 0.58, 0, FR.z - 0.73); inner.add(fridgeDoor);
  box(0.12, 2.8, 1.46, M.metal, 0.03, 1.45, 0.73, fridgeDoor, 0.04); box(0.08, 0.9, 0.06, M.dark, 0.13, 1.6, 1.3, fridgeDoor);
  solid(FR.x, FR.z, 0.62, 0.78);
  box(1.5, 1.15, 3.2, M.wood, 0.6, 0.58, 0.4, inner, 0.03); box(1.7, 0.1, 3.4, M.white, 0.6, 1.2, 0.4, inner, 0.03); solid(0.6, 0.4, 0.85, 1.7);
  [0xe8483a, 0xf2b134, 0x7cc04b].forEach((c, i) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), std(c, 0.5)); m.position.set(0.5 + i * 0.17, 1.4, 0.3 + (i % 2) * 0.16); inner.add(m); });
  for (const z of [-0.6, 0.4, 1.4]) { const s = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.28, 0.12, 16), M.sofa); s.position.set(2, 0.85, z); inner.add(s); box(0.09, 0.8, 0.09, M.metal, 2, 0.4, z); solid(2, z, 0.25, 0.25); }
  for (const z of [-0.5, 1.3]) { box(0.02, 1.1, 0.02, M.dark, 0.6, 4, z); const l = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffe9bd })); l.position.set(0.6, 3.4, z); inner.add(l); }
  // bedroom: headboard on the west wall, looking out over the sea
  const BED = { x: -10.4, z: -3.4 };
  rug(6, 5.4, 0xc9d8e4, -9.4, -3.4);
  box(4.6, 0.45, 3.5, M.wood, BED.x, 0.3, BED.z, inner, 0.05); box(4.4, 0.35, 3.3, M.sheet, BED.x, 0.65, BED.z, inner, 0.12);
  box(2.9, 0.2, 3.45, M.blanket, BED.x + 0.8, 0.77, BED.z, inner, 0.09); box(0.25, 1.9, 3.8, M.wood, -12.7, 0.95, BED.z, inner, 0.06);
  for (const s of [-1, 1]) { box(0.9, 0.3, 1.3, M.sheet, -11.9, 0.94, BED.z + s * 0.8, inner, 0.13); box(0.8, 0.7, 0.8, M.wood, -12.4, 0.35, BED.z + s * 2.4, inner, 0.04); const l = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.3, 0.4, 14), new THREE.MeshBasicMaterial({ color: 0xffe3ad })); l.position.set(-12.4, 1.1, BED.z + s * 2.4); inner.add(l); solid(-12.4, BED.z + s * 2.4, 0.4, 0.4); }
  solid(BED.x, BED.z, 2.3, 1.75);
  // garage: tool bench + tyres at the back
  box(4, 1.2, 0.9, M.wood, 16, 0.6, -0.35, inner, 0.03); box(4, 1.4, 0.1, M.dark, 16, 2.4, -0.78);
  for (let i = 0; i < 7; i++) box(0.09, 0.5 + (i % 3) * 0.2, 0.06, i % 2 ? M.metal : M.cushion, 14.5 + i * 0.5, 2.4, -0.7);
  for (let i = 0; i < 3; i++) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.17, 8, 20), M.black); t.rotation.x = Math.PI / 2; t.position.set(20.9, 0.2 + i * 0.33, 0.1); inner.add(t); }
  solid(16, -0.35, 2, 0.45); solid(20.9, 0.1, 0.55, 0.55);

  // ---------- suit room ----------
  const label = (text, sub) => tex(256, 64, (c) => {
    c.fillStyle = '#10151d'; c.fillRect(0, 0, 256, 64); c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = 'bold 25px Arial'; c.fillText(text, 128, sub ? 28 : 40);
    if (sub) { c.font = '18px Arial'; c.fillStyle = '#ffd23f'; c.fillText(sub, 128, 52); }
  });
  const shadowMat = std(0x0c0e12, 0.7);
  const places = [[-12, 6.5], [-10, 6.5], [-8, 6.5], [-6, 6.5], [-11.4, 1.6], [-9.2, 1.6], [-7, 1.6]];
  const suits = OUTFITS.map((o, i) => {
    const [x, z] = places[i], north = z > 4, rig = buildHero(THREE);
    rig.applyOutfit(o.id, true);
    rig.root.position.set(x, 1.68, z); rig.root.rotation.y = north ? Math.PI : 0;
    inner.add(rig.root);
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.8, 0.18, 24), M.white); stand.position.set(x, 0.09, z); inner.add(stand);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.03, 6, 32), new THREE.MeshBasicMaterial({ color: 0x5ef2ff })); ring.rotation.x = Math.PI / 2; ring.position.set(x, 0.19, z); inner.add(ring);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.4), new THREE.MeshBasicMaterial({ map: label(o.name) }));
    sign.position.set(x, 3.2, north ? 7.3 : 0.7); sign.rotation.y = north ? Math.PI : 0; inner.add(sign);
    solid(x, z, 0.5, 0.5);
    const meshes = []; rig.root.traverse(m => { if (m.isMesh) { m.castShadow = false; meshes.push([m, m.material]); } });
    return { o, x, z, rig: rig.root, sign, ring, meshes, open: true };
  });
  // locked suits stand there as dark shapes
  function showSuits(isOpen, wearing) {
    for (const s of suits) {
      const open = isOpen(s.o);
      s.ring.material.color.setHex(s.o.id === wearing ? 0x4ade80 : open ? 0x5ef2ff : 0x6b2330);
      if (open === s.open) continue;
      s.open = open;
      for (const [m, mat] of s.meshes) m.material = open ? mat : shadowMat;
      s.sign.material.map = label(s.o.name, open ? null : 'LOCKED');
    }
  }

  // ---------- doors ----------
  const slide = [-1, 1].map(s => { const d = box(1.5, DOOR_H, 0.08, M.glass, 2 + s * 0.75, DOOR_H / 2, 7.5, g); d.castShadow = false; box(0.08, 0.9, 0.16, M.metal, -s * 0.6, 0, 0, d); return { d, s }; });
  const gd = new THREE.Mesh(new THREE.BoxGeometry(6, DOOR_H, 0.12), std(0xffffff, 0.5, { map: tex(128, 128, (c) => { c.fillStyle = '#d3d7db'; c.fillRect(0, 0, 128, 128); c.fillStyle = '#a9afb5'; for (let y = 0; y < 5; y++) c.fillRect(0, y * 26, 128, 3); }) }));
  gd.geometry.translate(0, -DOOR_H / 2, 0); gd.position.set(17.5, DOOR_H, 7.5); gd.castShadow = true; g.add(gd);

  // ---------- TV ----------
  let channel = 0, tvT = 0;
  function drawTv(t) {
    const c = tvX, w = 384, h = 216;
    if (channel === 0) { c.fillStyle = '#07090c'; c.fillRect(0, 0, w, h); return; }
    if (channel === 1) { // news
      c.fillStyle = '#7ec3ea'; c.fillRect(0, 0, w, h); c.fillStyle = '#48566b';
      for (let i = 0; i < 9; i++) c.fillRect(i * 45, 80 - (i * 37) % 50, 36, 150);
      const a = Math.sin(t * 1.6) * 0.9, x = 192 + Math.sin(a) * 110, y = 20 + Math.cos(a) * 100;
      c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.moveTo(192, 0); c.lineTo(x, y); c.stroke();
      c.fillStyle = '#c8202f'; c.beginPath(); c.arc(x, y, 9, 0, 7); c.fill(); c.fillStyle = '#1d3f8f'; c.fillRect(x - 6, y + 7, 12, 18);
      c.fillStyle = '#c21f2c'; c.fillRect(0, 172, w, 44); c.fillStyle = '#fff'; c.font = 'bold 19px Arial'; c.textAlign = 'left'; c.fillText('SKYLINE NEWS: Mystery hero buys a house!', 384 - (t * 70) % 800, 201);
    } else if (channel === 2) { // cooking
      c.fillStyle = '#ffe6b8'; c.fillRect(0, 0, w, h); c.fillStyle = '#8a5a34'; c.fillRect(0, 160, w, 56);
      c.fillStyle = '#4a5160'; c.fillRect(132, 100, 120, 66); c.fillRect(112, 112, 160, 9); c.fillStyle = '#e4572e'; c.beginPath(); c.ellipse(192, 101, 58, 10, 0, 0, 7); c.fill();
      for (let i = 0; i < 6; i++) { const q = (t * 0.8 + i * 0.17) % 1; c.fillStyle = `rgba(255,255,255,${0.7 * (1 - q)})`; c.beginPath(); c.arc(150 + i * 17 + Math.sin(q * 6 + i) * 6, 95 - q * 70, 7 + q * 8, 0, 7); c.fill(); }
      c.fillStyle = '#7a2e12'; c.font = 'bold 22px Arial'; c.textAlign = 'center'; c.fillText('COOKING WITH CAPTAIN CRAB', 192, 198);
    } else { // fish cartoon
      c.fillStyle = '#1f86a6'; c.fillRect(0, 0, w, h); c.fillStyle = '#e8d3a2'; c.fillRect(0, 180, w, 36);
      ['#ff7a1a', '#ffd21f', '#ff4f7a', '#a06bff'].forEach((col, i) => {
        const x = (t * (40 + i * 14) + i * 110) % 460 - 40, y = 45 + i * 34 + Math.sin(t * 3 + i) * 8;
        c.fillStyle = col; c.beginPath(); c.ellipse(x, y, 24, 14, 0, 0, 7); c.fill(); c.beginPath(); c.moveTo(x - 20, y); c.lineTo(x - 38, y - 12); c.lineTo(x - 38, y + 12); c.fill();
        c.fillStyle = '#fff'; c.beginPath(); c.arc(x + 12, y - 3, 5, 0, 7); c.fill(); c.fillStyle = '#111'; c.beginPath(); c.arc(x + 13, y - 3, 2.4, 0, 7); c.fill();
      });
    }
  }
  drawTv(0);

  mapShapes.push({ x: X(4.5), z: Z(0), w: 35, d: 15, color: '#f4f1ea' }, { x: X(0), z: Z(-15), w: 16, d: 7, color: '#58c4e0' });

  // ---------- what the game needs ----------
  let doorK = 0, garageK = 0, fridgeK = 0, fridgeT = 0;
  return {
    x: X(2), z: Z(9), camBlockers, suits, showSuits,
    garage: { x: X(17.5), z: Z(3.4) },
    lights: [[4.5, 0], [-8.5, -3.5], [-8.5, 4]].map(([x, z]) => new THREE.Vector3(X(x), 3.9, Z(z))),
    bed: { x: X(-10.9), y: 1.2, z: Z(BED.z), outX: X(-7.4), outZ: Z(BED.z) },
    // things to USE: stand close and press the button
    spots: [
      { id: 'bed', label: 'SLEEP', x: X(-8.2), z: Z(BED.z), r: 2.4 },
      { id: 'tv', label: 'TV', x: X(9), z: Z(-2.6), r: 3.4 },
      { id: 'fridge', label: 'SNACK', x: X(-2.1), z: Z(1.75), r: 1.5 },
      ...suits.map(s => ({ id: 'suit', suit: s.o, label: 'WEAR', x: X(s.x), z: Z(s.z), r: 1.75 })),
    ],
    inside(p) { const x = p.x - HOUSE.x, z = p.z - HOUSE.z; return p.y < 4.4 && z < 7.5 && ((x > -13 && x < 13 && z > -7.5) || (x >= 13 && x < 22 && z > -1)); },
    // close to the outside walls: no wall-running up the house
    atWalls(p) { const x = p.x - HOUSE.x, z = p.z - HOUSE.z; return p.y < 6 && x > -15 && x < 24 && z > -10 && z < 10; },
    inPool(p) { const x = p.x - HOUSE.x, z = p.z - HOUSE.z; return p.y < 2.2 && x > POOL.x0 && x < POOL.x1 && z > POOL.z0 && z < POOL.z1; },
    poolY: POOL.water,
    // keep him from walking through the furniture
    pushOut(p, r) {
      if (p.y > 2.6) return;
      for (const s of solids) {
        const dx = p.x - s.x, dz = p.z - s.z, ox = s.hw + r - Math.abs(dx), oz = s.hd + r - Math.abs(dz);
        if (ox <= 0 || oz <= 0) continue;
        if (ox < oz) p.x += ox * Math.sign(dx || 1); else p.z += oz * Math.sign(dz || 1);
      }
    },
    nextChannel() { channel = (channel + 1) % 4; tvT = 0; return channel; },
    openFridge() { fridgeT = 1.6; },
    update(dt, t, hero, carPos, cam) {
      const d = Math.hypot(hero.x - X(2), hero.z - Z(0));
      inner.visible = d < 70;
      if (d > 140) return;
      // display suits: only near their room, and never right in front of the camera
      for (const s of suits) s.rig.visible = Math.hypot(hero.x - X(-8.5), hero.z - Z(4)) < 16 && Math.hypot(cam.x - X(s.x), cam.z - Z(s.z)) > 1.9;
      ripTex.offset.set(Math.sin(t * 0.4) * 0.05, t * 0.02);
      const ease = Math.min(1, dt * 5);
      doorK += ((Math.hypot(hero.x - X(2), hero.z - Z(7.5)) < 4.5 && hero.y < 4 ? 1 : 0) - doorK) * ease;
      for (const { d: door, s } of slide) door.position.x = 2 + s * (0.75 + 1.45 * doorK);
      const near = (p) => p && Math.abs(p.x - X(17.5)) < 6 && Math.abs(p.z - Z(7.5)) < 9 && p.y < 4;
      garageK += ((near(hero) || near(carPos) ? 1 : 0) - garageK) * Math.min(1, dt * 3.5);
      gd.scale.y = 1 - 0.94 * garageK;
      fridgeT -= dt;
      fridgeK += ((fridgeT > 0 ? 1 : 0) - fridgeK) * ease;
      fridgeDoor.rotation.y = fridgeK * 1.7;
      fridgeIn.visible = food.visible = fridgeK > 0.05;
      tvT -= dt;
      if (tvT <= 0 && inner.visible) { tvT = channel ? 0.12 : 1e9; drawTv(t); tvTex.needsUpdate = true; }
    },
  };
}
