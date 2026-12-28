// Under the sea: a sandy floor that slopes down from the beach, coral reefs,
// rocks, swaying seaweed and groups of fish that dart away from the hero.
// Everything is made in code and drawn as instances (one draw per kind).
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const SEA_Y = 0.32;      // water surface
const DEEP = 14, SLOPE = 80;    // how deep it gets, and how far out that is
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];

// height of the sea floor (0 on land)
export function seaFloorY(x, z, shoreZ) {
  const d = shoreZ - z;
  if (d <= 0) return 0;
  const k = Math.min(1, d / SLOPE);
  const bumps = Math.sin(x * 0.09 + 1.3) * Math.cos(z * 0.11) * 0.7 + Math.sin(x * 0.23 + z * 0.17) * 0.3;
  return -DEEP * k * k * (3 - 2 * k) + bumps * Math.min(1, d / 40);
}

export function createSea(THREE, scene, { SHORE_Z, PIER_X, sandTex, minZ }) {
  const floorY = (x, z) => seaFloorY(x, z, SHORE_Z);
  const root = new THREE.Group();
  scene.add(root);
  const time = { value: 0 };

  // ---- sea floor, with moving light ripples (only lit while you're under) ----
  const cc = document.createElement('canvas'); cc.width = cc.height = 128;
  const cx = cc.getContext('2d'), img = cx.createImageData(128, 128);
  const pts = Array.from({ length: 22 }, () => [rand(0, 128), rand(0, 128)]);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    let a = 1e9, b = 1e9; // light gathers along the lines between cells
    for (const [px, py] of pts) {
      let dx = Math.abs(x - px), dy = Math.abs(y - py);
      dx = Math.min(dx, 128 - dx); dy = Math.min(dy, 128 - dy);
      const d = Math.hypot(dx, dy);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    const v = Math.pow(Math.max(0, 1 - (b - a) / 9), 3) * 255, i = (y * 128 + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  cx.putImageData(img, 0, 0);
  const caustics = new THREE.CanvasTexture(cc);
  caustics.wrapS = caustics.wrapT = THREE.RepeatWrapping;
  const W = 1520, L = 330, geo = new THREE.PlaneGeometry(W, L, 150, 66);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0, SHORE_Z - L / 2);
  const gp = geo.attributes.position, guv = geo.attributes.uv;
  for (let i = 0; i < gp.count; i++) {
    gp.setY(i, floorY(gp.getX(i), gp.getZ(i)));
    guv.setXY(i, gp.getX(i) / 8, gp.getZ(i) / 8);
  }
  geo.computeVertexNormals();
  const bedTex = sandTex.clone(); bedTex.repeat.set(1, 1); bedTex.needsUpdate = true;
  caustics.repeat.set(1.1, 1.1);
  const bedMat = new THREE.MeshStandardMaterial({ map: bedTex, roughness: 1, emissiveMap: caustics, emissive: 0x9fe8df, emissiveIntensity: 0 });
  const bed = new THREE.Mesh(geo, bedMat);
  bed.receiveShadow = true;
  scene.add(bed); // always there: it is also the ground under the shallow water

  // ---- helpers ----
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3();
  const C = new THREE.Color();
  function instances(geom, mat, spots) {
    const m = new THREE.InstancedMesh(geom, mat, spots.length);
    spots.forEach((s, i) => {
      Q.setFromEuler(E.set(s.tilt || 0, s.rot, 0));
      m.setMatrixAt(i, M.compose(P.set(s.x, s.y, s.z), Q, S.set(s.s * (s.wide || 1), s.s, s.s * (s.wide || 1))));
      if (s.col !== undefined) m.setColorAt(i, C.setHex(s.col));
    });
    m.frustumCulled = false;
    root.add(m);
    return m;
  }
  const lump = (g, amt, f) => { // push points in and out so shapes aren't perfect balls
    g.deleteAttribute('uv'); g.deleteAttribute('normal');
    g = mergeVertices(g, 1e-3); // shared corners = smooth shading
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = 1 + amt * Math.sin(x * f + 1) * Math.sin(y * f + 2) * Math.sin(z * f + 3);
      p.setXYZ(i, x * k, y * k, z * k);
    }
    g.computeVertexNormals();
    return g;
  };

  // ---- reefs ----
  const reefs = [[14, -412], [-38, -430], [60, -440], [-90, -410], [95, -418], [165, -428], [-150, -440], [0, -470], [-60, -500], [70, -510], [220, -415], [-220, -425], [150, -490], [-140, -520], [30, -545]];
  const around = (r) => { const a = rand(0, 6.28), d = Math.sqrt(Math.random()) * r; return [Math.cos(a) * d, Math.sin(a) * d]; };
  const spots = (perReef, r, fn) => {
    const out = [];
    for (const [rx, rz] of reefs) for (let i = 0; i < perReef; i++) {
      const [dx, dz] = around(r), x = rx + dx, z = rz + dz;
      if (Math.abs(x - PIER_X) < 5 && z > -485) continue;
      out.push({ x, z, y: floorY(x, z), rot: rand(0, 6.28), ...fn() });
    }
    return out;
  };
  const CORAL = [0xe0574a, 0xe08838, 0xd04c88, 0x9258d8, 0xd9b045, 0x3cb0a2];
  const coralMat = new THREE.MeshStandardMaterial({ roughness: 0.75 });
  instances(lump(new THREE.IcosahedronGeometry(1, 3), 0.55, 2.3), new THREE.MeshStandardMaterial({ roughness: 1 }),
    spots(7, 11, () => ({ s: rand(0.5, 2), wide: rand(1, 1.5), col: pick([0x8a8478, 0x77726a, 0x9c9482]) })));
  instances(lump(new THREE.IcosahedronGeometry(0.8, 4), 0.28, 13), coralMat,
    spots(5, 9, () => ({ s: rand(0.5, 1.3), col: pick(CORAL) }))); // brain coral
  // branching coral
  const twigs = [];
  (function grow(base, dir, len, rad, depth) {
    const g = new THREE.CylinderGeometry(rad * 0.65, rad, len, 6);
    g.translate(0, len / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    g.translate(base.x, base.y, base.z);
    twigs.push(g);
    if (!depth) return;
    const tip = base.clone().addScaledVector(dir, len * 0.95);
    for (let i = 0; i < 3; i++) {
      const a = i * 2.09 + depth, d = dir.clone().add(new THREE.Vector3(Math.cos(a) * 0.75, 0.25, Math.sin(a) * 0.75)).normalize();
      grow(tip, d, len * 0.72, rad * 0.65, depth - 1);
    }
  })(new THREE.Vector3(0, -0.1, 0), new THREE.Vector3(0, 1, 0), 0.6, 0.13, 3);
  instances(mergeGeometries(twigs), coralMat, spots(9, 10, () => ({ s: rand(0.7, 1.7), tilt: rand(-0.2, 0.2), col: pick(CORAL) })));
  // table coral: a wide plate on a short stalk
  const plate = lump(new THREE.CylinderGeometry(1.1, 0.8, 0.14, 18, 2), 0.25, 4); plate.translate(0, 0.75, 0);
  const stalk = new THREE.CylinderGeometry(0.14, 0.26, 0.8, 7); stalk.translate(0, 0.35, 0); stalk.deleteAttribute('uv');
  instances(mergeGeometries([plate, stalk]), coralMat, spots(3, 9, () => ({ s: rand(0.5, 1.05), tilt: rand(-0.15, 0.15), col: pick([0xb5523f, 0xa8683a, 0x8f4a78, 0x6f5a9a, 0x3f8f86]) })));

  // things that bend with the water (moved on the graphics chip)
  const bend = (mat, code) => {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uT = time;
      sh.vertexShader = 'uniform float uT;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${code}`);
    };
    mat.customProgramCacheKey = () => code;
    return mat;
  };
  // seaweed
  const blade = new THREE.PlaneGeometry(0.26, 1, 1, 8); blade.translate(0, 0.5, 0);
  const bp = blade.attributes.position;
  for (let i = 0; i < bp.count; i++) { const y = bp.getY(i); bp.setX(i, bp.getX(i) * (1.05 - y * 0.85) + Math.sin(y * 9) * 0.05); }
  const blade2 = blade.clone(); blade2.rotateY(1.4);
  instances(mergeGeometries([blade, blade2]), bend(new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide }),
    `float ph = instanceMatrix[3].x * 0.6 + instanceMatrix[3].z * 0.4;
     transformed.x += sin(uT * 1.2 + ph + position.y * 2.5) * 0.16 * position.y;
     transformed.z += cos(uT * 0.9 + ph) * 0.12 * position.y;`),
    spots(26, 13, () => ({ s: rand(1.2, 4), wide: 0.5, col: pick([0x3f8f4a, 0x5aa83c, 0x2f7a55, 0x8a9a35]) })));

  // ---- fish ----
  const body = new THREE.SphereGeometry(0.5, 14, 10); body.scale(0.36, 0.62, 1);
  const tail = new THREE.ConeGeometry(0.3, 0.42, 4); tail.scale(0.2, 1, 1.1); tail.rotateX(Math.PI / 2); tail.translate(0, 0, -0.62);
  const fin = new THREE.ConeGeometry(0.2, 0.34, 4); fin.scale(0.2, 1, 1.4); fin.translate(0, 0.38, -0.05);
  const eyes = [-1, 1].map(s => { const g = new THREE.SphereGeometry(0.06, 6, 5); g.translate(s * 0.135, 0.07, 0.31); return g; });
  const paint = (g, fn) => {
    const p = g.attributes.position, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const v = fn(p.getX(i), p.getY(i), p.getZ(i)); c.set(v, i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    return g;
  };
  const fishGeo = mergeGeometries([
    paint(body, (x, y, z) => (Math.abs(z - 0.16) < 0.06 || Math.abs(z + 0.2) < 0.06 ? [1.5, 1.5, 1.5] : y < -0.15 ? [1.2, 1.2, 1.2] : [0.85, 0.85, 0.85])),
    paint(tail, () => [1, 1, 1]), paint(fin, () => [0.8, 0.8, 0.8]), ...eyes.map(e => paint(e, () => [0.01, 0.01, 0.01])),
  ]);
  const fishMat = bend(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 }),
    'transformed.x += sin(uT * 9.0 + instanceMatrix[3].x * 2.0 + position.z * 3.0) * 0.10 * (0.4 - position.z);');
  const KINDS = [[0xff7a1a, 0.55], [0x2f7bff, 0.5], [0xffd21f, 0.45], [0xff4f7a, 0.5], [0x36d1c0, 0.4], [0xa06bff, 0.6]];
  const schools = reefs.slice(0, 11).map(([x, z], i) => {
    const [col, size] = KINDS[i % KINDS.length];
    return {
      x, z, ang: rand(0, 6), r: rand(5, 9), c: new THREE.Vector3(),
      fish: Array.from({ length: 13 }, () => ({
        size: size * rand(0.8, 1.25), col, off: new THREE.Vector3(rand(-2.2, 2.2), rand(-1, 1), rand(-2.2, 2.2)),
        p: new THREE.Vector3(x + rand(-3, 3), floorY(x, z) + 2.5, z + rand(-3, 3)), v: new THREE.Vector3(0.1, 0, 0.1),
      })),
    };
  });
  const all = schools.flatMap(s => s.fish);
  const fishMesh = instances(fishGeo, fishMat, all.map(f => ({ x: f.p.x, y: f.p.y, z: f.p.z, rot: 0, s: f.size, col: f.col })));
  const _d = new THREE.Vector3();
  function updateFish(dt, hero) {
    let i = 0;
    for (const s of schools) {
      s.ang += dt * 1.3 / s.r;
      s.c.set(s.x + Math.cos(s.ang) * s.r, 0, s.z + Math.sin(s.ang) * s.r);
      s.c.y = Math.min(-1.8, floorY(s.c.x, s.c.z) + 2.8 + Math.sin(s.ang * 2) * 0.8);
      for (const f of s.fish) {
        _d.copy(s.c).add(f.off).sub(f.p);
        const far = _d.length();
        f.v.addScaledVector(_d.multiplyScalar(1 / Math.max(far, 1)), dt * 3);
        _d.copy(f.p).sub(hero); _d.y += 1.2; // his body is a bit below hero.position
        const near = _d.length();
        if (near < 4.5) f.v.addScaledVector(_d.multiplyScalar(1 / Math.max(near, 0.3)), dt * 34); // dart away
        const max = near < 7 ? 7 : far > 5 ? 3 : 1.7, sp = f.v.length();
        if (sp > max) f.v.multiplyScalar(1 + (max / sp - 1) * Math.min(1, dt * 4));
        f.p.addScaledVector(f.v, dt);
        const low = floorY(f.p.x, f.p.z) + 0.6;
        if (f.p.y < low) { f.p.y = low; f.v.y = Math.abs(f.v.y) * 0.5; }
        if (f.p.y > -0.7) { f.p.y = -0.7; f.v.y = -Math.abs(f.v.y) * 0.5; }
        Q.setFromEuler(E.set(-Math.atan2(f.v.y, Math.hypot(f.v.x, f.v.z)) * 0.7, Math.atan2(f.v.x, f.v.z), 0, 'YXZ'));
        fishMesh.setMatrixAt(i++, M.compose(f.p, Q, S.setScalar(f.size)));
      }
    }
    E.order = 'XYZ';
    fishMesh.instanceMatrix.needsUpdate = true;
  }

  return {
    floorY,
    fish: all,
    update(dt, t, hero, under) {
      root.visible = hero.z < SHORE_Z + 30; // not drawn from the city
      bedMat.emissiveIntensity = under ? 0.55 : 0;
      if (!root.visible) return;
      time.value = t;
      caustics.offset.set(Math.sin(t * 0.25) * 0.15 + t * 0.02, t * 0.03);
      updateFish(dt, hero);
    },
  };
}
