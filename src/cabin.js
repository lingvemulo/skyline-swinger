// Outdoor toilet cabins (like the ones at festivals). Fully closed: Carl goes
// in, the door shuts, and nothing is shown until he comes out again.
function signTexture(THREE, text, bg, fg) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, 256, 64);
  x.fillStyle = fg; x.font = 'bold 38px Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, 128, 34);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export const CABIN = { W: 2.3, H: 3.5, D: 2.3 };

// door faces +z
export function makeCabin(THREE, scene, x, z) {
  const { W, H, D } = CABIN;
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const wall = new THREE.MeshStandardMaterial({ color: 0x2f86c9, roughness: 0.55 });
  const light = new THREE.MeshStandardMaterial({ color: 0xeef3f6, roughness: 0.6 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x1d2b38, roughness: 0.8 });
  const box = (w, h, d, m, px, py, pz, parent = g) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    o.position.set(px, py, pz); o.castShadow = o.receiveShadow = true;
    parent.add(o);
    return o;
  };
  box(W, 0.12, D, dark, 0, 0.06, 0);
  box(W, H, 0.1, wall, 0, H / 2, -D / 2 + 0.05);
  for (const s of [-1, 1]) {
    box(0.1, H, D, wall, s * (W / 2 - 0.05), H / 2, 0);
    for (let i = -1; i <= 1; i++) box(0.05, H - 0.5, 0.12, light, s * (W / 2 + 0.01), H / 2, i * 0.65); // ribs
    box(0.2, H, 0.12, light, s * (W / 2 - 0.1), H / 2, D / 2 - 0.05); // door posts
  }
  box(W, 0.55, 0.12, light, 0, H - 0.27, D / 2 - 0.05);
  box(W + 0.25, 0.16, D + 0.25, light, 0, H + 0.08, 0);
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.8, 8), dark);
  pipe.position.set(W / 2 - 0.4, H + 0.5, -D / 2 + 0.4); g.add(pipe);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.38), new THREE.MeshBasicMaterial({ map: signTexture(THREE, 'TOILET', '#1d2b38', '#ffffff') }));
  board.position.set(0, H - 0.27, D / 2 + 0.02); g.add(board);
  // door on a hinge
  const pivot = new THREE.Group();
  const dw = W - 0.4, dh = H - 0.6;
  pivot.position.set(-dw / 2, 0, D / 2 - 0.05);
  g.add(pivot);
  box(dw, dh, 0.08, wall, dw / 2, dh / 2 + 0.06, 0, pivot);
  box(0.08, 0.3, 0.14, light, dw - 0.2, 1.5, 0.05, pivot);
  const free = signTexture(THREE, 'FREE', '#22a653', '#ffffff'), busy = signTexture(THREE, 'BUSY', '#d8362f', '#ffffff');
  const lockMat = new THREE.MeshBasicMaterial({ map: free });
  const lock = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.18), lockMat);
  lock.position.set(dw / 2, 2.1, 0.05); pivot.add(lock);
  scene.add(g);
  return {
    x, z, frontZ: z + D / 2,
    setDoor(k) { pivot.rotation.y = -1.75 * k; },       // 0 shut … 1 wide open
    setBusy(on) { lockMat.map = on ? busy : free; },
    wobble(a) { g.rotation.z = a; },
    // standing right in front of the door?
    atDoor(p) { return Math.abs(p.x - x) < 0.95 && p.z > z + D / 2 - 0.2 && p.z < z + D / 2 + 1.5; },
  };
}
