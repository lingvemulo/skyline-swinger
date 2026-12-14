// Realistic people for the city: Quaternius "Universal Base Characters"
// (CC0, man + woman bodies) with "Universal Animation Library" clips (CC0,
// same skeleton), hairstyles from the same pack. Files in public/models
// (packed by assets-source/pack-people.mjs).
//
// loadPeople(THREE) starts loading once; peopleReady() says whether
// makeRealPerson() can be used yet (callers keep their simple shape-built
// people as a fallback and for far-away "smooth mode" LOD).
//
// Clothes, suits and skin tone are painted onto the skin texture in a shader,
// by body area in the model's rest pose (same idea as the hero's outfits).

import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { DoubleSide } from 'three';

// people meshes are open shells (necks, sleeves, trouser legs): draw both sides
// so looking up from below shows the inside of the body instead of seeing through it
export function solidify(o) {
  const ms = Array.isArray(o.material) ? o.material : [o.material];
  for (const m of ms) if (m) m.side = DoubleSide;
}

let A = null; // loaded assets
let loading = null;

export function peopleReady() { return !!A; }

export function loadPeople(THREE) {
  if (loading) return loading;
  const loader = new GLTFLoader();
  const opt = (u) => loader.loadAsync(u).catch(() => null);
  loading = Promise.all([
    loader.loadAsync('/models/hero.glb'), loader.loadAsync('/models/person-female.glb'), loader.loadAsync('/models/hero-anims.glb'),
    opt('/models/hero-hair.glb'), opt('/models/hair-buzzed.glb'), opt('/models/hair-long.glb'), opt('/models/hair-beard.glb'),
  ]).then(([male, female, anims, parted, buzzed, long, beard]) => {
    const meshOf = (g) => { let m = null; if (g) g.scene.traverse(o => { if (o.isMesh) { solidify(o); if (!m) m = o; } }); return m; };
    A = {
      THREE,
      bodies: { male: prepBody(THREE, male.scene), female: prepBody(THREE, female.scene) },
      clips: Object.fromEntries(anims.animations.map(c => [c.name, c])),
      hair: { parted: meshOf(parted), buzzed: meshOf(buzzed), long: meshOf(long), beard: meshOf(beard) },
    };
    return A;
  }).catch(err => { console.warn('Realistic people failed to load:', err); return null; });
  return loading;
}

// measure a body once: where the eyes are (for the mask lenses / head line)
function prepBody(THREE, scene) {
  let body = null;
  const eyes = [];
  scene.traverse(o => {
    if (!o.isMesh) return;
    solidify(o);
    const n = (o.material && o.material.name) || '';
    if (/Superhero/i.test(n)) body = o;
    else if (/Eye/i.test(n)) eyes.push(o);
  });
  const box = new THREE.Box3();
  for (const m of eyes) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox); }
  const eye = eyes.length
    ? new THREE.Vector3(Math.max(0.025, (box.max.x - box.min.x) / 4), (box.min.y + box.max.y) / 2, box.max.z)
    : new THREE.Vector3(0.033, 1.66, 0.1);
  return { scene, eye, bodyName: body ? body.name : '' };
}

// ---------- looks ----------
export const SKIN_TONES = ['#ffffff', '#f3d9c4', '#e0b48f', '#c18a63', '#8f5d3e', '#6b4330', '#4a2e20'];
export const HAIR_COLOURS = ['#1a1410', '#3b2414', '#5a3a22', '#8a5a2b', '#c8a060', '#9a9a9a', '#6b2410'];
const TOPS = ['#3b6ea5', '#8a3b3b', '#3b8a5e', '#6b5b95', '#d08a2a', '#c04880', '#e8e8e8', '#2b2b2b', '#5a7d9a', '#b8b07a'];
const LEGS = ['#2b3446', '#3f5f8f', '#1e1e24', '#6b5a44', '#4a4a4a', '#2f4a3a'];
const SHOES = ['#f2f2f2', '#1a1a1a', '#6b4a2b', '#b03030', '#2b4a8a'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

// a random everyday person
export function randomCivilian() {
  const female = Math.random() < 0.5;
  const tshirt = Math.random() < 0.45;
  return {
    sex: female ? 'female' : 'male',
    skin: pick(SKIN_TONES),
    hair: female ? pick(['long', 'long', 'buzzed', 'parted']) : pick(['parted', 'buzzed', 'buzzed', 'parted']),
    beard: !female && Math.random() < 0.3,
    hairColour: pick(HAIR_COLOURS),
    outfit: { mode: 'clothes', top: pick(TOPS), sleeve: tshirt ? 'skin' : null, legs: pick(LEGS), shoes: pick(SHOES), shorts: Math.random() < 0.15 },
    scale: (female ? 0.94 : 1.0) * (0.95 + Math.random() * 0.08),
    wantRb: true, // use a high-detail Rocketbox person when one has loaded
    rbScale: 0.96 + Math.random() * 0.08,
    slim: 0.6 + Math.random() * 0.4,
  };
}

// ---------- the outfit shader ----------
function outfitMaterial(THREE, base, eye) {
  const mat = base.clone();
  const U = {
    uMode: { value: 2 }, uMask: { value: 0 }, uSkin: { value: new THREE.Color('#ffffff') },
    uMain: { value: new THREE.Color() }, uSecond: { value: new THREE.Color() }, uAccent: { value: new THREE.Color() },
    uEmblem: { value: new THREE.Color() }, uEmblemOn: { value: 0 }, uHex: { value: 0.5 },
    uMaskCol: { value: new THREE.Color() }, uLens: { value: new THREE.Color() },
    uMetal: { value: 0.1 }, uRough: { value: 0.5 },
    uTop: { value: new THREE.Color() }, uSleeve: { value: new THREE.Color() }, uSleeveSkin: { value: 0 },
    uLegs: { value: new THREE.Color() }, uShoes: { value: new THREE.Color() }, uShorts: { value: 0 },
    uTopSkin: { value: 0 }, uFeetSkin: { value: 0 }, uSkinMode: { value: 0 },
    uEye: { value: eye.clone() },
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, U);
    shader.vertexShader = 'varying vec3 vBindPos;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n vBindPos = position;');
    shader.fragmentShader = `
      varying vec3 vBindPos;
      uniform float uMode, uMask, uMetal, uRough, uEmblemOn, uHex, uSleeveSkin, uShorts, uTopSkin, uFeetSkin, uSkinMode;
      uniform vec3 uSkin, uMain, uSecond, uAccent, uEmblem, uMaskCol, uLens, uTop, uSleeve, uLegs, uShoes, uEye;
      float hexEdge(vec2 p) {
        vec2 r = vec2(1.0, 1.7320508), h = r * 0.5;
        vec2 a = mod(p, r) - h, b = mod(p - h, r) - h;
        vec2 g = dot(a, a) < dot(b, b) ? a : b;
        vec2 q = abs(g);
        return smoothstep(0.43, 0.5, max(dot(q, vec2(0.5, 0.8660254)), q.x));
      }
      float star5(vec2 p, float r, float rf) {
        const vec2 k1 = vec2(0.809016994375, -0.587785252292);
        const vec2 k2 = vec2(-k1.x, k1.y);
        p.x = abs(p.x);
        p -= 2.0 * max(dot(k1, p), 0.0) * k1;
        p -= 2.0 * max(dot(k2, p), 0.0) * k2;
        p.x = abs(p.x);
        p.y -= r;
        vec2 ba = rf * vec2(-k1.y, k1.x) - vec2(0.0, 1.0);
        float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
        return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
      }
    ` + shader.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        float suitArea = 0.0;
        float cloth = 0.0;
        {
          float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
          // skin: tinted, or (uSkinMode 1) fully recoloured keeping the shading (purple Brute)
          vec3 skin = uSkinMode > 0.5 ? uSkin * lum * 1.9 : diffuseColor.rgb * uSkin;
          float shade = clamp(lum / 0.5, 0.55, 1.4);
          float y = vBindPos.y, ax = abs(vBindPos.x);
          float hipY = uEye.y * 0.56;
          bool head = y > uEye.y - 0.15;
          bool hand = ax > uEye.y * 0.39;
          bool legs = y < hipY;
          bool feet = y < uEye.y * 0.065;
          diffuseColor.rgb = skin;
          if (uMode > 0.5 && uMode < 1.5) {
            if (!(head && uMask < 0.5)) {
              suitArea = 1.0;
              vec3 c = (legs || hand) ? uSecond : uMain;
              if (feet) c = uMain;
              c = mix(c, uAccent, hexEdge(vMapUv * 38.0) * uHex);
              vec2 e = vec2(vBindPos.x, y - (uEye.y - 0.29));
              if (uEmblemOn > 0.5 && vBindPos.z > 0.02 && length(e) < 0.085) {
                c = uAccent;
                if (star5(e, 0.06, 0.45) < 0.0) c = uEmblem;
              }
              if (head) {
                c = mix(uMaskCol, uAccent, hexEdge(vMapUv * 38.0) * uHex * 0.8);
                vec2 l = vec2(ax - uEye.x - 0.006, y - uEye.y - 0.004);
                l = vec2(l.x * cos(0.35) - l.y * sin(0.35), l.x * sin(0.35) + l.y * cos(0.35));
                if (vBindPos.z > uEye.z - 0.06 && length(l / vec2(0.034, 0.021)) < 1.0) { c = uLens; suitArea = 0.0; shade = 1.25; }
                else if (vBindPos.z > uEye.z - 0.06 && length(l / vec2(0.04, 0.027)) < 1.0) { c = vec3(0.03); }
              }
              diffuseColor.rgb = c * shade;
            }
          } else if (uMode > 1.5) {
            // everyday clothes: top, sleeves (or bare arms), trousers/shorts, shoes
            bool bareArm = (uSleeveSkin > 0.5 && ax > uEye.y * 0.15) || (uTopSkin > 0.5 && !legs);
            // uShorts: 0 trousers, 1 shorts, 2 trousers down round the ankles (boxers still on)
            bool down = uShorts > 1.5;
            bool bareLeg = uShorts > 0.5 && legs && y < hipY * (down ? 0.7 : 0.62) && !(down && y < uEye.y * 0.15);
            bool boxers = down && legs && !bareLeg && y >= hipY * 0.7;
            if (!head && !hand && !bareArm && !bareLeg) {
              cloth = 1.0;
              vec3 c = legs ? uLegs : (ax > uEye.y * 0.15 ? uSleeve : uTop);
              if (boxers) c = mod(floor(vBindPos.x * 40.0), 2.0) < 1.0 ? vec3(0.92, 0.94, 1.0) : vec3(0.35, 0.55, 0.95);
              else if (down && legs) c *= 0.8; // bunched-up trousers
              float weave = fract(sin(dot(floor(vMapUv * 500.0), vec2(12.9898, 78.233))) * 43758.5453);
              c *= legs ? 0.88 + 0.14 * weave : 0.94 + 0.08 * weave;
              diffuseColor.rgb = c * mix(1.0, shade, 0.25);
            }
            if (feet && uFeetSkin < 0.5) { cloth = 1.0; diffuseColor.rgb = uShoes * mix(1.0, shade, 0.3); }
            if (feet && uFeetSkin > 0.5) { cloth = 0.0; diffuseColor.rgb = skin; }
          }
        }`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, uMetal, suitArea);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, uRough, suitArea);
        roughnessFactor = mix(roughnessFactor, 0.95, cloth);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(mix(normal, nonPerturbedNormal, 0.75 * cloth));`);
  };
  mat.customProgramCacheKey = () => 'person-outfit';
  mat.needsUpdate = true;
  return { mat, U };
}

// ---------- one person ----------
// spec: { sex, skin, hair, beard, hairColour, scale, outfit: { mode: 'clothes', top, sleeve|'skin', legs, shoes, shorts, pantsDown }
//        or { mode: 'suit', main, second, accent, emblem, emblemOn, mask, maskCol, lens, metal, hex } }
// returns { group, model, play(name, { fade, once, speed }), update(dt), bone(name), armsUp, wave, hold, phone, setOutfit(o) }
export function makeRealPerson(spec) {
  if (!A) return null;
  if (spec.rb === undefined) spec.rb = null;
  if (!spec.rb && spec.wantRb) spec.rb = pickRb(spec.sex, spec.outfit && spec.outfit.pantsDown);
  // beach people, and men on the toilet (shirtless, trunks as boxers - Bonnie OK'd): MakeHuman bodies
  const o = spec.outfit || {};
  if (spec.beachWear || (o.pantsDown && spec.sex === 'male')) {
    if (!spec.mh) spec.mh = pickMh(spec.sex);
    if (spec.mh) return makeRocketboxPerson(spec, MH[spec.mh]);
    if (spec.beachWear) return null; // wait until they've loaded (never fall back to bare bodies)
  }
  if (rbFits(spec)) return makeRocketboxPerson(spec);
  const THREE = A.THREE;
  const src = A.bodies[spec.sex === 'female' ? 'female' : 'male'];
  const model = SkeletonUtils.clone(src.scene);
  const group = new THREE.Group();
  group.add(model);
  // the pack only has superhero bodies: regular people are made narrower so
  // they look like everyday people, not bodybuilders (slim: 0 = superhero)
  const sc = spec.scale || 1, slim = spec.slim ?? 0;
  model.scale.set(sc * (1 - 0.16 * slim), sc, sc * (1 - 0.12 * slim));
  let body = null;
  const eyes = [], brows = [];
  model.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.frustumCulled = false;
    const n = (o.material && o.material.name) || '';
    if (/Superhero/i.test(n)) body = o;
    else if (/Eye/i.test(n)) eyes.push(o);
    else if (/Hair/i.test(n)) brows.push(o);
  });
  const { mat, U } = outfitMaterial(THREE, body.material, src.eye);
  body.material = mat;
  U.uSkin.value.set(spec.skin || '#ffffff');
  U.uSkinMode.value = spec.skinMode === 'replace' ? 1 : 0;
  // eyebrows + hair (tinted), pinned to the head bone
  const head = model.getObjectByName('Head');
  const hairMat = (brows[0] ? brows[0].material : new THREE.MeshStandardMaterial()).clone();
  hairMat.color.set(spec.hairColour || '#3b2414');
  hairMat.roughness = 0.8;
  for (const b of brows) b.material = hairMat;
  const hairs = [];
  model.updateMatrixWorld(true);
  for (const key of [spec.hair, spec.beard ? 'beard' : null]) {
    const srcHair = key && A.hair[key];
    if (!srcHair) continue;
    const h = srcHair.clone();
    // each hairstyle has its own strand texture; tint it to this person's colour
    h.material = srcHair.material.clone();
    h.material.color.set(spec.hairColour || '#3b2414');
    h.material.roughness = 0.8;
    h.castShadow = true;
    model.add(h);
    h.updateMatrixWorld(true);
    if (head) head.attach(h);
    hairs.push(h);
  }

  function setOutfit(o) {
    const masked = o.mode === 'suit' && o.mask;
    for (const m of eyes) m.visible = !masked;
    for (const m of brows) m.visible = !masked;
    for (const h of hairs) h.visible = !masked;
    U.uMask.value = masked ? 1 : 0;
    if (o.mode === 'suit') {
      U.uMode.value = 1;
      U.uMain.value.set(o.main); U.uSecond.value.set(o.second || o.main); U.uAccent.value.set(o.accent || '#000000');
      U.uEmblem.value.set(o.emblem || '#ffffff'); U.uEmblemOn.value = o.emblemOn ? 1 : 0; U.uHex.value = o.hex ?? 0.5;
      U.uMaskCol.value.set(o.maskCol || o.main); U.uLens.value.set(o.lens || '#ffffff');
      U.uMetal.value = o.metal ?? 0.1; U.uRough.value = o.rough ?? 0.45;
    } else {
      U.uMode.value = 2;
      U.uTop.value.set(o.top && o.top !== 'skin' ? o.top : '#888888');
      U.uSleeveSkin.value = o.sleeve === 'skin' ? 1 : 0;
      U.uSleeve.value.set(o.sleeve && o.sleeve !== 'skin' ? o.sleeve : (o.top && o.top !== 'skin' ? o.top : '#888888'));
      U.uLegs.value.set(o.legs || '#2b3446');
      U.uShoes.value.set(o.shoes && o.shoes !== 'skin' ? o.shoes : '#f2f2f2');
      U.uShorts.value = o.pantsDown ? 2 : o.shorts ? 1 : 0;
      U.uTopSkin.value = o.top === 'skin' ? 1 : 0;
      U.uFeetSkin.value = o.shoes === 'skin' ? 1 : 0;
    }
  }
  setOutfit(spec.outfit || { mode: 'clothes' });

  return rigPerson({ group, model, setOutfit, U, mat, spec, clipFor: (name) => A.clips[name], B: (n) => model.getObjectByName(n) });
}

// shared by both kinds of realistic people: animation player + arm poses
function rigPerson({ group, model, setOutfit, U, mat, spec, clipFor, B }) {
  const THREE = A.THREE;
  const mixer = new THREE.AnimationMixer(model);
  const actions = {};
  const act = (name) => {
    if (!actions[name]) { const c = clipFor(name); if (c) actions[name] = mixer.clipAction(c); }
    return actions[name];
  };
  let cur = null, curName = '';
  function play(name, o = {}) {
    const a = act(name);
    if (!a) return;
    a.timeScale = o.speed || 1;
    if (name === curName && !o.restart) return;
    a.reset();
    if (o.once) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; } else a.setLoop(THREE.LoopRepeat, Infinity);
    a.setEffectiveWeight(1).fadeIn(o.fade ?? 0.2).play();
    if (cur && cur !== a) cur.fadeOut(o.fade ?? 0.2);
    cur = a;
    curName = name;
  }
  // start each person at a random point of their idle/walk so crowds don't move in sync
  const startOffset = Math.random() * 3;
  play(spec.idle || 'Idle_Loop', { fade: 0 });
  mixer.update(startOffset);

  const bones = { uaR: B('upperarm_r'), laR: B('lowerarm_r'), hR: B('hand_r'), uaL: B('upperarm_l'), laL: B('lowerarm_l'), hL: B('hand_l') };
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _pq = new THREE.Quaternion(), _wq = new THREE.Quaternion(), _d = new THREE.Vector3();
  function aim(b, child, dir, w) {
    if (!b || !child || w <= 0) return;
    b.getWorldPosition(_a);
    child.getWorldPosition(_b);
    _b.sub(_a).normalize();
    _q.setFromUnitVectors(_b, dir);
    b.getWorldQuaternion(_wq);
    _wq.premultiply(_q);
    b.parent.getWorldQuaternion(_pq);
    b.quaternion.slerp(_pq.invert().multiply(_wq), w);
    b.updateMatrixWorld(true);
  }
  let t = 0;
  const person = {
    group, model, play, setOutfit, bone: B, uniforms: U, bodyMat: mat,
    armsUp: 0, // 0..1 both arms straight up (falling under a parachute, cheering)
    wave: 0,   // 0..1 right arm waving for help
    hold: 0,   // 0..1 both hands up in front of the face (reading a newspaper)
    phone: 0,  // 0..1 right hand up at the ear (on the phone)
    get clip() { return curName; },
    update(dt) {
      t += dt;
      mixer.update(dt);
      if (person.hold > 0.01 || person.phone > 0.01) {
        model.updateMatrixWorld(true);
        const gq = group.getWorldQuaternion(new THREE.Quaternion());
        const dir = (x, y, z) => new THREE.Vector3(x, y, z).applyQuaternion(gq).normalize();
        if (person.hold > 0.01) {
          for (const [ua, la, hand, side] of [[bones.uaR, bones.laR, bones.hR, 1], [bones.uaL, bones.laL, bones.hL, -1]]) {
            aim(ua, la, dir(side * 0.25, -0.55, 0.8), person.hold);
            aim(la, hand, dir(side * -0.3, 0.8, 0.5), person.hold);
          }
        }
        if (person.phone > 0.01) {
          aim(bones.uaR, bones.laR, dir(0.7, -0.15, 0.5), person.phone);
          aim(bones.laR, bones.hR, dir(-0.5, 0.8, -0.35), person.phone);
        }
      }
      if (person.armsUp > 0.01 || person.wave > 0.01) {
        model.updateMatrixWorld(true);
        const up = new THREE.Vector3(0, 1, 0);
        if (person.armsUp > 0.01) {
          for (const [ua, la, hand, side] of [[bones.uaR, bones.laR, bones.hR, 1], [bones.uaL, bones.laL, bones.hL, -1]]) {
            _d.set(0, 1, 0).applyQuaternion(group.getWorldQuaternion(_q)).normalize();
            const sideways = new THREE.Vector3(side * 0.35, 0, 0).applyQuaternion(group.getWorldQuaternion(_q));
            _d.add(sideways).normalize();
            aim(ua, la, _d, person.armsUp);
            aim(la, hand, _d, person.armsUp);
          }
        }
        if (person.wave > 0.01) {
          const side = new THREE.Vector3(0.6 + Math.sin(t * 9) * 0.45, 1, 0.15).applyQuaternion(group.getWorldQuaternion(_q)).normalize();
          aim(bones.uaR, bones.laR, up.clone().lerp(side, 0.5).normalize(), person.wave);
          aim(bones.laR, bones.hR, side, person.wave);
        }
      }
    },
  };
  return person;
}

// ---------- high-detail city people: Microsoft Rocketbox (MIT licence) ----------
// 16 scanned-look people with their own clothes, faces and hair painted in
// (public/models/people, packed by assets-source/rocketbox/tools). Their
// skeleton is a 3ds Max "Biped", so our animation clips are converted to it
// once per person-type (retargeted: every bone copies the source bone's
// world rotation, after first bending the Rocketbox A-pose into our T-pose).
const RB_LIST = [
  ['female_adult_01', 'female'], ['female_adult_03', 'female'], ['female_adult_05', 'female'], ['female_adult_07', 'female'],
  ['female_adult_09', 'female'], ['female_adult_11', 'female'], ['female_adult_13', 'female'],
  ['male_adult_01', 'male'], ['male_adult_03', 'male'], ['male_adult_05', 'male'], ['male_adult_07', 'male'],
  ['male_adult_09', 'male'], ['male_adult_11', 'male'], ['male_adult_13', 'male'],
  ['female_child_01', 'female', true], ['male_child_01', 'male', true],
];
// our bone -> Rocketbox bone (GLTFLoader turns spaces into _)
const RB_MAP = {
  pelvis: 'Bip01_Pelvis', spine_01: 'Bip01_Spine', spine_02: 'Bip01_Spine1', spine_03: 'Bip01_Spine2', neck_01: 'Bip01_Neck', Head: 'Bip01_Head',
  clavicle_l: 'Bip01_L_Clavicle', upperarm_l: 'Bip01_L_UpperArm', lowerarm_l: 'Bip01_L_Forearm', hand_l: 'Bip01_L_Hand',
  clavicle_r: 'Bip01_R_Clavicle', upperarm_r: 'Bip01_R_UpperArm', lowerarm_r: 'Bip01_R_Forearm', hand_r: 'Bip01_R_Hand',
  thigh_l: 'Bip01_L_Thigh', calf_l: 'Bip01_L_Calf', foot_l: 'Bip01_L_Foot', ball_l: 'Bip01_L_Toe0',
  thigh_r: 'Bip01_R_Thigh', calf_r: 'Bip01_R_Calf', foot_r: 'Bip01_R_Foot', ball_r: 'Bip01_R_Toe0',
};
const RB_ORDER = Object.keys(RB_MAP); // parents come before children
RB_MAP.middle_01_l = 'Bip01_L_Finger2'; RB_MAP.middle_01_r = 'Bip01_R_Finger2'; // only used to aim the hands
// MakeHuman (MPFB "game engine" rig) uses our own bone names
const MH_MAP = Object.fromEntries([...RB_ORDER, 'middle_01_l', 'middle_01_r'].map(k => [k, k === 'Head' ? 'head' : k]));
// which bone each one points at (used to line the two rest poses up)
const RB_DIR = {
  spine_01: 'spine_02', spine_02: 'spine_03', spine_03: 'neck_01', neck_01: 'Head',
  clavicle_l: 'upperarm_l', upperarm_l: 'lowerarm_l', lowerarm_l: 'hand_l', hand_l: 'middle_01_l',
  clavicle_r: 'upperarm_r', upperarm_r: 'lowerarm_r', lowerarm_r: 'hand_r', hand_r: 'middle_01_r',
  thigh_l: 'calf_l', calf_l: 'foot_l', foot_l: 'ball_l', thigh_r: 'calf_r', calf_r: 'foot_r', foot_r: 'ball_r',
};
const RB = {}; // name -> { scene, sex, child, rig, clips }
let rbLoading = null;

export function rocketboxCount() { return Object.keys(RB).length; }

// loads the people one after another in the background (about 0.7 MB each)
export function loadRocketbox() {
  if (rbLoading) return rbLoading;
  const loader = new GLTFLoader();
  rbLoading = (async () => {
    await loading;
    const order = [...RB_LIST].sort(() => Math.random() - 0.5);
    for (const [name, sex, child] of order) {
      try {
        const g = await loader.loadAsync('/models/people/' + name + '.glb');
        g.scene.traverse(o => {
          if (/^Bip0\d_/.test(o.name)) o.name = o.name.replace(/^Bip0\d_/, 'Bip01_'); // the kids' skeletons say Bip02
          if (!o.isMesh) return;
          o.castShadow = true;
          o.frustumCulled = false;
          solidify(o);
          const m = o.material;
          if (m && m.map) m.map.anisotropy = 4;
          if (m && /opacity/i.test(m.name)) { m.alphaTest = 0.5; m.transparent = false; }
        });
        RB[name] = { scene: g.scene, sex, child: !!child, rig: null, clips: {}, map: RB_MAP };
      } catch (e) { console.warn('person failed to load', name, e); }
    }
  })();
  return rbLoading;
}

function rbRig(rb) {
  if (rb.rig) return rb.rig;
  const THREE = A.THREE;
  const S = SkeletonUtils.clone(A.bodies.male.scene);
  const T = SkeletonUtils.clone(rb.scene);
  S.updateMatrixWorld(true); T.updateMatrixWorld(true);
  const map = rb.map;
  const sB = (k) => S.getObjectByName(k), tB = (k) => T.getObjectByName(map[k] || k);
  const wp = (o) => o.getWorldPosition(new THREE.Vector3());
  const wq = (o) => o.getWorldQuaternion(new THREE.Quaternion());
  // 1. bend the Rocketbox rest pose so every limb points the same way as ours
  for (const k of RB_ORDER) {
    const d = RB_DIR[k];
    if (!d) continue;
    const [sk, tk] = Array.isArray(d) ? d : [d, d];
    const sc = sB(sk), tc = tB(tk), sb = sB(k), tb = tB(k);
    if (!sc || !tc || !sb || !tb) continue;
    const sDir = wp(sc).sub(wp(sb)).normalize();
    const tDir = wp(tc).sub(wp(tb)).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(tDir, sDir);
    const w = wq(tb).premultiply(q);
    tb.quaternion.copy(wq(tb.parent).invert().multiply(w));
    tb.updateMatrixWorld(true);
  }
  // 2. per-bone offset between the two skeletons' axes
  const C = {}, parentKey = {};
  const tNames = Object.fromEntries(RB_ORDER.map(k => [map[k], k]));
  for (const k of RB_ORDER) {
    const sb = sB(k), tb = tB(k);
    if (!sb || !tb) continue;
    C[k] = wq(sb).invert().multiply(wq(tb));
    parentKey[k] = tNames[tb.parent.name] || null;
  }
  const tPelvis = tB('pelvis');
  const sBones = Object.fromEntries(RB_ORDER.map(k => [k, sB(k)]));
  const rig = {
    S, C, parentKey, sBones,
    staticParentQ: wq(tPelvis.parent),
    pelvisParentInv: tPelvis.parent.matrixWorld.clone().invert(),
    sPelvisRest: wp(sB('pelvis')), tPelvisRest: wp(tPelvis),
    k: wp(tPelvis).y / wp(sB('pelvis')).y, // leg length ratio
    mixer: new THREE.AnimationMixer(S),
  };
  rb.rig = rig;
  return rig;
}

// convert one of our animation clips to a Rocketbox person (cached per person-type)
function rbClip(rb, name) {
  if (rb.clips[name] !== undefined) return rb.clips[name];
  const src = A.clips[name];
  if (!src) return (rb.clips[name] = null);
  const THREE = A.THREE;
  const rig = rbRig(rb);
  const S = rig.S;
  const action = rig.mixer.clipAction(src);
  action.reset().play();
  const fps = 30, n = Math.max(2, Math.ceil(src.duration * fps) + 1);
  const times = new Float32Array(n);
  const q = {}; for (const k of RB_ORDER) if (rig.C[k]) q[k] = new Float32Array(n * 4);
  const pos = new Float32Array(n * 3);
  const W = {}, tmp = new THREE.Quaternion(), pw = new THREE.Quaternion(), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const t = Math.min(i / fps, src.duration);
    times[i] = t;
    action.time = t;
    rig.mixer.update(0);
    S.updateMatrixWorld(true);
    for (const k of RB_ORDER) {
      if (!rig.C[k]) continue;
      const w = rig.sBones[k].getWorldQuaternion(new THREE.Quaternion()).multiply(rig.C[k]);
      W[k] = w;
      const p = rig.parentKey[k];
      pw.copy(p ? W[p] : rig.staticParentQ).invert();
      tmp.copy(pw).multiply(w);
      tmp.toArray(q[k], i * 4);
    }
    rig.sBones.pelvis.getWorldPosition(v);
    v.sub(rig.sPelvisRest).multiplyScalar(rig.k).add(rig.tPelvisRest).applyMatrix4(rig.pelvisParentInv);
    v.toArray(pos, i * 3);
  }
  action.stop();
  rig.mixer.uncacheAction(src);
  const tracks = [new THREE.VectorKeyframeTrack(rb.map.pelvis + '.position', times, pos)];
  for (const k of RB_ORDER) if (q[k]) tracks.push(new THREE.QuaternionKeyframeTrack(rb.map[k] + '.quaternion', times, q[k]));
  return (rb.clips[name] = new THREE.AnimationClip(name, src.duration, tracks));
}

// can this spec be shown as a Rocketbox person? (their clothes are painted in,
// so swimsuits / trousers-down / suits stay on the outfit-shader bodies)
function rbFits(spec) {
  const o = spec.outfit || {};
  return spec.rb && RB[spec.rb] && o.mode === 'clothes' && o.top !== 'skin' && o.shoes !== 'skin';
}

function makeRocketboxPerson(spec, entry) {
  const THREE = A.THREE;
  const rb = entry || RB[spec.rb];
  const model = SkeletonUtils.clone(rb.scene);
  const group = new THREE.Group();
  group.add(model);
  model.scale.setScalar(spec.rbScale || 1);
  let mat = null, bodyMesh = null;
  model.traverse(o => { if (o.isMesh && !mat && /body/i.test(o.material.name)) { mat = o.material; bodyMesh = o; } });
  if (!entry && spec.outfit && spec.outfit.pantsDown && bodyMesh) {
    // toilet gag: trousers repainted down round the ankles, bare legs, striped boxers on
    bodyMesh.material = mat = pantsDownMaterial(THREE, rb, model, bodyMesh);
  }
  const B = (n) => model.getObjectByName(rb.map[n] || n) || model.getObjectByName(n);
  const person = rigPerson({ group, model, setOutfit: () => {}, U: {}, mat, spec, clipFor: (name) => rbClip(rb, name), B });
  person.rocketbox = entry ? entry.name : spec.rb;
  return person;
}

// the person's own skin colour, read from their hands in the texture
function rbSkin(THREE, rb, mesh) {
  if (rb.skin) return rb.skin;
  const col = new THREE.Color('#d9a888');
  try {
    const g = mesh.geometry, img = mesh.material.map && mesh.material.map.image;
    const bones = mesh.skeleton.bones;
    const handIdx = new Set(bones.map((b, i) => /_Hand$/.test(b.name) ? i : -1).filter(i => i >= 0));
    const si = g.attributes.skinIndex, sw = g.attributes.skinWeight, uv = g.attributes.uv;
    const cv = document.createElement('canvas');
    cv.width = img.width; cv.height = img.height;
    const cx = cv.getContext('2d');
    cx.drawImage(img, 0, 0);
    const data = cx.getImageData(0, 0, cv.width, cv.height).data;
    const rs = [], gs = [], bs = [];
    for (let i = 0; i < si.count; i += 3) {
      let w = 0;
      for (let k = 0; k < 4; k++) if (handIdx.has(si.getComponent(i, k))) w += sw.getComponent(i, k);
      if (w < 0.95) continue;
      const x = Math.floor((uv.getX(i) % 1) * cv.width), y = Math.floor((uv.getY(i) % 1) * cv.height);
      const o = (Math.min(cv.height - 1, Math.max(0, y)) * cv.width + Math.min(cv.width - 1, Math.max(0, x))) * 4;
      rs.push(data[o]); gs.push(data[o + 1]); bs.push(data[o + 2]);
    }
    const med = (a) => a.sort((p, q) => p - q)[a.length >> 1] / 255;
    if (rs.length > 10) col.setRGB(med(rs), med(gs), med(bs)).convertSRGBToLinear();
  } catch (e) { /* keep the default */ }
  return (rb.skin = col);
}

function pantsDownMaterial(THREE, rb, model, mesh) {
  // height of the whole person in the mesh's own units (all parts share the space)
  const box = new THREE.Box3();
  model.traverse(o => { if (o.isMesh) { o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox); } });
  const U = { uSkin: { value: rbSkin(THREE, rb, mesh) }, uH: { value: box.max.y - box.min.y }, uY0: { value: box.min.y } };
  const m = mesh.material.clone();
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, U);
    shader.vertexShader = 'varying vec3 vBindPos;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n vBindPos = position;');
    shader.fragmentShader = 'varying vec3 vBindPos;\nuniform vec3 uSkin;\nuniform float uH, uY0;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        {
          float h = (vBindPos.y - uY0) / uH;   // 0 = feet, 1 = top of the head
          float ax = abs(vBindPos.x) / uH;
          if (ax < 0.19) {                     // the legs (not the hands hanging beside them)
            if (h > 0.44 && h < 0.56) {        // striped boxers
              diffuseColor.rgb = mod(floor(vBindPos.x / uH * 72.0), 2.0) < 1.0 ? vec3(0.85, 0.88, 0.95) : vec3(0.25, 0.42, 0.85);
            } else if (h > 0.105 && h <= 0.44) { // bare legs
              float lum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
              diffuseColor.rgb = uSkin * (0.9 + 0.2 * clamp(lum * 2.0, 0.0, 1.0));
            } else if (h > 0.05 && h <= 0.105) { // trousers bunched up round the ankles
              diffuseColor.rgb *= 0.75;
            }
          }
        }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        { float h = (vBindPos.y - uY0) / uH; if (abs(vBindPos.x) / uH < 0.19 && h > 0.105 && h < 0.56) normal = normalize(mix(normal, nonPerturbedNormal, 0.85)); }`);
  };
  m.customProgramCacheKey = () => 'rb-pants-down';
  return m;
}

// pick a Rocketbox person for a civilian spec (once some have loaded)
function pickRb(sex, adultOnly) {
  const names = Object.keys(RB);
  if (!names.length) return null;
  const adults = names.filter(n => RB[n].sex === sex && !RB[n].child);
  const kids = names.filter(n => RB[n].child);
  const pool = !adultOnly && kids.length && Math.random() < 0.12 ? kids : adults.length ? adults : names;
  return pool[Math.floor(Math.random() * pool.length)];
}

// ---------- beach people: MakeHuman / MPFB bodies in swimwear ----------
// (public/models/beach, built by assets-source/makehuman/tools. Skins CC0;
// swim trunks + swimsuits CC-BY - see the Credits on the start screen.)
const MH_LIST = ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'f1', 'f2', 'f3', 'f4', 'f5', 'f6'];
const MH = {};
let mhLoading = null, mhDone = false;
export function mhCount() { return Object.keys(MH).length; }
export function beachLoaded() { return mhDone; }
export function loadBeachPeople() {
  if (mhLoading) return mhLoading;
  const loader = new GLTFLoader();
  mhLoading = (async () => {
    await loading;
    for (const name of MH_LIST) {
      try {
        const g = await loader.loadAsync('/models/beach/' + name + '.glb');
        g.scene.traverse(o => {
          if (!o.isMesh) return;
          o.castShadow = true;
          o.frustumCulled = false;
          solidify(o);
          const m = o.material;
          if (m && m.alphaTest > 0) m.transparent = false;
        });
        MH[name] = { name, scene: g.scene, sex: name[0] === 'm' ? 'male' : 'female', rig: null, clips: {}, map: MH_MAP };
      } catch (e) { console.warn('beach person failed to load', name, e); }
    }
    mhDone = true;
  })();
  return mhLoading;
}
function pickMh(sex) {
  const pool = Object.keys(MH).filter(n => MH[n].sex === sex);
  return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
}
