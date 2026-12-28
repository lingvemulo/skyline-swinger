// Carl's beach mansion: a real house in the world (no loading, you just walk
// in). Downstairs: bedroom, suit room, living room + kitchen, garage. Stairs go
// up to a den with a sea view and a roof terrace. Garden in front, pool behind.
// Local coordinates: x to the east, z to the north (city side), sea at -z.
import { makeKit, canvasTex } from './house-kit.js';

export const HOUSE = { x: 80, z: -291 };
// ground kept free of umbrellas etc.
export const onHousePlot = (x, z) => x > HOUSE.x - 18 && x < HOUSE.x + 27 && z > HOUSE.z - 26 && z < HOUSE.z + 22;

const H = 4.6, T = 0.3, DOOR_H = 3.4;
const UP = 5, UP_H = 3.4;                                  // upstairs floor + its height
const DEN = { x0: -12.8, x1: 1.6, z0: -7.35, z1: 4.55 };   // the upstairs room
const HOLE = { x0: -3.7, x1: 1.45, z1: -5.3 };             // stairwell in the ceiling (from the sea wall to z1)
const STAIR = { x0: -3.7, x1: 2.3 };                       // bottom at x1, top at x0
const rampY = (x) => Math.max(0, Math.min(UP, (STAIR.x1 - x) * UP / (STAIR.x1 - STAIR.x0)));

export function createHouse(THREE, scene, { addRoofBox, obstacles, mapShapes, buildHero, OUTFITS, envTex }) {
  const { M, geo, std, tex, bake } = makeKit(THREE, envTex);
  const g = new THREE.Group();
  g.position.set(HOUSE.x, 0, HOUSE.z);
  scene.add(g);
  const inner = new THREE.Group(), den = new THREE.Group(); // furniture: hidden when he's far away
  g.add(inner, den);
  const X = (x) => HOUSE.x + x, Z = (z) => HOUSE.z + z;
  const still = new Map([[g, []], [inner, []], [den, []]]); // baked together at the end
  const camBlockers = [], solids = [], walls = [];
  const put = (geometry, mat, x, y, z, layer = inner) => {
    const m = new THREE.Mesh(geometry, mat);
    m.position.set(x, y, z);
    m.castShadow = layer === g && !mat.transparent; m.receiveShadow = true;
    layer.add(m);
    if (still.has(layer)) still.get(layer).push(m);
    return m;
  };
  const box = (w, h, d, mat, x, y, z, layer = inner, round = 0) => put(geo.box(w, h, d, round), mat, x, y, z, layer);
  const cyl = (r0, r1, h, mat, x, y, z, layer = inner, seg = 18) => put(new THREE.CylinderGeometry(r0, r1, h, seg), mat, x, y, z, layer);
  const ball = (r, mat, x, y, z, layer = inner) => put(new THREE.SphereGeometry(r, 14, 10), mat, x, y, z, layer);
  const ring = (r, t, mat, x, y, z, layer = inner) => put(new THREE.TorusGeometry(r, t, 8, 24), mat, x, y, z, layer);
  const flat = (w, d, mat, x, z, y = 0.02, layer = g) => { const m = put(new THREE.PlaneGeometry(w, d), mat, x, y, z, layer); m.rotation.x = -Math.PI / 2; m.castShadow = false; return m; };
  const pic = (w, h, mat, x, y, z, ry, layer = inner) => { const m = put(new THREE.PlaneGeometry(w, h), mat, x, y, z, layer); m.rotation.y = ry; m.castShadow = false; return m; };
  const pillow = (w, h, d, mat, x, y, z, layer = inner) => put(geo.pillow(w, h, d), mat, x, y, z, layer);
  const shade = (w, d, x, z, y = 0.035, layer = inner) => flat(w, d, M.softShadow, x, z, y, layer); // soft shadow on the floor
  const glowOn = (s, x, y, z, ry, layer = inner) => pic(s, s, M.halo, x, y, z, ry, layer);           // lamp light on a wall
  const solid = (x, z, hw, hd, y = 0) => solids.push({ x: X(x), z: Z(z), hw, hd, y });
  // something the camera can't see through / Carl can't walk through (not drawn)
  const block = (x0, x1, y0, y1, z0, z1) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0));
    m.position.set(X((x0 + x1) / 2), (y0 + y1) / 2, Z((z0 + z1) / 2)); m.updateMatrixWorld(true);
    camBlockers.push(m);
  };

  // ---------- walls ----------
  // each wall runs along x or z; gaps are doorways [from, to]
  function wall(axis, at, from, to, { gaps = [], glass = [], mat = M.wall, back = mat, y0 = 0, h = H, top = 4.9, sill = 0, car = true } = {}) {
    const cuts = [...gaps.map(q => [...q, 'gap']), ...glass.map(q => [...q, 'glass'])].sort((a, b) => a[0] - b[0]);
    const parts = []; let p = from;
    for (const [a, b, kind] of cuts) { if (a > p) parts.push([p, a, 'wall']); parts.push([a, b, kind]); p = b; }
    if (p < to) parts.push([p, to, 'wall']);
    const along = axis === 'x';
    for (const [a, b, kind] of parts) {
      const len = b - a, mid = (a + b) / 2;
      const at2 = (l, hh, d, m, u, y, off = 0) => box(along ? l : d, hh, along ? d : l, m, along ? u : at + off, y, along ? at + off : u, g);
      // two skins, so inside and outside can be different materials
      const slabs = (hh, y) => { at2(len, hh, T / 2, mat, mid, y, T / 4); at2(len, hh, T / 2, back, mid, y, -T / 4); };
      const cam = (y1, y2) => (along ? block(a, b, y1, y2, at - T / 2, at + T / 2) : block(at - T / 2, at + T / 2, y1, y2, a, b));
      if (kind === 'gap') {
        slabs(h - DOOR_H, y0 + (h + DOOR_H) / 2); cam(y0 + DOOR_H, y0 + h);
        for (const e of [a, b]) at2(0.12, DOOR_H, T + 0.08, M.oakDark, e, y0 + DOOR_H / 2); // door frame
        at2(len + 0.12, 0.12, T + 0.08, M.oakDark, mid, y0 + DOOR_H);
        continue;
      }
      if (kind === 'glass') {
        const o = at2(len, h - sill, 0.05, M.glass, mid, y0 + (h + sill) / 2); o.renderOrder = 3;
        if (sill) { slabs(sill, y0 + sill / 2); at2(len, 0.1, T + 0.3, M.oak, mid, y0 + sill); }
        const n = Math.max(1, Math.round(len / 2.4));
        for (let i = 0; i <= n; i++) at2(i % n ? 0.07 : 0.12, h - sill, 0.16, M.frame, a + len * i / n, y0 + (h + sill) / 2);
        for (const y of [y0 + sill + 0.05, y0 + h - 0.05]) at2(len, 0.1, 0.16, M.frame, mid, y);
      } else {
        slabs(h, y0 + h / 2);
        at2(len, 0.2, T + 0.05, M.white, mid, y0 + 0.1); // skirting board
      }
      cam(y0, y0 + h);
      addRoofBox(X(along ? mid : at), y0, Z(along ? at : mid), along ? len : T, top - y0, along ? T : len);
      walls.push(along ? [a, b, at - T / 2, at + T / 2, y0, y0 + h] : [at - T / 2, at + T / 2, a, b, y0, y0 + h]);
      if (car) obstacles.push({ x: X(along ? mid : at), z: Z(along ? at : mid), hw: (along ? len : T) / 2, hd: (along ? T : len) / 2 });
    }
  }
  const IN = M.inside;
  wall('x', 7.5, -13, 13, { gaps: [[0.5, 3.5]], glass: [[5, 11.5]], back: IN });
  wall('z', -13, -7.5, 7.5, { mat: IN, back: M.wall });
  wall('x', -7.5, -13, 13, { glass: [[-12.2, -4.6], [-3.4, 2.5], [6.5, 12.4]], gaps: [[2.5, 6.5]], mat: IN, back: M.wall });
  wall('z', 13, -7.5, 7.5, { gaps: [[2.8, 5.2]], back: M.accent });
  wall('z', -4, -7.35, 7.35, { gaps: [[-4.2, -1.8], [2.8, 5.2]], mat: IN });
  wall('x', 0.5, -12.85, -4.15, { mat: IN });
  wall('x', -1, 13.15, 22, { mat: IN, back: M.wall });
  wall('z', 22, -1, 7.5, { back: IN });
  wall('x', 7.5, 13.15, 22, { gaps: [[14.5, 20.5]], back: IN });
  // upstairs
  const upW = { y0: UP, h: UP_H, top: 8.72, car: false };
  wall('x', DEN.z0, DEN.x0, DEN.x1, { ...upW, glass: [[-12.3, 1.2]], mat: IN, back: M.wall });
  wall('x', DEN.z1, DEN.x0, DEN.x1, { ...upW, glass: [[-9.5, -4.5]], sill: 1.2, back: IN });
  wall('z', DEN.x0, DEN.z0, DEN.z1, { ...upW, mat: M.accent, back: M.wall });
  wall('z', DEN.x1, DEN.z0, DEN.z1, { ...upW, gaps: [[0, 2.4]], glass: [[-4.6, -1]], back: IN });

  // ---------- floors, ceilings, roofs ----------
  const roof = (x0, x1, z0, z1, y = H, h = 0.4) => {
    box(x1 - x0, h, z1 - z0, M.ceiling, (x0 + x1) / 2, y + h / 2, (z0 + z1) / 2, g);
    block(x0, x1, y, y + h, z0, z1);
    addRoofBox(X((x0 + x1) / 2), y, Z((z0 + z1) / 2), x1 - x0, h, z1 - z0);
  };
  roof(-13.8, 13.8, HOLE.z1, 8.1); roof(-13.8, 13.8, -8.9, DEN.z0 - 0.02);
  roof(-13.8, HOLE.x0, DEN.z0 - 0.02, HOLE.z1); roof(HOLE.x1, 13.8, DEN.z0 - 0.02, HOLE.z1);
  roof(13.8, 23, -1.5, 7.9);
  roof(DEN.x0 - 0.8, DEN.x1 + 1, DEN.z0 - 1, DEN.z1 + 0.6, 8.4, 0.32);
  // dark metal edge round the roofs, oak under the overhang
  const trim = (x0, x1, z0, z1, y, h) => {
    box(x1 - x0 + 0.1, h, 0.08, M.frame, (x0 + x1) / 2, y, z0, g); box(x1 - x0 + 0.1, h, 0.08, M.frame, (x0 + x1) / 2, y, z1, g);
    box(0.08, h, z1 - z0, M.frame, x0, y, (z0 + z1) / 2, g); box(0.08, h, z1 - z0, M.frame, x1, y, (z0 + z1) / 2, g);
  };
  trim(-13.84, 13.84, -8.94, 8.14, 4.83, 0.5); trim(13.8, 23.04, -1.54, 7.94, 4.83, 0.5);
  trim(DEN.x0 - 0.84, DEN.x1 + 1.04, DEN.z0 - 1.04, DEN.z1 + 0.64, 8.58, 0.42);
  flat(26, 15, M.floor, 0, 0); flat(9, 8.5, M.concrete, 17.5, 3.25);
  flat(DEN.x1 - DEN.x0, DEN.z1 - HOLE.z1, M.floor, (DEN.x0 + DEN.x1) / 2, (DEN.z1 + HOLE.z1) / 2, 5.015);
  flat(HOLE.x0 - DEN.x0, HOLE.z1 - DEN.z0, M.floor, (DEN.x0 + HOLE.x0) / 2, (DEN.z0 + HOLE.z1) / 2, 5.015);
  flat(11.6, 16.6, M.deck, 7.9, -0.4, 5.015); // roof terrace
  // glass rail round the terrace
  for (const [w, d, x, z] of [[11.9, 0.06, 7.7, -8.6], [11.9, 0.06, 7.7, 7.8], [0.06, 16.4, 13.6, -0.4]]) {
    box(w, 0.95, d, M.glass, x, 5.5, z, g).renderOrder = 3; box(w + 0.06, 0.06, d + 0.04, M.metal, x, 6, z, g);
  }

  // ---------- stairs: oak treads on a steel beam, glass rail ----------
  const N = 20, run = (STAIR.x1 - STAIR.x0) / N, zMid = (DEN.z0 + HOLE.z1) / 2 - 0.02;
  for (let i = 0; i < N; i++) box(run + 0.07, 0.11, 1.8, M.oak, STAIR.x1 - (i + 0.5) * run, (i + 1) * UP / N - 0.055, zMid, g, 0.02);
  const slope = Math.atan2(UP, STAIR.x1 - STAIR.x0), long = Math.hypot(UP, STAIR.x1 - STAIR.x0);
  for (const dz of [-0.55, 0.55]) box(long, 0.24, 0.12, M.frame, (STAIR.x0 + STAIR.x1) / 2 + 0.1, UP / 2 - 0.2, zMid + dz, g).rotation.z = -slope;
  const RAIL_Z = -5.38;
  { // the glass follows the stairs up
    const s = new THREE.Shape([[1.7, 0.55], [1.7, 1.75], [-3.7, 6.2], [-3.7, 5]].map(q => new THREE.Vector2(...q)));
    put(new THREE.ShapeGeometry(s), M.glass, 0, 0, RAIL_Z, g).renderOrder = 3;
    box(Math.hypot(5.4, 4.45), 0.07, 0.07, M.oakDark, -1, 3.98, RAIL_Z, g, 0.03).rotation.z = -Math.atan2(4.45, 5.4);
    box(0.09, 1.2, 0.09, M.frame, 1.7, 1.15, RAIL_Z, g);
    box(5.2, 1.05, 0.05, M.glass, -1.1, 5.55, -5.24, g).renderOrder = 3; box(5.25, 0.07, 0.08, M.oakDark, -1.1, 6.1, -5.24, g, 0.03);
  }
  walls.push([STAIR.x0, 1.7, RAIL_Z - 0.05, RAIL_Z + 0.12, 0, 6.1], [HOLE.x1, HOLE.x1 + 1, DEN.z0, HOLE.z1, H, UP]);

  // ---------- outside ----------
  // oak slats by the door, stone foot, wall lamps, house number
  for (let i = 0; i < 21; i++) box(0.12, H - 0.1, 0.1, M.oak, -4.1 + i * 0.2, H / 2, 7.72, g);
  box(4.3, H, 0.06, M.frame, -2.1, H / 2, 7.68, g);
  for (let i = 0; i < 6; i++) box(0.12, H - 0.1, 0.1, M.oak, 3.8 + i * 0.2, H / 2, 7.72, g);
  for (const [w, x, z] of [[9, -8.6, 7.7], [1.4, 12.3, 7.7], [1.3, 13.9, 7.7], [1.5, 21.3, 7.7]]) box(w, 0.55, 0.12, M.stone, x, 0.28, z, g);
  box(0.12, 0.55, 15.2, M.stone, -13.2, 0.28, 0, g);
  const lampOut = (x, y, z) => { box(0.16, 0.6, 0.16, M.frame, x, y, z + 0.08, g, 0.03); box(0.1, 0.05, 0.1, M.glow, x, y - 0.31, z + 0.08, g); glowOn(1.8, x, y - 0.7, z + 0.03, 0, g); };
  for (const x of [-9.4, -6, 14, 21]) lampOut(x, 3.1, 7.66);
  const plate = canvasTex(THREE, 128, 64, (c) => { c.fillStyle = '#24272c'; c.fillRect(0, 0, 128, 64); c.fillStyle = '#f3e7cf'; c.font = 'bold 42px Arial'; c.textAlign = 'center'; c.fillText('CARL', 64, 47); });
  pic(1.1, 0.55, new THREE.MeshStandardMaterial({ map: plate, roughness: 0.4 }), -0.6, 2.7, 7.79, 0, g);
  // paths, terrace, drive
  flat(26, 13, M.stone, 0, -14); flat(6.4, 9, M.stone, 17.5, 12);
  for (let i = 0; i < 6; i++) box(3.2, 0.1, 1.15, M.stone, 2, 0.02, 8.6 + i * 1.4, g, 0.04);
  const mat = canvasTex(THREE, 256, 128, (c) => { c.fillStyle = '#7d6444'; c.fillRect(0, 0, 256, 128); for (let i = 0; i < 2600; i++) { c.fillStyle = Math.random() < 0.5 ? '#6b5437' : '#8f7552'; c.fillRect(Math.random() * 256, Math.random() * 128, 1.5, 5); } c.fillStyle = '#2c2218'; c.font = 'bold 44px Arial'; c.textAlign = 'center'; c.fillText('WELCOME', 128, 80); });
  { const m = flat(2, 1, std(0xffffff, 1, { map: mat }), 2, 8.35, 0.085);  m.rotation.z = 0; }
  // letterbox
  box(0.12, 1.3, 0.12, M.frame, 4.5, 0.65, 15.4, g); box(0.5, 0.42, 0.75, M.red, 4.5, 1.45, 15.4, g, 0.1); box(0.04, 0.35, 0.12, M.yellow, 4.78, 1.65, 15.2, g);

  // ---------- garden ----------
  const grassTex = canvasTex(THREE, 256, 256, (c) => { c.fillStyle = '#58853a'; c.fillRect(0, 0, 256, 256); for (let i = 0; i < 9000; i++) { c.fillStyle = ['#6c9a46', '#4b7631', '#7aa851', '#557f37', '#8bb55f'][i % 5]; c.fillRect(Math.random() * 256, Math.random() * 256, 1.3, 4); } });
  const lawn = tex(grassTex, 3, 0xffffff, 1);
  const LAWNS = [[-13.6, -0.1, 8, 15.4], [4.1, 13.8, 8, 15.4], [-16.6, -13.4, -8, 15.4]];
  for (const [x0, x1, z0, z1] of LAWNS) {
    flat(x1 - x0, z1 - z0, lawn, (x0 + x1) / 2, (z0 + z1) / 2, 0.025);
    box(x1 - x0 + 0.2, 0.14, 0.14, M.stone, (x0 + x1) / 2, 0.07, z1, g); // edging stones
    box(0.14, 0.14, z1 - z0, M.stone, x0, 0.07, (z0 + z1) / 2, g); box(0.14, 0.14, z1 - z0, M.stone, x1, 0.07, (z0 + z1) / 2, g);
  }
  const rnd = (a, b) => a + Math.random() * (b - a);
  const place = new THREE.Object3D();
  const many = (geometry, mat, n, fn, cast = false) => {
    const m = new THREE.InstancedMesh(geometry, mat, n), col = new THREE.Color();
    for (let i = 0; i < n; i++) { place.position.set(0, 0, 0); place.rotation.set(0, 0, 0); place.scale.set(1, 1, 1); const c = fn(place, i); place.updateMatrix(); m.setMatrixAt(i, place.matrix); m.setColorAt(i, col.set(c)); }
    m.castShadow = cast; m.receiveShadow = true; m.computeBoundingSphere(); g.add(m);
    return m;
  };
  const leafSide = { side: THREE.DoubleSide, roughness: 0.85 };
  const blade = new THREE.BufferGeometry();
  blade.setAttribute('position', new THREE.Float32BufferAttribute([-0.035, 0, 0, 0.035, 0, 0, 0.02, 0.3, 0.06, 0.05, 0, 0.05, 0.11, 0, 0.02, 0.12, 0.23, -0.05], 3));
  blade.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  const greens = ['#6fa047', '#5b8a3a', '#86b257', '#4f7d33', '#78a84d'];
  many(blade, new THREE.MeshStandardMaterial(leafSide), 2600, (o, i) => { const [x0, x1, z0, z1] = LAWNS[i % 5 < 2 ? 0 : i % 5 < 4 ? 1 : 2]; o.position.set(rnd(x0 + 0.2, x1 - 0.2), 0.02, rnd(z0 + 0.1, z1 - 0.2)); o.rotation.y = rnd(0, 6.3); o.scale.setScalar(rnd(0.6, 1.2)); return greens[i % 5]; });
  // bushes: hundreds of small leaves round a dark middle
  const BUSHES = [[-12.6, 8.7, 0.8], [-11, 8.6, 0.65], [-9.6, 8.7, 0.85], [-8, 8.6, 0.7], [-6.4, 8.7, 0.8], [5, 8.7, 0.6], [11.9, 8.8, 0.75], [13, 8.9, 0.6], [-13, 14.6, 0.8], [-0.9, 14.7, 0.6], [13, 14.6, 0.75], [-15.6, -6.8, 0.85], [-15.8, -3, 0.7], [-15.6, 1, 0.9], [-15.8, 5, 0.75]];
  const leaf = new THREE.BufferGeometry();
  leaf.setAttribute('position', new THREE.Float32BufferAttribute([0, -0.13, 0, 0.065, 0, 0.02, 0, 0.13, 0, 0, -0.13, 0, 0, 0.13, 0, -0.065, 0, 0.02], 3));
  leaf.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0.5, 0.86, 0, 0.5, 0.86, 0, 0.5, 0.86, 0, 0.5, 0.86, 0, 0.5, 0.86, 0, 0.5, 0.86], 3));
  const onBall = (o, [x, z, r], squash = 0.85) => { const u = rnd(-0.75, 1), a = rnd(0, 6.283), s = Math.sqrt(1 - u * u), k = rnd(0.86, 1.08) * r; o.position.set(x + Math.cos(a) * s * k, r * 0.75 + u * k * squash, z + Math.sin(a) * s * k); o.rotation.set(rnd(-0.7, 0.7) - u * 0.9, Math.atan2(Math.cos(a), Math.sin(a)) + rnd(-0.5, 0.5), rnd(-1.2, 1.2)); };
  many(leaf, new THREE.MeshStandardMaterial(leafSide), BUSHES.length * 210, (o, i) => { onBall(o, BUSHES[i % BUSHES.length]); o.scale.setScalar(rnd(0.8, 1.35)); return ['#3f6b2c', '#4f8036', '#5f9341', '#37602a', '#6da04a'][(i * 7) % 5]; });
  const bushCore = std(0x2b4a20, 1);
  for (const [x, z, r] of BUSHES) { put(new THREE.IcosahedronGeometry(r * 0.88, 2), bushCore, x, r * 0.75, z, g); solid(x, z, r * 0.6, r * 0.6); flat(r * 3, r * 3, M.softShadow, x, z, 0.035); }
  const petals = ['#ff7aa8', '#ffffff', '#ffd23f', '#e84a5f', '#b98cff', '#ff9f43'];
  many(new THREE.SphereGeometry(0.075, 7, 5), std(0xffffff, 0.7), 210, (o, i) => { const b = BUSHES[i % BUSHES.length]; onBall(o, [b[0], b[1], b[2] * 1.06]); o.scale.set(1, 0.7, 1); return petals[(i % BUSHES.length) % 6]; });
  // a football someone forgot, and a garden chair
  ball(0.24, M.white, -4.6, 0.25, 12.4, g); for (let i = 0; i < 6; i++) { const a = i * 1.05; const d = cyl(0.07, 0.07, 0.02, M.black, -4.6 + Math.cos(a) * 0.2, 0.25 + (i % 2 ? 0.13 : -0.04), 12.4 + Math.sin(a) * 0.2, g, 5); d.lookAt(X(-4.6), 0.25, Z(12.4)); d.rotateX(Math.PI / 2); }

  // ---------- pool (raised, step over the edge to wade in) ----------
  const POOL = { x0: -8, x1: 8, z0: -18.5, z1: -11.5, rim: 0.8, water: 0.66 };
  const poolTile = canvasTex(THREE, 128, 128, (c) => { for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { c.fillStyle = ['#6fc3d6', '#7fcfe0', '#5fb6cc', '#8ad6e4', '#74c8da'][(x * 3 + y * 5 + ((x * y) % 3)) % 5]; c.fillRect(x * 16 + 0.7, y * 16 + 0.7, 14.6, 14.6); } });
  const tiles = tex(poolTile, 1.6, 0xffffff, 0.35);
  flat(16, 7, tiles, 0, -15, 0.03);
  for (const [w, d, x, z] of [[17, 0.5, 0, POOL.z0 - 0.25], [17, 0.5, 0, POOL.z1 + 0.25], [0.5, 7, POOL.x0 - 0.25, -15], [0.5, 7, POOL.x1 + 0.25, -15]]) {
    box(w, POOL.rim - 0.1, d, tiles, x, (POOL.rim - 0.1) / 2, z, g); box(w + 0.16, 0.12, d + 0.16, M.stone, x, POOL.rim - 0.05, z, g, 0.04);
    addRoofBox(X(x), 0, Z(z), w, POOL.rim, d);
    obstacles.push({ x: X(x), z: Z(z), hw: w / 2, hd: d / 2 });
  }
  // dancing lines of light on the bottom: bright where two "cells" meet
  const lines = canvasTex(THREE, 192, 192, (c) => {
    const pts = Array.from({ length: 26 }, () => [Math.random() * 192, Math.random() * 192]), im = c.createImageData(192, 192);
    for (let y = 0; y < 192; y++) for (let x = 0; x < 192; x++) {
      let a = 1e9, b = 1e9;
      for (const [px, py] of pts) { let dx = Math.abs(x - px), dy = Math.abs(y - py); if (dx > 96) dx = 192 - dx; if (dy > 96) dy = 192 - dy; const d = Math.sqrt(dx * dx + dy * dy); if (d < a) { b = a; a = d; } else if (d < b) b = d; }
      const v = 255 * Math.max(0, 1 - (b - a) / 7) ** 2, i = (y * 192 + x) * 4;
      im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255;
    }
    c.putImageData(im, 0, 0);
  });
  const light = [0, 1].map(i => {
    const t = lines.clone(); t.needsUpdate = true; t.repeat.set(i ? 3.1 : 4, i ? 1.4 : 1.8);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(16, 7), new THREE.MeshBasicMaterial({ map: t, color: 0xbfefff, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.rotation.x = -Math.PI / 2; m.position.set(0, 0.05 + i * 0.01, -15); m.renderOrder = 1; g.add(m);
    return t;
  });
  const ripples = canvasTex(THREE, 256, 256, (c) => { // little waves as a normal map
    const im = c.createImageData(256, 256), w = 2 * Math.PI / 256, W = [[3, 2, 1], [-2, 5, 0.8], [6, -3, 0.5], [-7, -4, 0.4], [1, 9, 0.4]];
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { let nx = 0, ny = 0; for (const [a, b, k] of W) { const s = Math.cos((a * x + b * y) * w + a) * k; nx += s * a; ny += s * b; } const i = (y * 256 + x) * 4; im.data[i] = 128 + nx * 6; im.data[i + 1] = 128 + ny * 6; im.data[i + 2] = 240; im.data[i + 3] = 255; }
    c.putImageData(im, 0, 0);
  }, false);
  ripples.repeat.set(4, 2);
  const water = new THREE.Mesh(new THREE.PlaneGeometry(16, 7), std(0x49b9d6, 0.05, { metalness: 0.1, transparent: true, opacity: 0.4, normalMap: ripples, normalScale: new THREE.Vector2(0.35, 0.35), envMap: envTex, envMapIntensity: 1.2, depthWrite: false }));
  water.rotation.x = -Math.PI / 2; water.position.set(0, POOL.water, -15); water.renderOrder = 2; g.add(water);
  for (const dz of [-0.4, 0.4]) { const r = put(new THREE.TorusGeometry(0.5, 0.045, 8, 20, Math.PI), M.metal, 8.1, 0.9, -13 + dz, g); r.castShadow = true; for (const s of [-0.5, 0.5]) cyl(0.045, 0.045, 0.6, M.metal, 8.1 + s, 0.62, -13 + dz, g, 8); }
  ring(0.42, 0.15, M.red, -5, POOL.water + 0.06, -16.4, g).rotation.x = Math.PI / 2; // swim ring
  for (const [i, x] of [-11.2, 10.8].entries()) { // sun loungers with a towel
    for (const s of [-0.5, 0.5]) box(0.09, 0.09, 2.7, M.oakDark, x + s, 0.42, -14, g); for (const s of [-1.1, 1.1]) for (const q of [-0.5, 0.5]) box(0.09, 0.42, 0.09, M.oakDark, x + q, 0.21, -14 + s, g);
    box(1, 0.16, 1.7, M.cream, x, 0.54, -14.5, g, 0.07); box(1, 0.16, 1.15, M.cream, x, 0.84, -13.2, g, 0.07).rotation.x = -0.62;
    pillow(0.7, 0.2, 0.4, M.cushion, x, 1.2, -12.85, g).rotation.x = -0.62;
    if (!i) put(geo.drape(0.8, 1.1, 0.35, { l: 1, r: 1, f: 0, b: 0 }, 0.012), M.towel, x, 0.65, -14.6, g);
    flat(1.9, 3.6, M.softShadow, x, -14, 0.035); solid(x, -14, 0.6, 1.4);
  }
  cyl(0.35, 0.3, 0.5, M.white, -12.4, 0.25, -13.2, g); cyl(0.07, 0.055, 0.22, M.yellow, -12.4, 0.6, -13.2, g, 10); cyl(0.01, 0.01, 0.3, M.red, -12.37, 0.7, -13.2, g, 6); // a cold drink
  const planter = (x, z) => { box(0.9, 0.8, 0.9, M.pot, x, 0.4, z, g, 0.05); box(0.78, 0.04, 0.78, M.soil, x, 0.8, z, g); solid(x, z, 0.5, 0.5); plantTop(x, 0.8, z, 1.15, g); };

  // plants: long arching leaves
  const leafMat = std(0x3f8a45, 0.6, { side: THREE.DoubleSide, emissive: 0x173a1a }), leafMat2 = std(0x5ba355, 0.6, { side: THREE.DoubleSide, emissive: 0x1d451c });
  function plantTop(x, y, z, s, layer = inner) {
    for (let i = 0; i < 15; i++) {
      const q = new THREE.PlaneGeometry(0.3 * s, 1.5 * s, 2, 6), p = q.attributes.position, up = 0.25 + (i % 3) * 0.3;
      for (let k = 0; k < p.count; k++) { const u = p.getY(k) / (1.5 * s) + 0.5, w = Math.max(0.02, Math.sin(Math.PI * (0.08 + u * 0.9))) ** 0.7; p.setXYZ(k, p.getX(k) * w, Math.sin(u * (1.9 - up)) * 1.15 * s, (1 - Math.cos(u * 1.5)) * (1.1 - up * 0.5) * s + Math.abs(p.getX(k)) * 0.3); }
      q.computeVertexNormals();
      put(q, i % 2 ? leafMat : leafMat2, x, y, z, layer).rotation.y = i * 2.4;
    }
  }
  function plant(x, z, s = 1, y = 0, layer = inner) { cyl(0.42 * s, 0.32 * s, 0.7 * s, M.pot, x, y + 0.35 * s, z, layer); cyl(0.37 * s, 0.37 * s, 0.03, M.soil, x, y + 0.69 * s, z, layer); plantTop(x, y + 0.68 * s, z, s, layer); shade(1.7 * s, 1.7 * s, x, z, y + 0.035, layer); solid(x, z, 0.4 * s, 0.4 * s, y); }
  planter(-3.4, -8.6); planter(12.2, -8.8);

  // ---------- pictures ----------
  const art = (draw) => canvasTex(THREE, 192, 256, draw);
  const PICS = [
    art((c) => { const s = c.createLinearGradient(0, 0, 0, 256); s.addColorStop(0, '#f6a15b'); s.addColorStop(0.55, '#fbd9a0'); s.addColorStop(0.56, '#2c7d95'); s.addColorStop(1, '#1b5268'); c.fillStyle = s; c.fillRect(0, 0, 192, 256); c.fillStyle = '#fff3d0'; c.beginPath(); c.arc(120, 118, 22, 0, 7); c.fill(); c.fillStyle = 'rgba(255,240,200,.5)'; for (let i = 0; i < 9; i++) c.fillRect(104 - i * 2, 150 + i * 10, 34 + (i % 3) * 8, 3); }),
    art((c) => { c.fillStyle = '#f3ead8'; c.fillRect(0, 0, 192, 256); [['#d9634c', 60, 90, 44], ['#2f6f7a', 122, 140, 50], ['#e8b04a', 78, 184, 34]].forEach(([k, x, y, r]) => { c.fillStyle = k; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); }); }),
    art((c) => { c.fillStyle = '#26364f'; c.fillRect(0, 0, 192, 256); for (let i = 0; i < 11; i++) { c.fillStyle = i % 2 ? '#3d5276' : '#33456a'; const h = 60 + (i * 47) % 110; c.fillRect(i * 18, 256 - h, 17, h); c.fillStyle = '#ffd98a'; for (let y = 0; y < h - 14; y += 13) if ((i + y) % 3) c.fillRect(i * 18 + 4 + (y % 2) * 5, 262 - h + y, 4, 5); } c.fillStyle = '#f5efd9'; c.beginPath(); c.arc(140, 50, 17, 0, 7); c.fill(); }),
    art((c) => { c.fillStyle = '#fff'; c.fillRect(0, 0, 192, 256); c.strokeStyle = '#c8202f'; c.lineWidth = 7; c.beginPath(); c.arc(96, 78, 28, 0, 7); c.moveTo(96, 106); c.lineTo(96, 180); c.moveTo(50, 122); c.lineTo(96, 134); c.lineTo(150, 96); c.moveTo(96, 180); c.lineTo(66, 236); c.moveTo(96, 180); c.lineTo(130, 234); c.stroke(); c.fillStyle = '#2a6fb5'; c.font = 'bold 26px Comic Sans MS, Arial'; c.textAlign = 'center'; c.fillText('ME!', 40, 40); }), // a drawing on the fridge
  ].map(t => std(0xffffff, 0.8, { map: t }));
  const framed = (i, w, h, x, y, z, ry, layer = inner) => { // against a wall, facing ry
    const nx = Math.sin(ry), nz = Math.cos(ry), f = box(w + 0.16, h + 0.16, 0.07, i % 2 ? M.black : M.oakDark, x, y, z, layer); f.rotation.y = ry;
    const w2 = box(w + 0.04, h + 0.04, 0.02, M.white, x + nx * 0.035, y, z + nz * 0.035, layer); w2.rotation.y = ry;
    pic(w * 0.86, h * 0.88, PICS[i], x + nx * 0.05, y, z + nz * 0.05, ry, layer);
  };
  const books = (x, y, z, n, layer = inner) => { for (let i = 0; i < n; i++) box(0.46 - i * 0.03, 0.07, 0.34, [M.red, M.blue, M.cream, M.green][i % 4], x, y + 0.035 + i * 0.07, z, layer).rotation.y = (i * 1.7) % 0.6 - 0.25; };
  const mug = (x, y, z, m = M.blue, layer = inner) => { cyl(0.075, 0.065, 0.16, m, x, y + 0.08, z, layer, 14); ring(0.05, 0.014, m, x + 0.09, y + 0.08, z, layer); };
  const tableLamp = (x, y, z, layer = inner) => { cyl(0.13, 0.15, 0.04, M.brass, x, y + 0.02, z, layer); cyl(0.022, 0.022, 0.34, M.brass, x, y + 0.2, z, layer, 8); cyl(0.17, 0.27, 0.32, M.glow, x, y + 0.5, z, layer); };
  const rug = (w, d, m, x, z, y = 0, layer = inner) => { box(w, 0.05, d, m, x, y + 0.03, z, layer, 0.024); for (const s of [-1, 1]) for (let i = 0; i < d / 0.16; i++) box(0.14, 0.02, 0.035, M.cream, x + s * (w / 2 + 0.06), y + 0.03, z - d / 2 + 0.08 + i * 0.16, layer); };
  const shoe = (x, z, m, ry, y = 0, layer = inner) => { const a = box(0.17, 0.12, 0.42, m, x, y + 0.1, z, layer, 0.055); a.rotation.y = ry; const b = box(0.18, 0.05, 0.44, M.white, x, y + 0.045, z, layer, 0.02); b.rotation.y = ry; const c = box(0.16, 0.16, 0.2, m, x - Math.sin(ry) * 0.1, y + 0.16, z - Math.cos(ry) * 0.1, layer, 0.055); c.rotation.y = ry; };
  // corners get darker where walls meet the floor and the ceiling
  const edges = (x0, x1, z0, z1, y0, y1, layer = inner, skip = '') => {
    const strip = (len, x, y, z, rx, ry, rz = 0) => { const m = put(new THREE.PlaneGeometry(len, 1), M.edgeShadow, x, y, z, layer); m.rotation.order = 'YXZ'; m.rotation.set(rx, ry, rz); m.castShadow = false; };
    const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, e = 0.012;
    const S = [['n', w, cx, z1, Math.PI], ['s', w, cx, z0, 0], ['e', d, x1, cz, -Math.PI / 2], ['w', d, x0, cz, Math.PI / 2]];
    for (const [k, len, x, z, ry] of S) {
      if (skip.includes(k)) continue;
      const nx = Math.sin(ry), nz = Math.cos(ry);
      strip(len, x + nx * 0.5, y0 + 0.028, z + nz * 0.5, -Math.PI / 2, ry + Math.PI);        // floor
      strip(len, x + nx * e, y1 - 0.5, z + nz * e, 0, ry, Math.PI);                             // top of the wall
      strip(len, x + nx * 0.5, y1 - 0.012, z + nz * 0.5, Math.PI / 2, ry);     // ceiling
    }
  };
  edges(-3.85, 12.85, -7.35, 7.35, 0, H, inner, 's'); edges(-12.85, -4.15, -7.35, 0.35, 0, H, inner, 's'); edges(-12.85, -4.15, 0.65, 7.35, 0, H); edges(13.15, 21.85, -0.85, 7.35, 0, H);
  edges(DEN.x0 + 0.15, DEN.x1 - 0.15, DEN.z0 + 0.15, DEN.z1 - 0.15, UP + 0.005, 8.4, den, 's');
  const spotLamp = (x, z, y = H, layer = inner) => { cyl(0.16, 0.16, 0.03, M.white, x, y - 0.015, z, layer); cyl(0.12, 0.12, 0.02, M.glow, x, y - 0.035, z, layer); };
  for (const [x, z] of [[3, 5.6], [8, 5.6], [5, 1.8], [10, 1.8], [-6, 4], [-8.5, 4], [-11, 4], [-6, -3.4], [16, 2], [19, 2], [16, 5.5], [19, 5.5]]) spotLamp(x, z);

  // ---------- living room ----------
  plant(11.8, 6.4, 1.1); rug(6.5, 6, M.rug, 8.9, -2.6);
  shade(3.4, 6.6, 6.5, -2.6, 0.062); shade(2.2, 3.4, 9.2, -2.6, 0.062);
  box(1.9, 0.34, 4.9, M.sofa, 6.55, 0.42, -2.6, inner, 0.1); box(0.45, 0.85, 4.9, M.sofa, 5.85, 0.85, -2.6, inner, 0.16);
  for (const s of [-1, 1]) {
    box(1.9, 0.75, 0.42, M.sofa, 6.55, 0.62, -2.6 + s * 2.35, inner, 0.15);
    box(1.35, 0.32, 1.98, M.sofa, 6.75, 0.72, -2.6 + s * 1.02, inner, 0.13);                  // seat cushions
    const b = box(0.42, 0.78, 1.95, M.sofa, 6.18, 1.2, -2.6 + s * 1.02, inner, 0.17); b.rotation.z = 0.16; // back cushions
    for (const q of [5.8, 7.3]) cyl(0.05, 0.035, 0.25, M.oakDark, q, 0.12, -2.6 + s * 2.2, inner, 8);
  }
  for (const [z, m, r] of [[-4.3, M.cushion, 0.3], [-3.75, M.cream, -0.2], [-0.95, M.blanket, 0.25]]) { const p = pillow(0.75, 0.32, 0.75, m, 6.62, 1.2, z); p.rotation.set(r * 0.4, 0, 1.15); }
  { const t = put(geo.drape(0.9, 1, 0.55, { l: 1, r: 1, f: 0, b: 0 }, 0.02), M.cushion, 6.4, 1.3, -0.2); t.scale.set(0.62, 1, 1); t.position.set(5.86, 1.31, -1.9); } // throw over the back
  solid(6.5, -2.6, 1.05, 2.6);
  box(1.35, 0.09, 2.5, M.oak, 9.2, 0.62, -2.6, inner, 0.04); box(1.1, 0.05, 2.2, M.oakDark, 9.2, 0.25, -2.6, inner, 0.02);
  for (const a of [-0.55, 0.55]) for (const b of [-1.12, 1.12]) box(0.08, 0.6, 0.08, M.frame, 9.2 + a, 0.31, -2.6 + b);
  books(9.05, 0.665, -3.3, 3); mug(9.5, 0.665, -2.5, M.red); box(0.1, 0.035, 0.32, M.black, 9.15, 0.685, -2.1, inner, 0.015).rotation.y = 0.5; box(0.8, 0.05, 0.5, M.cream, 9.2, 0.3, -2.9, inner, 0.02); // remote, magazines
  solid(9.2, -2.6, 0.65, 1.2);
  shade(1.6, 6, 12.3, -2.6, 0.034);
  box(0.75, 0.62, 5, M.oak, 12.42, 0.42, -2.6, inner, 0.03); for (let i = -1; i < 2; i++) box(0.02, 0.52, 1.6, M.oakDark, 12.03, 0.42, -2.6 + i * 1.64); solid(12.4, -2.6, 0.35, 2.5);
  box(0.4, 0.12, 0.6, M.black, 12.35, 0.79, -1.1, inner, 0.03); box(0.18, 0.07, 0.3, M.white, 12.15, 0.77, -3.9, inner, 0.03); books(12.4, 0.73, -4.6, 4); // game box, controller
  const tvC = document.createElement('canvas'); tvC.width = 384; tvC.height = 216;
  const tvX = tvC.getContext('2d'), tvTex = new THREE.CanvasTexture(tvC); tvTex.colorSpace = THREE.SRGBColorSpace;
  box(0.1, 2.3, 4.05, M.black, 12.78, 2.25, -2.6, inner, 0.03);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(3.92, 2.18), new THREE.MeshBasicMaterial({ map: tvTex, toneMapped: false }));
  screen.rotation.y = -Math.PI / 2; screen.position.set(12.72, 2.25, -2.6); inner.add(screen);
  glowOn(3, 12.83, 1.6, 0.9, -Math.PI / 2); cyl(0.2, 0.24, 0.04, M.brass, 12.3, 0.02, 0.9); cyl(0.025, 0.025, 2, M.brass, 12.3, 1, 0.9, inner, 8); cyl(0.2, 0.32, 0.42, M.glow, 12.3, 2.1, 0.9); solid(12.3, 0.9, 0.25, 0.25); // floor lamp
  framed(0, 1.1, 1.45, 12.82, 2.4, 6.3, -Math.PI / 2); framed(1, 0.9, 1.2, -3.82, 2.4, 6.4, Math.PI / 2);
  // by the front door: shoes, coat hooks, a schoolbag
  shoe(-0.4, 6.9, M.red, 0.1); shoe(-0.12, 6.88, M.red, -0.05); shoe(-0.95, 6.85, M.denim, 0.5); shoe(-0.75, 6.6, M.denim, 1.6);
  box(2.2, 0.12, 0.08, M.oakDark, -1.6, 2.6, 7.3); for (let i = 0; i < 4; i++) cyl(0.03, 0.03, 0.14, M.brass, -2.4 + i * 0.52, 2.55, 7.22, inner, 8).rotation.x = Math.PI / 2;
  box(0.62, 1.15, 0.2, M.denim, -2.35, 1.95, 7.16, inner, 0.09); for (const s of [-1, 1]) box(0.17, 0.95, 0.17, M.denim, -2.35 + s * 0.37, 1.95, 7.16, inner, 0.08).rotation.z = s * 0.12;
  box(0.52, 0.65, 0.26, M.cushion, -1.3, 2.1, 7.14, inner, 0.1); box(0.36, 0.28, 0.1, M.red, -1.3, 1.96, 6.98, inner, 0.05);

  // ---------- kitchen ----------
  shade(2.2, 5.6, -3.1, 0.2, 0.034); shade(2.9, 4.7, 0.6, 0.4, 0.034);
  pic(4.4, 1.1, M.tiles, -3.835, 1.95, -0.05, Math.PI / 2); // tiles above the worktop
  box(1.05, 1.15, 2.75, M.white, -3.32, 0.67, -0.6); box(1.15, 0.09, 2.85, M.marble, -3.27, 1.29, -0.6, inner, 0.02); box(0.95, 0.12, 2.75, M.black, -3.35, 0.06, -0.6);
  for (let i = 0; i < 3; i++) { const z = -1.5 + i * 0.9; for (const [y, h] of i === 1 ? [[0.66, 1.02]] : [[1, 0.36], [0.46, 0.64]]) { box(0.03, h, 0.86, i === 1 ? M.black : M.white, -2.78, y, z, inner, 0.01); box(0.05, 0.03, 0.4, M.brass, -2.74, y + h / 2 - 0.09, z); } }
  box(0.62, 0.02, 0.85, M.black, -3.25, 1.345, -0.6, inner, 0.005); for (const a of [-0.16, 0.16]) for (const b of [-0.22, 0.22]) ring(0.12, 0.008, M.metal, -3.25 + a, 1.358, -0.6 + b).rotation.x = Math.PI / 2;
  cyl(0.17, 0.15, 0.2, M.metal, -3.1, 1.46, -0.38); cyl(0.18, 0.18, 0.02, M.metal, -3.1, 1.57, -0.38); ball(0.03, M.black, -3.1, 1.6, -0.38); // a pan
  box(0.6, 0.03, 0.6, M.metal, -3.25, 1.335, -1.55, inner, 0.01); box(0.48, 0.02, 0.48, M.black, -3.25, 1.35, -1.55); // sink + tap
  cyl(0.025, 0.025, 0.4, M.metal, -3.62, 1.53, -1.55, inner, 10); { const t = put(new THREE.TorusGeometry(0.12, 0.024, 8, 14, Math.PI), M.metal, -3.5, 1.73, -1.55); t.castShadow = false; }
  box(0.28, 0.3, 0.42, M.metal, -3.5, 1.49, 0.35, inner, 0.06); for (const s of [-0.07, 0.07]) box(0.09, 0.1, 0.3, M.leather, -3.5 + s, 1.65, 0.35, inner, 0.04); // toaster with toast
  box(0.55, 0.95, 2.75, M.oak, -3.55, 3.15, -0.6); for (let i = 0; i < 2; i++) box(0.015, 0.92, 0.02, M.oakDark, -3.27, 3.15, -1.05 + i * 0.9); box(0.6, 0.02, 2.7, M.glow, -3.56, 2.665, -0.6);
  glowOn(2.6, -3.82, 2.2, -0.6, Math.PI / 2);
  solid(-3.25, -0.6, 0.6, 1.45);
  const FR = { x: -3.2, z: 1.75 };
  box(1.2, 2.9, 1.5, M.metal, FR.x - 0.05, 1.45, FR.z, inner, 0.05);
  const live = new THREE.Group(); inner.add(live); // things that move: not baked
  const fridgeIn = box(0.06, 2.6, 1.3, new THREE.MeshBasicMaterial({ color: 0xf4fbff }), FR.x + 0.54, 1.45, FR.z, live);
  const food = new THREE.Group(); live.add(food);
  for (const y of [0.55, 1.3, 2.05]) box(0.1, 0.03, 1.3, M.metal, FR.x + 0.6, y, FR.z, food);
  [[M.red, 0.7, -0.35], [M.yellow, 0.7, 0], [M.green, 0.7, 0.35]].forEach(([m, y, dz]) => ball(0.13, m, FR.x + 0.62, y, FR.z + dz, food));
  [[M.white, 1.5, -0.35], [M.yellow, 1.48, -0.05], [M.blue, 1.5, 0.3]].forEach(([m, y, dz]) => cyl(0.1, 0.1, 0.38, m, FR.x + 0.62, y, FR.z + dz, food, 12));
  box(0.15, 0.22, 0.4, M.cream, FR.x + 0.62, 2.2, FR.z - 0.2, food, 0.03); ball(0.12, M.red, FR.x + 0.62, 2.2, FR.z + 0.3, food);
  const fridgeDoor = new THREE.Group(); fridgeDoor.position.set(FR.x + 0.58, 0, FR.z - 0.73); live.add(fridgeDoor);
  box(0.12, 2.8, 1.46, M.metal, 0.03, 1.45, 0.73, fridgeDoor, 0.04); box(0.07, 1.3, 0.05, M.frame, 0.14, 1.6, 1.32, fridgeDoor, 0.02);
  pic(0.42, 0.56, PICS[3], 0.1, 2.05, 0.55, Math.PI / 2, fridgeDoor); ball(0.03, M.red, 0.11, 2.3, 0.55, fridgeDoor); pic(0.24, 0.3, PICS[0], 0.1, 1.5, 0.85, Math.PI / 2, fridgeDoor); ball(0.03, M.yellow, 0.11, 1.63, 0.85, fridgeDoor);
  solid(FR.x, FR.z, 0.62, 0.78);
  box(1.4, 1.1, 3.1, M.oak, 0.6, 0.6, 0.4); for (let i = 0; i < 26; i++) box(0.03, 1.05, 0.06, M.oakDark, 1.31, 0.6, -1.1 + i * 0.12); box(1.2, 0.1, 2.9, M.black, 0.6, 0.05, 0.4); box(1.75, 0.1, 3.45, M.marble, 0.68, 1.2, 0.4, inner, 0.03); solid(0.6, 0.4, 0.85, 1.7);
  put(new THREE.SphereGeometry(0.32, 20, 10, 0, 6.3, Math.PI * 0.55, Math.PI * 0.45), std(0xd9c7a8, 0.6, { side: THREE.DoubleSide }), 0.55, 1.57, 0.3);
  [M.red, M.yellow, M.green, M.red, M.cushion].forEach((m, i) => { ball(0.115, m, 0.55 + Math.cos(i * 1.4) * 0.14, 1.42 + (i === 4 ? 0.12 : 0), 0.3 + Math.sin(i * 1.4) * 0.14); });
  cyl(0.19, 0.13, 0.03, M.white, 1.05, 1.27, 1.35); cyl(0.13, 0.08, 0.1, M.blue, 1.05, 1.33, 1.35); mug(0.9, 1.25, 0.95, M.yellow); box(0.34, 0.45, 0.13, M.red, 0.35, 1.48, 1.5, inner, 0.02); // cereal
  for (const z of [-0.6, 0.4, 1.4]) { box(0.6, 0.12, 0.6, M.leather, 2.05, 0.86, z, inner, 0.05); const b = box(0.08, 0.4, 0.58, M.leather, 2.33, 1.12, z, inner, 0.04); b.rotation.z = -0.12; for (const a of [-0.2, 0.2]) for (const q of [-0.2, 0.2]) cyl(0.022, 0.022, 0.82, M.frame, 2.05 + a, 0.41, z + q, inner, 6); ring(0.27, 0.014, M.frame, 2.05, 0.28, z).rotation.x = Math.PI / 2; shade(1.1, 1.1, 2.05, z, 0.036); solid(2.05, z, 0.27, 0.27); }
  for (const z of [-0.6, 0.4, 1.4]) { cyl(0.012, 0.012, 1.1, M.black, 0.6, 4.05, z, inner, 6); put(new THREE.CylinderGeometry(0.07, 0.3, 0.3, 20, 1, true), std(0x2a2d31, 0.5, { side: THREE.DoubleSide }), 0.6, 3.38, z); ball(0.1, M.glow, 0.6, 3.29, z); }

  // ---------- bedroom: headboard on the west wall, looking out over the sea ----------
  const BED = { x: -10.4, z: -3.4 };
  rug(5.4, 5.6, M.rugBlue, -8.9, -3.4); shade(6, 5, BED.x + 0.2, BED.z, 0.062);
  box(4.6, 0.36, 3.5, M.oak, BED.x, 0.32, BED.z, inner, 0.05); box(4.4, 0.34, 3.3, M.sheet, BED.x, 0.66, BED.z, inner, 0.13);
  for (const a of [-8.4, -12.3]) for (const s of [-1.5, 1.5]) box(0.14, 0.2, 0.14, M.oakDark, a, 0.1, BED.z + s);
  box(0.24, 1.75, 4, M.charcoal, -12.68, 0.98, BED.z, inner, 0.08); for (let i = -2; i < 3; i++) box(0.1, 1.05, 0.72, M.charcoal, -12.52, 1.28, BED.z + i * 0.77, inner, 0.05);
  put(geo.drape(3, 3.56, 0.5, { l: 0, r: 1, f: 1, b: 1 }, 0.03), M.blanket, BED.x + 0.84, 0.9, BED.z);
  box(0.6, 0.18, 3.5, M.sheet, BED.x - 0.66, 0.91, BED.z, inner, 0.08); put(geo.drape(0.9, 3.7, 0.4, { l: 0, r: 0, f: 1, b: 1 }, 0.012), M.cushion, -8.75, 1, BED.z);
  for (const s of [-1, 1]) {
    pillow(0.85, 0.34, 1.4, M.sheet, -11.85, 0.95, BED.z + s * 0.82).rotation.z = -0.12;
    const nz = BED.z + s * 2.5;
    box(0.8, 0.62, 0.8, M.oak, -12.4, 0.42, nz, inner, 0.03); box(0.02, 0.24, 0.7, M.oakDark, -11.99, 0.52, nz); ball(0.03, M.brass, -11.96, 0.52, nz); for (const a of [-0.3, 0.3]) for (const b of [-0.3, 0.3]) box(0.05, 0.12, 0.05, M.oakDark, -12.4 + a, 0.06, nz + b);
    tableLamp(-12.45, 0.73, nz); glowOn(2.6, -12.83, 1.45, nz, Math.PI / 2); shade(1.5, 1.5, -12.3, nz, 0.034); solid(-12.4, nz, 0.4, 0.4);
  }
  books(-12.2, 0.73, BED.z + 2.3, 2); box(0.13, 0.17, 0.26, M.black, -12.15, 0.815, BED.z - 2.3, inner, 0.03); // alarm clock
  solid(BED.x, BED.z, 2.3, 1.75);
  shoe(-7.75, -1.4, M.towel, 1.5); shoe(-7.7, -1.05, M.towel, 1.75); // slippers
  framed(2, 1.3, 1.7, -8.5, 2.5, 0.31, Math.PI); framed(0, 0.75, 1, -6.9, 2.7, 0.31, Math.PI);
  box(2.6, 0.75, 0.7, M.oak, -8.2, 0.47, -0.05, inner, 0.03); for (let i = 0; i < 3; i++) { box(0.82, 0.62, 0.02, M.white, -9.05 + i * 0.86, 0.47, -0.41); ball(0.03, M.brass, -9.05 + i * 0.86, 0.6, -0.43); } solid(-8.2, -0.05, 1.3, 0.4); shade(3.4, 1.8, -8.2, -0.2, 0.034);
  ball(0.17, M.cushion, -7.4, 1.02, -0.05); box(0.5, 0.18, 0.4, M.red, -8.6, 0.94, -0.05, inner, 0.05); // basketball, folded shirt
  box(0.7, 0.75, 0.7, M.rug, -5, 0.38, -0.2, inner, 0.12); pillow(0.6, 0.35, 0.6, M.denim, -5, 0.78, -0.2); solid(-5, -0.2, 0.35, 0.35); // laundry basket
  plant(-11.95, -6.5, 0.9);

  // ---------- garage ----------
  box(4, 0.1, 0.95, M.oak, 16, 1.15, -0.35, inner, 0.02); for (const a of [-1.85, 1.85]) for (const b of [-0.35, 0.35]) box(0.12, 1.1, 0.12, M.frame, 16 + a, 0.55, -0.35 + b); box(3.7, 0.06, 0.8, M.oakDark, 16, 0.35, -0.35);
  box(4, 1.4, 0.06, M.oakDark, 16, 2.4, -0.8);
  for (let i = 0; i < 6; i++) { const x = 14.5 + i * 0.6; box(0.06, 0.45 + (i % 3) * 0.12, 0.05, i % 2 ? M.metal : M.oak, x, 2.4, -0.72); box(i % 3 ? 0.1 : 0.32, 0.12, 0.07, i % 2 ? M.red : M.metal, x, 2.7 + (i % 3) * 0.05, -0.72, inner, 0.02); }
  box(0.9, 0.42, 0.45, M.red, 15, 1.41, -0.35, inner, 0.04); box(0.4, 0.05, 0.06, M.black, 15, 1.68, -0.35); for (let i = 0; i < 3; i++) cyl(0.14, 0.14, 0.32, [M.blue, M.yellow, M.white][i], 16.4 + i * 0.42, 1.36, -0.4); box(0.8, 0.55, 0.6, tex(M.oak.map, 1, 0xc79a63, 0.9), 16.9, 0.65, -0.35);
  for (let i = 0; i < 3; i++) ring(0.4, 0.17, M.black, 20.9, 0.2 + i * 0.33, 0.1).rotation.x = Math.PI / 2;
  shade(5, 2, 16, -0.3, 0.034); shade(1.8, 1.8, 20.9, 0.1, 0.034); solid(16, -0.35, 2, 0.45); solid(20.9, 0.1, 0.55, 0.55);
  { const s = new THREE.SphereGeometry(1, 20, 12); s.scale(0.36, 1.6, 0.06); put(s, M.yellow, 21.6, 1.62, 2.2).rotation.set(0, Math.PI / 2, 0.12); const t = new THREE.SphereGeometry(1, 16, 10); t.scale(0.1, 1.55, 0.075); put(t, M.red, 21.6, 1.62, 2.2).rotation.set(0, Math.PI / 2, 0.12); solid(21.6, 2.2, 0.15, 0.4); } // surfboard

  // ---------- suit room ----------
  const label = (text, sub) => canvasTex(THREE, 256, 64, (c) => {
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
    const parts = []; rig.root.traverseVisible(m => { if (m.isMesh) { m.castShadow = false; parts.push(m); } });
    const meshes = bake(parts, rig.root, false).map(m => [m, m.material]);
    cyl(0.72, 0.8, 0.18, M.white, x, 0.09, z, inner, 28); shade(2.3, 2.3, x, z, 0.034);
    const r = ring(0.74, 0.03, new THREE.MeshBasicMaterial({ color: 0x5ef2ff }), x, 0.19, z, live); r.rotation.x = Math.PI / 2;
    const sign = pic(1.6, 0.4, new THREE.MeshBasicMaterial({ map: label(o.name) }), x, 3.2, north ? 7.3 : 0.7, north ? Math.PI : 0, live);
    solid(x, z, 0.5, 0.5);
    return { o, x, z, rig: rig.root, sign, ring: r, meshes, open: true };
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

  // ---------- upstairs: the den ----------
  const U = UP;
  rug(5, 4.2, M.rug, -8.6, -3.6, U, den); shade(3.8, 2.4, -9.6, -2, U + 0.062, den);
  // two armchairs looking out to sea
  for (const [x, ry] of [[-10.1, 0.25], [-7.2, -0.25]]) {
    const c = new THREE.Group(); c.position.set(x, U, -3.4); c.rotation.y = ry; den.add(c);
    const add = (q, m, a, y, b) => { const o = new THREE.Mesh(q, m); o.position.set(a, y, b); o.receiveShadow = true; c.add(o); still.get(den).push(o); return o; };
    add(geo.box(1.5, 0.35, 1.45, 0.1), M.cushion, 0, 0.42, 0); add(geo.box(1.05, 0.25, 1.1, 0.11), M.cushion, 0, 0.68, -0.1); add(geo.box(1.4, 1.05, 0.36, 0.15), M.cushion, 0, 1, 0.62).rotation.x = 0.16;
    for (const s of [-0.65, 0.65]) add(geo.box(0.3, 0.6, 1.4, 0.12), M.cushion, s, 0.66, 0); add(geo.pillow(0.7, 0.28, 0.6), M.cream, 0, 0.98, 0.32).rotation.x = -1.1;
    for (const a of [-0.6, 0.6]) for (const b of [-0.55, 0.55]) add(new THREE.CylinderGeometry(0.04, 0.03, 0.26, 8), M.oakDark, a, 0.13, b);
    solid(x, -3.4, 0.75, 0.75, U); shade(2.4, 2.4, x, -3.4, U + 0.064, den);
  }
  cyl(0.42, 0.42, 0.06, M.oak, -8.65, U + 0.62, -3.6, den, 28); cyl(0.05, 0.05, 0.6, M.frame, -8.65, U + 0.3, -3.6, den); cyl(0.26, 0.28, 0.04, M.frame, -8.65, U + 0.07, -3.6, den); solid(-8.65, -3.6, 0.35, 0.35, U); mug(-8.55, U + 0.65, -3.5, M.white, den); books(-8.8, U + 0.65, -3.75, 2, den);
  // bookcase on the west wall
  box(0.7, 2.7, 4.2, M.oakDark, -12.32, U + 1.36, 1.6, den); for (let r = 0; r < 4; r++) { box(0.06, 0.58, 4, M.black, -11.985, U + 0.42 + r * 0.65, 1.6, den); }
  { const cols = [M.red, M.blue, M.cream, M.green, M.yellow, M.leather, M.denim]; let n = 0; for (let r = 0; r < 4; r++) { let z = -0.35; while (z < 3.5) { const w = 0.07 + ((n * 37) % 5) * 0.018, h = 0.36 + ((n * 53) % 7) * 0.025; if (n % 9 < 7) box(0.3, h, w - 0.008, cols[(n * 5 + r) % 7], -11.95, U + 0.13 + r * 0.65 + h / 2, z, den); z += w; n++; } } }
  solid(-12.3, 1.6, 0.6, 2.1, U); shade(2, 5.4, -12, 1.6, U + 0.034, den);
  // desk under the window with a computer
  box(3.4, 0.09, 1.1, M.oak, -7, U + 1.08, 3.75, den, 0.02); for (const a of [-1.6, 1.6]) box(0.1, 1.05, 0.95, M.frame, -7 + a, U + 0.53, 3.75, den);
  box(1.45, 0.85, 0.06, M.black, -7, U + 1.75, 4.02, den, 0.03); box(0.1, 0.4, 0.08, M.frame, -7, U + 1.3, 4.05, den); box(0.5, 0.03, 0.3, M.frame, -7, U + 1.14, 4, den);
  pic(1.36, 0.76, new THREE.MeshBasicMaterial({ map: PICS[2].map }), -7, U + 1.75, 3.985, Math.PI, den); box(0.95, 0.04, 0.3, M.white, -7, U + 1.15, 3.55, den, 0.015); box(0.13, 0.05, 0.2, M.white, -6.25, U + 1.15, 3.55, den, 0.02); tableLamp(-8.35, U + 1.13, 3.9, den); mug(-5.8, U + 1.13, 3.7, M.red, den); books(-5.65, U + 1.13, 4, 3, den);
  solid(-7, 3.75, 1.75, 0.6, U); shade(4.6, 2.2, -7, 3.7, U + 0.034, den);
  box(0.85, 0.14, 0.85, M.charcoal, -7, U + 0.72, 2.7, den, 0.06); box(0.8, 0.95, 0.13, M.charcoal, -7, U + 1.32, 2.28, den, 0.06).rotation.x = -0.1; cyl(0.05, 0.05, 0.6, M.metal, -7, U + 0.36, 2.7, den, 8); for (let i = 0; i < 5; i++) { const a = i * 1.257; const b = box(0.42, 0.05, 0.07, M.black, -7 + Math.cos(a) * 0.2, U + 0.1, 2.7 + Math.sin(a) * 0.2, den); b.rotation.y = -a; } solid(-7, 2.6, 0.45, 0.45, U);
  // telescope by the sea window, beanbag, guitar, plant, pictures
  for (let i = 0; i < 3; i++) { const a = i * 2.09 + 0.5, l = cyl(0.03, 0.03, 1.6, M.oakDark, -11.6 + Math.cos(a) * 0.3, U + 0.76, -6 + Math.sin(a) * 0.3, den, 8); l.rotation.set(Math.sin(a) * -0.38, 0, Math.cos(a) * 0.38); }
  { const t = cyl(0.11, 0.14, 1.4, M.white, -11.6, U + 1.68, -6.1, den); t.rotation.x = -Math.PI / 2 + 0.35; const e = cyl(0.06, 0.06, 0.4, M.black, -11.6, U + 1.39, -5.3, den); e.rotation.x = -Math.PI / 2 + 0.35; solid(-11.6, -6, 0.4, 0.4, U); }
  { const b = pillow(1.7, 1.15, 1.7, M.denim, -2.2, U + 0.5, 2.9, den); b.scale.set(1, 1, 1); solid(-2.2, 2.9, 0.75, 0.75, U); shade(2.6, 2.6, -2.2, 2.9, U + 0.034, den); }
  { const gx = -0.2, gz = 4.05; for (const [r, y] of [[0.42, 0.5], [0.32, 1.05]]) { const q = cyl(r, r, 0.16, M.cushion, gx, U + y, gz, den, 24); q.rotation.x = Math.PI / 2 - 0.14; } cyl(0.13, 0.13, 0.17, M.black, gx, U + 0.72, gz - 0.02, den).rotation.x = Math.PI / 2 - 0.14; box(0.13, 1.2, 0.07, M.oakDark, gx, U + 1.85, gz + 0.14, den).rotation.x = 0.14; box(0.2, 0.32, 0.06, M.oakDark, gx, U + 2.55, gz + 0.25, den).rotation.x = 0.14; solid(gx, gz, 0.4, 0.25, U); }
  plant(0.7, -3.4, 1, U, den); framed(1, 1.1, 1.45, 1.41, U + 1.8, 3.4, -Math.PI / 2, den); framed(0, 1.5, 1.2, -2.6, U + 2, 4.37, Math.PI, den);
  for (const [x, z] of [[-10.5, 0], [-6.5, 0], [-2.5, 0], [-10.5, -4.5], [-6.5, -4.5]]) spotLamp(x, z, 8.4, den);
  glowOn(2.4, -12.62, U + 1.6, -3.4, Math.PI / 2, den); cyl(0.2, 0.24, 0.04, M.brass, -12.2, U + 0.02, -3.4, den); cyl(0.025, 0.025, 2, M.brass, -12.2, U + 1, -3.4, den, 8); cyl(0.2, 0.32, 0.42, M.glow, -12.2, U + 2.1, -3.4, den); solid(-12.2, -3.4, 0.25, 0.25, U);
  // roof terrace: table, chairs, plants
  cyl(0.75, 0.75, 0.07, M.oak, 8, U + 1, -3, g, 28); cyl(0.06, 0.06, 1, M.frame, 8, U + 0.5, -3, g); cyl(0.4, 0.42, 0.05, M.frame, 8, U + 0.04, -3, g); solid(8, -3, 0.6, 0.6, U);
  for (const s of [-1, 1]) { box(0.75, 0.1, 0.75, M.cream, 8 + s * 1.45, U + 0.62, -3, g, 0.05); box(0.1, 0.8, 0.75, M.oak, 8 + s * 1.82, U + 1, -3, g, 0.03); for (const a of [-0.3, 0.3]) for (const b of [-0.3, 0.3]) box(0.06, 0.6, 0.06, M.frame, 8 + s * 1.45 + a, U + 0.3, -3 + b, g); solid(8 + s * 1.5, -3, 0.42, 0.4, U); }
  for (const [x, z] of [[12.7, -7.6], [12.7, 6.8]]) { box(0.8, 0.7, 0.8, M.pot, x, U + 0.35, z, g, 0.05); plantTop(x, U + 0.65, z, 1, g); solid(x, z, 0.45, 0.45, U); }

  // ---------- doors ----------
  // oak front doors with a strip of glass and a long handle
  const slide = [-1, 1].map(s => {
    const d = new THREE.Group(); d.position.set(2 + s * 0.75, 0, 7.5); g.add(d);
    const list = [box(1.05, DOOR_H, 0.1, M.oak, s * 0.22, DOOR_H / 2, 0, d), box(0.12, DOOR_H, 0.1, M.oak, -s * 0.69, DOOR_H / 2, 0, d), box(0.33, DOOR_H, 0.03, M.glass, -s * 0.47, DOOR_H / 2, 0, d)];
    for (const q of [0.85, 1.7, 2.55]) list.push(box(1.05, 0.02, 0.11, M.oakDark, s * 0.22, q, 0, d));
    for (const f of [-1, 1]) list.push(box(0.05, 1.5, 0.05, M.metal, -s * 0.24, 1.7, f * 0.13, d, 0.02));
    bake(list, d).forEach(m => { m.castShadow = !m.material.transparent; });
    return { d, s };
  });
  const gd = new THREE.Mesh(new THREE.BoxGeometry(6, DOOR_H, 0.12), std(0xffffff, 0.5, { map: canvasTex(THREE, 256, 128, (c) => { c.fillStyle = '#d9dcdd'; c.fillRect(0, 0, 256, 128); for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { c.fillStyle = '#b9bec1'; c.fillRect(x * 64 + 5, y * 32 + 4, 54, 24); c.fillStyle = '#e6e8e9'; c.fillRect(x * 64 + 7, y * 32 + 7, 52, 21); } }) }));
  gd.geometry.translate(0, -DOOR_H / 2, 0); gd.position.set(17.5, DOOR_H, 7.5); gd.castShadow = true; g.add(gd);

  for (const [layer, list] of still) bake(list, layer);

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

  // ---------- where is he? ----------
  const inWell = (x, z) => x > HOLE.x0 && x < HOLE.x1 && z < HOLE.z1;
  let lastFeet = 0, wasIn = false; // (falling onto the roof must not count as being inside)
  function inside(p) {
    const x = p.x - HOUSE.x, z = p.z - HOUSE.z, feet = p.y - 1.5;
    if (feet >= 4.3) return feet < 8.2 && x > DEN.x0 && x < DEN.x1 && z > DEN.z0 && z < DEN.z1;
    if (feet > 2.6 && !inWell(x, z) && !(wasIn && z < HOLE.z1 + 0.3)) return false;
    return z < 7.5 && ((x > -13 && x < 13 && z > -7.5) || (x >= 13 && x < 22 && z > -1));
  }
  // the floor under him: ground, stairs or upstairs
  function floorBelow(x, z, feet) {
    let y = 0;
    if (z < HOLE.z1 && x > HOLE.x0 && x < STAIR.x1) { const r = rampY(x); if (r <= feet + 0.9) y = r; }
    if (feet >= UP - 0.9 && x < DEN.x1 && !inWell(x, z)) y = UP;
    return y;
  }
  const groundAt = (p) => floorBelow(p.x - HOUSE.x, p.z - HOUSE.z, p.y - 1.5);

  // ---------- what the game needs ----------
  const lamps = (list) => list.map(([x, y, z]) => new THREE.Vector3(X(x), y, Z(z)));
  const downLights = lamps([[4.5, 3.9, 0], [-8.5, 3.9, -3.5], [-8.5, 3.9, 4]]), upLights = lamps([[-9.5, 7.8, -2.5], [-3, 7.8, 0], [-7, 7.8, 2]]);
  let doorK = 0, garageK = 0, fridgeK = 0, fridgeT = 0;
  return {
    x: X(2), z: Z(9), camBlockers, suits, showSuits, inside, groundAt,
    garage: { x: X(17.5), z: Z(3.4) },
    upstairs: (p) => p.y - 1.5 > 3,
    lightsFor: (up) => (up ? upLights : downLights),
    bed: { x: X(-10.9), y: 1.24, z: Z(BED.z), outX: X(-7.4), outZ: Z(BED.z) },
    // things to USE: stand close and press the button
    spots: [
      { id: 'bed', label: 'SLEEP', x: X(-8.2), z: Z(BED.z), r: 2.4 },
      { id: 'tv', label: 'TV', x: X(9), z: Z(-2.6), r: 3.4 },
      { id: 'fridge', label: 'SNACK', x: X(-2.1), z: Z(1.75), r: 1.5 },
      ...suits.map(s => ({ id: 'suit', suit: s.o, label: 'WEAR', x: X(s.x), z: Z(s.z), r: 1.75 })),
    ],
    // landing fast on the top roof: catch him before he falls through it
    catchOnRoof(p) {
      const x = p.x - HOUSE.x, z = p.z - HOUSE.z;
      if (lastFeet >= 8.7 && p.y - 1.5 < 8.72 && x > DEN.x0 - 0.8 && x < DEN.x1 + 1 && z > DEN.z0 - 1 && z < DEN.z1 + 0.6) p.y = 8.72 + 1.5;
    },
    // walls, ceilings, stairs and floors while he's in the house; returns onGround
    walk(p, vel, grounded) {
      const r = 0.5;
      for (const [x0, x1, z0, z1, y0, y1] of walls) {
        const feet = p.y - 1.5;
        if (feet + 0.3 >= y1 || feet + 2.3 <= y0) continue;
        const dx = p.x - X((x0 + x1) / 2), dz = p.z - Z((z0 + z1) / 2), ox = (x1 - x0) / 2 + r - Math.abs(dx), oz = (z1 - z0) / 2 + r - Math.abs(dz);
        if (ox <= 0 || oz <= 0) continue;
        if (ox < oz) { p.x += ox * Math.sign(dx || 1); if (vel.x * dx < 0) vel.x = 0; } else { p.z += oz * Math.sign(dz || 1); if (vel.z * dz < 0) vel.z = 0; }
      }
      const x = p.x - HOUSE.x, z = p.z - HOUSE.z;
      let feet = p.y - 1.5;
      const top = (feet >= 4.3 || inWell(x, z) ? UP + UP_H : H) - 2.5;
      if (feet > top) { feet = top; if (vel.y > 0) vel.y = 0; }
      const y = floorBelow(x, z, feet);
      const on = feet <= y + 0.001 || (grounded && vel.y <= 0 && feet - y < 0.6); // walks down the stairs without hopping
      if (on) { feet = y; vel.y = 0; }
      p.y = feet + 1.5;
      return on;
    },
    // close to the outside walls: no wall-running up the house
    atWalls(p) { const x = p.x - HOUSE.x, z = p.z - HOUSE.z; return p.y < 10 && x > -15 && x < 24 && z > -10 && z < 10; },
    inPool(p) { const x = p.x - HOUSE.x, z = p.z - HOUSE.z; return p.y < 2.2 && x > POOL.x0 && x < POOL.x1 && z > POOL.z0 && z < POOL.z1; },
    poolY: POOL.water,
    // keep him from walking through the furniture
    pushOut(p, r) {
      const feet = p.y - 1.5;
      for (const s of solids) {
        if (feet < s.y - 0.5 || feet > s.y + 1.1) continue;
        const dx = p.x - s.x, dz = p.z - s.z, ox = s.hw + r - Math.abs(dx), oz = s.hd + r - Math.abs(dz);
        if (ox <= 0 || oz <= 0) continue;
        if (ox < oz) p.x += ox * Math.sign(dx || 1); else p.z += oz * Math.sign(dz || 1);
      }
    },
    nextChannel() { channel = (channel + 1) % 4; tvT = 0; return channel; },
    openFridge() { fridgeT = 1.6; },
    update(dt, t, hero, carPos, cam) {
      wasIn = inside(hero); lastFeet = hero.y - 1.5;
      const d = Math.hypot(hero.x - X(2), hero.z - Z(0));
      inner.visible = den.visible = d < 60;
      if (d > 140) return;
      // display suits: only near their room, and never right in front of the camera
      for (const s of suits) s.rig.visible = Math.hypot(hero.x - X(-8.5), hero.z - Z(4)) < 16 && hero.y < 4.5 && Math.hypot(cam.x - X(s.x), cam.z - Z(s.z)) > 1.9;
      ripples.offset.set(Math.sin(t * 0.3) * 0.08, t * 0.03);
      light[0].offset.set(t * 0.035, Math.sin(t * 0.5) * 0.06); light[1].offset.set(-t * 0.028, t * 0.02);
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
