// Building blocks for Carl's house (house.js): real materials, soft shapes
// (pillows, blankets), soft shadows, plants, and "baking" many small meshes
// into a few big ones so all the detail stays quick to draw.
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export function canvasTex(THREE, w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

export function makeKit(THREE, envTex) {
  const loader = new THREE.TextureLoader();
  const photo = (name) => { const t = loader.load(`/textures/${name}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const T = {};
  const tx = (n) => T[n] || (T[n] = photo(n));
  // woven cloth: also used as a bump map so sofas and blankets catch the light
  const weave = canvasTex(THREE, 128, 128, (c) => {
    c.fillStyle = '#d8d8d8'; c.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { const v = ((x + y) % 2 ? 205 : 238) + Math.random() * 16; c.fillStyle = `rgb(${v},${v},${v})`; c.fillRect(x * 4, y * 4, 3.4, 3.4); }
  });
  const std = (color, roughness = 0.8, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
  // tile = how many world units one picture covers
  const tex = (map, tile, color = 0xffffff, roughness = 0.7, extra = {}) => { const m = std(color, roughness, { map, ...extra }); m.userData.tile = tile; return m; };
  const cloth = (color) => tex(weave, 0.5, color, 0.97, { bumpMap: weave, bumpScale: 0.6 });
  // smooth painted plaster: nearly white, with faint soft patches and grain
  const patchy = (base, spread, n, big) => canvasTex(THREE, 256, 256, (c) => {
    c.fillStyle = `rgb(${base},${base},${base})`; c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < n; i++) {
      const x = Math.random() * 256, y = Math.random() * 256, r = 18 + Math.random() * big, v = base + (Math.random() - 0.5) * spread;
      for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) { const g = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r); g.addColorStop(0, `rgba(${v},${v},${v},0.5)`); g.addColorStop(1, `rgba(${v},${v},${v},0)`); c.fillStyle = g; c.fillRect(x + ox - r, y + oy - r, r * 2, r * 2); }
    }
    for (let i = 0; i < 5000; i++) { const v = base + (Math.random() - 0.5) * spread; c.fillStyle = `rgba(${v},${v},${v},0.5)`; c.fillRect(Math.random() * 256, Math.random() * 256, 1.4, 1.4); }
  });
  const plaster = patchy(246, 16, 26, 40), cement = patchy(190, 46, 40, 34);
  const env = (k) => ({ envMap: envTex, envMapIntensity: k });
  const M = {
    wall: tex(plaster, 4, 0xf7f3ea, 0.92), inside: tex(plaster, 4, 0xf3ebdd, 0.95),
    accent: tex(tx('painted_plaster_wall'), 4, 0x8fa39a, 0.95), ceiling: std(0xf7f4ee, 0.95),
    oak: tex(tx('oak_veneer_01'), 2.4, 0xffffff, 0.55, env(0.2)), oakDark: tex(tx('oak_veneer_01'), 2.4, 0x8d6547, 0.55, env(0.2)),
    floor: tex(tx('herringbone_parquet'), 3.4, 0xffffff, 0.42, env(0.3)), marble: tex(tx('marble_tiles'), 4, 0xffffff, 0.22, env(0.5)),
    stone: tex(tx('large_grey_tiles'), 5, 0xece4d6, 0.8), concrete: tex(cement, 5, 0xd4d5d4, 0.6, env(0.2)), tiles: tex(tx('interior_tiles'), 2, 0xffffff, 0.3, env(0.4)),
    deck: tex(tx('laminate_floor_02'), 4, 0xd9b48c, 0.8),
    white: std(0xf7f7f5, 0.4), frame: std(0x24272c, 0.45, { metalness: 0.4, ...env(0.4) }), black: std(0x121418, 0.3, env(0.5)),
    metal: std(0xc9ced4, 0.26, { metalness: 0.9, envMap: envTex }), brass: std(0xc79a4b, 0.3, { metalness: 0.9, envMap: envTex }),
    glass: new THREE.MeshStandardMaterial({ color: 0xcfe9f5, roughness: 0.03, metalness: 0.2, transparent: true, opacity: 0.16, ...env(1), side: THREE.DoubleSide, depthWrite: false }),
    glow: new THREE.MeshBasicMaterial({ color: 0xffe6b8 }),
    sofa: cloth(0x5b7f95), cushion: cloth(0xe5a35f), cream: cloth(0xf0e6d4), blanket: cloth(0x44689a), sheet: cloth(0xfbfaf6), towel: cloth(0xf07a5a), denim: cloth(0x3c5478), rug: cloth(0xddd0ba), rugBlue: cloth(0xaebfca), charcoal: cloth(0x474d55),
    pot: std(0xc9b8a2, 0.85), soil: std(0x4a3626, 1), red: std(0xd8433a, 0.45), yellow: std(0xf0b53a, 0.45), green: std(0x74b04a, 0.45), blue: std(0x3b78b8, 0.45), leather: std(0x7a4f33, 0.6),
  };

  // these photos are quite dark: brighten them (green wall, light stone)
  for (const [m, by] of [[M.accent, 1.5], [M.stone, 1.5]]) m.color.multiplyScalar(by);

  // ---------- shapes ----------
  const geo = {
    box: (w, h, d, r = 0) => (r ? new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01)) : new THREE.BoxGeometry(w, h, d)),
    // a stuffed pillow: a ball squeezed square, thin at the seams
    pillow(w, h, d) {
      const q = new THREE.SphereGeometry(1, 20, 14), p = q.attributes.position;
      const sq = (v, e) => Math.sign(v) * Math.abs(v) ** e;
      for (let i = 0; i < p.count; i++) {
        const x = sq(p.getX(i), 0.5), z = sq(p.getZ(i), 0.5), y = p.getY(i);
        p.setXYZ(i, x * w / 2, y * h / 2 * (0.9 + 0.1 * Math.cos(x * 3)), z * d / 2);
      }
      q.computeVertexNormals();
      return q;
    },
    // cloth lying over something w x d, hanging down `drop` at the open edges
    drape(w, d, drop, sides = { l: 0, r: 1, f: 1, b: 1 }, wrinkle = 0.035) {
      const W = w + drop * (sides.l + sides.r), D = d + drop * (sides.f + sides.b);
      const q = new THREE.PlaneGeometry(W, D, 44, 36); q.rotateX(-Math.PI / 2);
      const p = q.attributes.position;
      for (let i = 0; i < p.count; i++) {
        let x = p.getX(i) + (sides.r - sides.l) * drop / 2, z = p.getZ(i) + (sides.f - sides.b) * drop / 2, y = 0;
        const ex = Math.max(0, Math.abs(x) - w / 2), ez = Math.max(0, Math.abs(z) - d / 2);
        y += (Math.sin(x * 2.3 + z * 1.1) + Math.sin(z * 3.1 - x * 1.7 + 1) * 0.7 + Math.sin(x * 5.3 + z * 4.1) * 0.35) * wrinkle;
        const fold = 0.05 * Math.sin((ex ? z : x) * 6);
        if (ex) { x = Math.sign(x) * (w / 2 + 0.05 + (ex > 0.08 ? fold * 0.7 : 0)); y -= ex; }
        if (ez) { z = Math.sign(z) * (d / 2 + 0.05 + (ez > 0.08 ? fold * 0.7 : 0)); y -= ez; }
        p.setXYZ(i, x, Math.max(y, -drop), z);
      }
      q.computeVertexNormals();
      return q;
    },
  };

  // ---------- soft shadows (painted, so they cost nothing) ----------
  const soft = canvasTex(THREE, 128, 128, (c) => { const g = c.createRadialGradient(64, 64, 8, 64, 64, 64); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.55, 'rgba(0,0,0,0.6)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); });
  const edge = canvasTex(THREE, 4, 64, (c) => { const g = c.createLinearGradient(0, 64, 0, 0); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.35, 'rgba(0,0,0,0.4)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, 4, 64); });
  edge.wrapS = edge.wrapT = soft.wrapS = soft.wrapT = THREE.ClampToEdgeWrapping;
  const decal = (map, opacity) => new THREE.MeshBasicMaterial({ map, color: 0x1a0f06, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, side: THREE.DoubleSide });
  M.softShadow = decal(soft, 0.5); M.edgeShadow = decal(edge, 0.3);
  const halo = canvasTex(THREE, 128, 128, (c) => { const g = c.createRadialGradient(64, 64, 2, 64, 64, 64); g.addColorStop(0, 'rgba(255,214,150,0.85)'); g.addColorStop(0.4, 'rgba(255,196,120,0.3)'); g.addColorStop(1, 'rgba(255,190,110,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); });
  M.halo = new THREE.MeshBasicMaterial({ map: halo, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3 });

  // ---------- baking ----------
  function worldUV(q, tile) {
    const p = q.attributes.position, n = q.attributes.normal, uv = q.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
      if (ay >= ax && ay >= az) uv.setXY(i, p.getX(i) / tile, p.getZ(i) / tile);
      else if (ax >= az) uv.setXY(i, p.getZ(i) / tile, p.getY(i) / tile);
      else uv.setXY(i, p.getX(i) / tile, p.getY(i) / tile);
    }
  }
  // meshes -> one mesh per material (+ shadow setting), in `parent`'s space
  function bake(meshes, parent, scaleUV = true) {
    parent.updateMatrixWorld(true);
    const inv = parent.matrixWorld.clone().invert(), groups = new Map();
    for (const m of meshes) {
      m.updateMatrixWorld(true);
      const src = m.geometry, q = src.index ? src.toNonIndexed() : src.clone();
      for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k);
      q.morphAttributes = {};
      if (!q.attributes.normal) q.computeVertexNormals();
      if (!q.attributes.uv) q.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(q.attributes.position.count * 2), 2));
      if (scaleUV && m.material.userData.tile) worldUV(q, m.material.userData.tile);
      q.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
      const key = m.material.uuid + (m.castShadow ? 's' : '');
      if (!groups.has(key)) groups.set(key, { mat: m.material, cast: m.castShadow, order: m.renderOrder, list: [] });
      groups.get(key).list.push(q);
    }
    for (const m of meshes) m.removeFromParent();
    return [...groups.values()].map(({ mat, cast, order, list }) => {
      const out = new THREE.Mesh(mergeGeometries(list, false), mat);
      out.castShadow = cast; out.receiveShadow = !mat.isMeshBasicMaterial; out.renderOrder = order;
      parent.add(out);
      return out;
    });
  }
  return { M, geo, std, tex, bake };
}
