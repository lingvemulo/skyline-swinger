import React, { useRef, useEffect, useState, useCallback } from 'react';
import * as THREE from 'three';
import { buildHero, OUTFITS } from './hero.js';
import { loadRealHero } from './hero-real.js';
import { loadPeople, peopleReady, makeRealPerson, randomCivilian, loadRocketbox, rocketboxCount, loadBeachPeople, mhCount, beachLoaded } from './people.js';
import { metalMaterial, setMetalEnv, setSkyEnv } from './surfaces.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createBosses, ARENA } from './bosses.js';
import { mountChat } from './chat/chat-ui.js';
import { createStory, MISSIONS, normalizeProgress } from './story.js';
import { createNami } from './nami.js';
import { footprintTexture } from './mud.js';
import { makeCabin, CABIN } from './cabin.js';
import { createHouse, onHousePlot } from './house.js';
import { PERKS, perkById, normalizePerks, clock as clockText } from './perks.js';
import { createSky, useRichColours, HAZE, WATER } from './sky.js';
import { loadCarModels, dressCar, randomCarKind } from './cars.js';
import { createOutskirts } from './outskirts.js';
import { createFocus, REWARDS, FOCUS_SEGMENTS } from './focus.js';
import { BUILDING_TYPES, FLOOR_H, createInteriors, updateElevatorDoors, collideInterior, interiorGroundBelow } from './interiors.js';

// Age-rating badges (Max's request). Our own designs, styled like European / American game ratings;
// NOT the official PEGI/ESRB logos (the game isn't officially rated).
const RATING_REASONS = 'Mild violence · Mild blood · Toilet humour';
function RatingBadges({ size = 1, reasons = true, style }) {
  const s = (n) => Math.round(n * size);
  return (
    <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: s(6), pointerEvents: 'none', userSelect: 'none', ...style }}>
      <div style={{ display: 'flex', gap: s(10), alignItems: 'stretch' }}>
        <div style={{
          width: s(56), height: s(68), borderRadius: s(6), background: '#f59e0b', border: `${s(3)}px solid #fff`,
          boxShadow: '0 2px 6px rgba(0,0,0,0.4)', display: 'flex', flexDirection: 'column', alignItems: 'center',
          justifyContent: 'center', color: '#fff', fontFamily: 'Arial, Helvetica, sans-serif', lineHeight: 1
        }}>
          <div style={{ fontSize: s(34), fontWeight: 900 }}>12</div>
          <div style={{ fontSize: s(9), fontWeight: 'bold', letterSpacing: s(1), marginTop: s(4) }}>AGE</div>
        </div>
        <div style={{
          width: s(50), height: s(68), borderRadius: s(3), background: '#fff', border: `${s(3)}px solid #111`,
          boxShadow: '0 2px 6px rgba(0,0,0,0.4)', display: 'flex', flexDirection: 'column', overflow: 'hidden',
          color: '#111', fontFamily: 'Arial, Helvetica, sans-serif', lineHeight: 1
        }}>
          <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: s(38), fontWeight: 900 }}>T</div>
          <div style={{ background: '#111', color: '#fff', fontSize: s(10), fontWeight: 'bold', textAlign: 'center', padding: `${s(3)}px 0`, letterSpacing: s(1) }}>TEEN</div>
        </div>
      </div>
      {reasons && (
        <div style={{ fontSize: s(11), color: '#fff', opacity: 0.85, fontWeight: 'bold', textShadow: '0 1px 2px #000' }}>{RATING_REASONS}</div>
      )}
    </div>
  );
}

export default function SkylineSwingerMobile() {
  const mountRef = useRef(null);
  const containerRef = useRef(null);
  const stickRef = useRef(null);
  const webBtnRef = useRef(null);
  const jumpBtnRef = useRef(null);
  const zipRef = useRef(null);
  const carRef = useRef(null); // { toggle() } get in / out of a car
  const [carUi, setCarUi] = useState(null); // 'near' | 'drive' | null
  const [homeUi, setHomeUi] = useState(null); // what the WEB button does while Carl is in his house
  const [swimUi, setSwimUi] = useState(null); // { air: 0-100, under } while Carl swims
  const [kissUi, setKissUi] = useState(false); // Nami is right next to Carl
  const zoomRef = useRef(null); // { by(f), scope() } from the game loop
  const [scopeZoom, setScopeZoom] = useState(0); // 0 = binoculars off, else the magnification shown
  const fightBtnRef = useRef(null);
  const speedFxRef = useRef(null);
  const audioCtxRef = useRef(null);
  const elevatorGoRef = useRef(null);
  const elevatorPanelRef = useRef(null);
  const miniMapRef = useRef(null);
  const applyOutfitRef = useRef(null);
  const wardrobePanelRef = useRef(null);
  const wardrobeBtnRef = useRef(null);
  const [started, setStarted] = useState(false);
  const [score, setScore] = useState(0);
  const [defeated, setDefeated] = useState(0);
  const [health, setHealth] = useState(100);
  const [message, setMessage] = useState('');
  const [hitFlash, setHitFlash] = useState(false);
  const [fatalError, setFatalError] = useState(null);
  const isTouch = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches; // shown on screen so device-only bugs can be read off
  const [elevatorFloor, setElevatorFloor] = useState(null); // floor index while standing in an elevator
  const [indoors, setIndoorsUI] = useState(false);
  // Wardrobe: chosen outfit + mask, and which outfits are unlocked. Saved in
  // this browser only (localStorage), so progress survives a page reload.
  const loadSave = () => {
    try { return JSON.parse(localStorage.getItem('skyline-swinger-save') || '{}'); } catch (e) { return {}; }
  };
  const [save, setSave] = useState(() => {
    const s0 = loadSave();
    return { outfit: s0.outfit || 'classic', mask: s0.mask !== false, unlocked: s0.unlocked || [], bossesBeaten: s0.bossesBeaten || [], story: normalizeProgress(s0.story), storyOn: s0.storyOn !== false, perks: normalizePerks(s0.perks) };
  });
  const [wardrobeOpen, setWardrobeOpen] = useState(false);
  // Full screen: real Fullscreen API where the browser has it (iPad, Android,
  // laptops); iPhone Safari doesn't, so there we fill the window and explain
  // Add to Home Screen (which opens full screen, no Safari bars).
  const isStandalone = typeof window !== 'undefined' && (window.navigator.standalone ||
    (window.matchMedia && (window.matchMedia('(display-mode: fullscreen)').matches || window.matchMedia('(display-mode: standalone)').matches)));
  const canRealFullscreen = typeof document !== 'undefined' && !!(document.fullscreenEnabled || document.webkitFullscreenEnabled);
  const [bigScreen, setBigScreen] = useState(() => {
    try { return isStandalone || localStorage.getItem('skyline-swinger-big') === '1'; } catch (e) { return !!isStandalone; }
  });
  const [homeTip, setHomeTip] = useState(false);
  // short screens (a phone turned sideways): smaller mini-map so the buttons fit
  const [shortScreen, setShortScreen] = useState(false);
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setShortScreen(el.clientHeight < 470));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => { try { localStorage.setItem('skyline-swinger-big', bigScreen ? '1' : '0'); } catch (e) { /* private mode */ } }, [bigScreen]);
  useEffect(() => {
    const onFs = () => { if (!(document.fullscreenElement || document.webkitFullscreenElement)) setBigScreen(isStandalone || false); };
    document.addEventListener('fullscreenchange', onFs);
    document.addEventListener('webkitfullscreenchange', onFs);
    return () => { document.removeEventListener('fullscreenchange', onFs); document.removeEventListener('webkitfullscreenchange', onFs); };
  }, [isStandalone]);
  const toggleFullscreen = () => {
    const inFs = document.fullscreenElement || document.webkitFullscreenElement;
    if (inFs) {
      (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      setBigScreen(false);
      return;
    }
    if (bigScreen && !canRealFullscreen) { setBigScreen(isStandalone || false); return; }
    setBigScreen(true);
    if (canRealFullscreen) {
      const el = document.documentElement;
      const p = (el.requestFullscreen || el.webkitRequestFullscreen).call(el);
      if (p && p.then) p.then(() => { try { screen.orientation.lock('landscape').catch(() => {}); } catch (e) { /* not supported */ } }).catch(() => {});
    } else if (!isStandalone) {
      let seen = false;
      try { seen = localStorage.getItem('skyline-swinger-hometip') === '1'; localStorage.setItem('skyline-swinger-hometip', '1'); } catch (e) { /* private mode */ }
      if (!seen) setHomeTip(true);
    }
  };
  // story mode: UI state pushed from story.js (movie scene, phone call, mission HUD, results)
  const [storyUi, setStoryUi] = useState({ cut: null, call: null, hud: null, result: null, banner: null });
  const [storyHud, setStoryHud] = useState(null); // story fight health bar (e.g. Shadow Ninja)
  const [storyOpen, setStoryOpen] = useState(false);
  const [perksOpen, setPerksOpen] = useState(false);
  const storyRef = useRef(null);
  const namiRef = useRef(null);
  const [namiUi, setNamiUi] = useState({ call: null, chat: null });
  useEffect(() => {
    document.body.classList.toggle('ss-movie', !!storyUi.cut || storyOpen);
  }, [storyUi.cut, storyOpen]);
  const [bossHud, setBossHud] = useState(null);
  const [danger, setDanger] = useState(false);
  const [useHint, setUseHint] = useState(null); // e.g. 'Lights off' when standing by a switch
  const dodgeRef = useRef(null);
  const dodgeBtnRef = useRef(null);
  const saveRef = useRef(save);
  saveRef.current = save;
  const bossDefeatedRef = useRef(null);
  const [unlockToast, setUnlockToast] = useState('');
  const outfitRef = useRef({ id: save.outfit, mask: save.mask });
  // chat button (Lobby quick-chat + private rooms) — plain DOM, lives outside the game container
  useEffect(() => {
    const chat = mountChat({ game: 'skyline', position: { left: '10px', top: 'calc(50% - 23px)' } });
    return () => chat.destroy();
  }, []);
  useEffect(() => {
    try { localStorage.setItem('skyline-swinger-save', JSON.stringify(save)); } catch (e) { /* private mode */ }
    outfitRef.current = { id: save.outfit, mask: save.mask };
    if (applyOutfitRef.current) applyOutfitRef.current(save.outfit, save.mask);
  }, [save]);
  const isUnlocked = (o) => !o.unlock || save.unlocked.includes(o.id);
  const unlockOutfit = useCallback((id) => {
    setSave(s => {
      if (s.unlocked.includes(id)) return s;
      const o = OUTFITS.find(x => x.id === id);
      setUnlockToast(`New outfit unlocked: ${o.name}!`);
      setTimeout(() => setUnlockToast(''), 3500);
      return { ...s, unlocked: [...s.unlocked, id] };
    });
  }, []);
  useEffect(() => { if (defeated >= 10) unlockOutfit('midnight'); }, [defeated, unlockOutfit]);
  bossDefeatedRef.current = (types, rematch) => {
    setSave(s => ({ ...s, bossesBeaten: Array.from(new Set([...s.bossesBeaten, ...types])) }));
    for (const ty of types) unlockOutfit(ty);
    if (rematch) {
      setUnlockToast('CHAMPION! You beat both bosses at once!');
      setTimeout(() => setUnlockToast(''), 4000);
    }
  };
  useEffect(() => { if (score >= 40) unlockOutfit('gold'); }, [score, unlockOutfit]);

  // ---------- Focus Charge HUD ----------
  const focusRef = useRef(null); // the game's focus object (press, spend)
  const focusBtnRef = useRef(null);
  const focusRingRef = useRef(null);
  const focusCueRef = useRef(null);
  const focusFillRef = useRef(null); // inner bar of the meter segment being charged
  const [focusHud, setFocusHud] = useState({ meter: 0, superSwing: false, shield: false, stealth: false, cycles: 0 });
  const toast = (text, ms = 2500) => { setUnlockToast(text); setTimeout(() => setUnlockToast(''), ms); };

  // ---------- Mission Control: adult-only switch for Focus requirements ----------
  // Long-press the Orbs/Voltbots box for 3 s. The first time on a device it asks
  // for a new code; after that the right code toggles Focus requirements and a
  // wrong one just closes. Only a SHA-256 hash of the code is stored (this
  // device only) — it stops casual guessing, not someone with dev tools.
  const MC_HASH_KEY = 'skyline-swinger-mc';
  const FOCUS_REQ_KEY = 'skyline-swinger-focus-req';
  const [focusRequired, setFocusRequired] = useState(() => {
    try { return localStorage.getItem(FOCUS_REQ_KEY) !== '0'; } catch (e) { return true; }
  });
  const focusRequiredRef = useRef(focusRequired);
  focusRequiredRef.current = focusRequired;
  const [mc, setMc] = useState(null); // null, or { setup, note }
  const mcPressRef = useRef(null);
  const mcCodeRef = useRef(null);
  const mcCode2Ref = useRef(null);
  const mcPressStart = (e) => {
    e.stopPropagation();
    clearTimeout(mcPressRef.current);
    mcPressRef.current = setTimeout(() => {
      let has = false;
      try { has = !!localStorage.getItem(MC_HASH_KEY); } catch (err) { /* private mode */ }
      setMc({ setup: !has, note: '' });
    }, 3000);
  };
  const mcPressEnd = () => clearTimeout(mcPressRef.current);
  const mcInputStyle = {
    width: '100%', boxSizing: 'border-box', padding: '9px 10px', marginBottom: 8, borderRadius: 10, fontSize: 16,
    border: '1.5px solid rgba(255,255,255,0.3)', background: 'rgba(255,255,255,0.08)', color: '#fff'
  };
  const mcHash = async (code) => {
    const bytes = new TextEncoder().encode('skyline-mission-control:' + code);
    const buf = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
  };
  const mcSubmit = async () => {
    const code = (mcCodeRef.current && mcCodeRef.current.value || '').trim();
    const code2 = (mcCode2Ref.current && mcCode2Ref.current.value || '').trim();
    if (!mc) return;
    if (mc.setup) {
      if (code.length < 4) { setMc({ setup: true, note: 'Use at least 4 characters.' }); return; }
      if (code !== code2) { setMc({ setup: true, note: "The two codes don't match." }); return; }
    }
    setMc(null);
    if (!code || !(window.crypto && crypto.subtle)) return;
    const h = await mcHash(code);
    if (mc.setup) {
      try { localStorage.setItem(MC_HASH_KEY, h); } catch (e) { return; }
      toast('Mission Control code saved');
      return;
    }
    let saved = null;
    try { saved = localStorage.getItem(MC_HASH_KEY); } catch (e) { /* private mode */ }
    if (h !== saved) return; // wrong code: close quietly, no hint
    const next = !focusRequiredRef.current;
    setFocusRequired(next);
    try { localStorage.setItem(FOCUS_REQ_KEY, next ? '1' : '0'); } catch (e) { /* private mode */ }
    toast(next ? 'Mission Control: Focus requirements ON' : 'Mission Control: Focus requirements OFF');
  };

  const startGame = useCallback(() => {
    // Create/resume the AudioContext synchronously inside this click handler —
    // iOS Safari only allows audio playback to start within a real user gesture.
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        if (!audioCtxRef.current) audioCtxRef.current = new AC();
        if (audioCtxRef.current.state === 'suspended') audioCtxRef.current.resume();
      }
    } catch (e) { /* audio unsupported — game still works silently */ }
    setStarted(true);
  }, []);

  useEffect(() => {
    if (!started || !mountRef.current) return;

    const mount = mountRef.current;
    let animationId;
    const clock = new THREE.Clock();
    const audioCtx = audioCtxRef.current;

    // ---------- Scene ----------
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(HAZE);
    scene.fog = new THREE.Fog(HAZE, 130, 540);

    const camera = new THREE.PerspectiveCamera(72, mount.clientWidth / mount.clientHeight, 0.1, 1000);
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch (err) {
      // e.g. Chrome with "Use graphics acceleration" off: no WebGL at all
      setFatalError(
        "This browser can't show 3D graphics right now (WebGL is switched off).\n\n" +
        'Chrome: Settings → System → turn on "Use graphics acceleration when available", then click Relaunch.\n' +
        'Or open the game in Safari.\n\n' + navigator.userAgent
      );
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputEncoding = THREE.sRGBEncoding;
    useRichColours(THREE, renderer);
    renderer.toneMappingExposure = 1.05;
    mount.appendChild(renderer.domElement);
    // soft reflections for metal (robots, the Mech); only metal uses it
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      setMetalEnv(pmrem.fromScene(new RoomEnvironment(), 0.04).texture);
      pmrem.dispose();
    } catch (e) { /* no reflections on very old devices */ }
    // surface GPU problems that otherwise only leave a black screen
    renderer.debug.onShaderError = (gl, program, vs, fs) => {
      const log = (gl.getShaderInfoLog(fs) || gl.getShaderInfoLog(vs) || gl.getProgramInfoLog(program) || '').slice(0, 300);
      reportError('shader', new Error(log || 'shader failed to compile'));
    };
    renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      reportError('webgl', new Error('WebGL context lost (graphics chip gave up)'));
    });

    // Golden-afternoon sky, sun, clouds and the reflections of them (sky.js)
    const skyKit = createSky(THREE, scene, renderer);
    setSkyEnv(skyKit.envTex);

    const hemi = new THREE.HemisphereLight(0xdbe4f2, 0xb8977a, 2.3);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffc98a, 3.4);
    sun.castShadow = true;
    sun.shadow.camera.left = -140;
    sun.shadow.camera.right = 140;
    sun.shadow.camera.top = 140;
    sun.shadow.camera.bottom = -140;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.normalBias = 0.25;
    scene.add(sun, sun.target);
    skyKit.aimSun(sun, new THREE.Vector3());

    const CITY_SIZE = 260;

    // Procedural asphalt texture with lane markings for a more realistic street surface
    function makeRoadTexture() {
      const c = document.createElement('canvas');
      c.width = 256; c.height = 256;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#7d7b79';
      ctx.fillRect(0, 0, 256, 256);
      // subtle noise speckle
      for (let i = 0; i < 900; i++) {
        const shade = 85 + Math.random() * 65;
        ctx.fillStyle = `rgba(${shade},${shade + 4},${shade + 8},0.5)`;
        ctx.fillRect(Math.random() * 256, Math.random() * 256, 1.5, 1.5);
      }
      // lane marking
      ctx.fillStyle = 'rgba(230,220,180,0.55)';
      ctx.fillRect(122, 0, 6, 256);
      return c;
    }
    const roadCanvas = makeRoadTexture();
    const roadTexture = new THREE.CanvasTexture(roadCanvas);
    roadTexture.colorSpace = THREE.SRGBColorSpace;
    roadTexture.anisotropy = 4;
    roadTexture.wrapS = THREE.RepeatWrapping;
    roadTexture.wrapT = THREE.RepeatWrapping;
    roadTexture.repeat.set(CITY_SIZE / 6, CITY_SIZE / 6);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(CITY_SIZE * 2, CITY_SIZE * 2),
      new THREE.MeshStandardMaterial({ map: roadTexture, roughness: 0.95, metalness: 0.05 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    // Shared procedural window-lit facade texture for buildings
    // Two canvases share one window layout: the colour map (light wall, dark
    // glass) and an emissive map (black except lit windows) so lit windows
    // glow instead of being darkened by the building tint.
    // A third canvas says how shiny each spot is: walls are rough, glass is a mirror
    // (green = roughness, blue = metalness, as three.js reads them).
    function canvasTexture(c, colour) {
      const t = new THREE.CanvasTexture(c);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 4;
      if (colour) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    }
    function makeFacadeTextures() {
      const mk = (fill) => {
        const c = document.createElement('canvas');
        c.width = 256; c.height = 512;
        const x = c.getContext('2d');
        x.fillStyle = fill; x.fillRect(0, 0, 256, 512);
        return [c, x];
      };
      const [c, ctx] = mk('#f1ece4'), [e, ectx] = mk('#000'), [s, sctx] = mk('rgb(0,225,0)');
      const cols = 4, rows = 4, cw = 256 / cols, rh = 512 / rows;
      for (let i = 0; i < 1500; i++) { // faint plaster grain
        ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(70,50,30,0.07)';
        ctx.fillRect(Math.random() * 256, Math.random() * 512, 2, 2);
      }
      for (let r = 0; r < rows; r++) {
        ctx.fillStyle = 'rgba(60,45,35,0.22)'; ctx.fillRect(0, r * rh, 256, 3); // floor line
        for (let col = 0; col < cols; col++) {
          const lit = Math.random() < 0.18;
          const x = col * cw + cw * 0.16, y = r * rh + rh * 0.2, ww = cw * 0.68, wh = rh * 0.6;
          ctx.fillStyle = 'rgba(40,30,25,0.55)'; ctx.fillRect(x - 3, y - 3, ww + 6, wh + 6); // frame
          ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fillRect(x - 5, y + wh + 3, ww + 10, 5); // sill
          const v = 150 + Math.random() * 50;
          ctx.fillStyle = `rgb(${v * 0.82},${v * 0.95},${v * 1.1})`; ctx.fillRect(x, y, ww, wh);
          sctx.fillStyle = `rgb(0,${18 + Math.random() * 22},235)`; sctx.fillRect(x, y, ww, wh);
          ctx.fillStyle = 'rgba(40,30,25,0.8)'; ctx.fillRect(x + ww / 2 - 1.5, y, 3, wh); // middle bar
          sctx.fillStyle = 'rgb(0,200,0)'; sctx.fillRect(x + ww / 2 - 1.5, y, 3, wh);
          if (lit) { ectx.fillStyle = '#ffc870'; ectx.fillRect(x, y, ww, wh); }
        }
      }
      return [c, e, s];
    }
    const [facadeCanvas, facadeEmissiveCanvas, facadeShineCanvas] = makeFacadeTextures();
    const facadeTexture = canvasTexture(facadeCanvas, true);
    const facadeEmissiveTexture = canvasTexture(facadeEmissiveCanvas, true);
    const facadeShineTexture = canvasTexture(facadeShineCanvas, false);

    // Procedural mullion-grid texture for glass-tower facades — regular dark
    // grid lines over a cool glass tint, distinct from the lit-window concrete look
    function makeGlassTexture() {
      const c = document.createElement('canvas');
      c.width = 256; c.height = 512;
      const ctx = c.getContext('2d');
      const cols = 5, rows = 6, cw = 256 / cols, rh = 512 / rows;
      for (let r = 0; r < rows; r++) for (let col = 0; col < cols; col++) {
        const v = 200 + Math.random() * 45;
        ctx.fillStyle = `rgb(${v * 0.78},${v * 0.92},${v})`;
        ctx.fillRect(col * cw, r * rh, cw, rh);
      }
      ctx.fillStyle = '#2b3946';
      for (let col = 0; col <= cols; col++) ctx.fillRect(col * cw - 2, 0, 4, 512);
      for (let r = 0; r <= rows; r++) ctx.fillRect(0, r * rh - 3, 256, 6);
      return c;
    }
    const glassTexture = canvasTexture(makeGlassTexture(), true);

    // ---------- City ----------
    const buildings = [];
    // Solid pieces on top of buildings (setback towers, stair huts, water
    // tanks, antennas): walls stop you and you can stand on them, but they're
    // kept out of `buildings` so missions don't treat them as whole buildings.
    // Huts/tanks/antennas use invisible boxes the size of the visible shapes.
    const roofParts = [];
    const roofBoxMat = new THREE.MeshBasicMaterial({ visible: false });
    function addRoofBox(x, bottom, z, w, h, d) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), roofBoxMat);
      m.position.set(x, bottom + h / 2, z);
      m.updateMatrixWorld(true);
      roofParts.push(m);
      return m;
    }
    // { type, building, doorPos, streetSpawn, exitYaw, hutDoorPos, roofSpawn } — one per building
    const enterables = [];
    function buildingColor() {
      const palette = [0xe8cfa6, 0xd9a47c, 0xc48c74, 0xf0e4d0, 0xb9c4cc, 0x9fb3a8, 0xe3b7a0, 0xa88f78]; // sand, peach, terracotta, cream, stone, sage
      return palette[Math.floor(Math.random() * palette.length)];
    }
    for (let x = -CITY_SIZE + 30; x < CITY_SIZE - 30; x += 22) {
      for (let z = -CITY_SIZE + 30; z < CITY_SIZE - 30; z += 22) {
        if (Math.random() < 0.35) continue;
        if (Math.abs(x) < 14 && Math.abs(z) < 14) continue;
        if (Math.hypot(x - ARENA.x, z - ARENA.z) < ARENA.r + 12) continue; // boss arena plaza
        const w = 8 + Math.random() * 7, d = 8 + Math.random() * 7, h = 14 + Math.random() * 60;
        const isGlass = Math.random() < 0.3;

        const tex = (isGlass ? glassTexture : facadeTexture).clone();
        tex.needsUpdate = true;
        tex.repeat.set(Math.max(1, Math.round(w / 8)), Math.max(1, Math.round(h / 12)));
        let shineTex = null;
        let emissiveTex = null;
        if (!isGlass) {
          emissiveTex = facadeEmissiveTexture.clone();
          emissiveTex.needsUpdate = true;
          emissiveTex.repeat.copy(tex.repeat);
          shineTex = facadeShineTexture.clone();
          shineTex.needsUpdate = true;
          shineTex.repeat.copy(tex.repeat);
        }
        const facadeMat = isGlass
          ? new THREE.MeshStandardMaterial({ map: tex, color: 0xcfe4f2, roughness: 0.07, metalness: 0.95, envMap: skyKit.envTex, envMapIntensity: 1.1 })
          : new THREE.MeshStandardMaterial({
              map: tex, color: buildingColor(), roughness: 1, metalness: 1, roughnessMap: shineTex, metalnessMap: shineTex,
              envMap: skyKit.envTex, envMapIntensity: 1,
              emissiveMap: emissiveTex, emissive: 0xffffff, emissiveIntensity: 0.45
            });
        const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), facadeMat);
        b.position.set(x + (Math.random() - 0.5) * 6, h / 2, z + (Math.random() - 0.5) * 6);
        b.castShadow = true;
        b.receiveShadow = true;
        scene.add(b);
        buildings.push(b);

        const trim = new THREE.Mesh(
          new THREE.BoxGeometry(w * 1.02, 0.6, d * 1.02),
          new THREE.MeshStandardMaterial({ color: 0x1e2836, roughness: 0.6, metalness: 0.3 })
        );
        trim.position.set(b.position.x, h + 0.3, b.position.z);
        scene.add(trim);
        b.userData.trim = trim;

        // foundation band grounds the building against the street
        const base = new THREE.Mesh(
          new THREE.BoxGeometry(w * 1.06, 0.5, d * 1.06),
          new THREE.MeshStandardMaterial({ color: 0x1a2028, roughness: 0.9, metalness: 0.1 })
        );
        base.position.set(b.position.x, 0.25, b.position.z);
        base.receiveShadow = true;
        scene.add(base);

        // rooftop detail — antenna or water tank, breaks up the skyline silhouette
        // (the +x/+z roof corner is kept clear for the rooftop stair hut added below)
        const roofRand = Math.random();
        if (roofRand < 0.25) {
          const antenna = new THREE.Mesh(
            new THREE.CylinderGeometry(0.08, 0.1, 4 + Math.random() * 3, 6),
            new THREE.MeshStandardMaterial({ color: 0x2a2f38, roughness: 0.6, metalness: 0.4 })
          );
          antenna.position.set(b.position.x, h + 2, b.position.z);
          scene.add(antenna);
          b.userData.decor = [antenna];
          b.userData.decorSolids = [addRoofBox(b.position.x, h, b.position.z, 0.4, 2 + antenna.geometry.parameters.height / 2, 0.4)];
        } else if (roofRand < 0.45) {
          const tankGrp = new THREE.Group();
          const tankMat = new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 0.8, metalness: 0.1 });
          const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 1.6, 10), tankMat);
          tank.position.y = 1.3;
          tankGrp.add(tank);
          const cone = new THREE.Mesh(new THREE.ConeGeometry(1.3, 0.8, 10), tankMat);
          cone.position.y = 2.5;
          tankGrp.add(cone);
          tankGrp.position.set(b.position.x - w / 4, h + 0.6, b.position.z - d / 4);
          scene.add(tankGrp);
          b.userData.decor = [tankGrp];
          b.userData.decorSolids = [addRoofBox(tankGrp.position.x, h, tankGrp.position.z, 2.4, 3.3, 2.4)];
        } else if (roofRand < 0.6 && h > 30) {
          // setback tier — a smaller second tower stacked on top, common on real skyscrapers
          const w2 = Math.min(w * (0.4 + Math.random() * 0.3), w - 6.2);
          const d2 = Math.min(d * (0.4 + Math.random() * 0.3), d - 6.2);
          const h2 = 6 + Math.random() * 14;
          const tier = new THREE.Mesh(new THREE.BoxGeometry(w2, h2, d2), facadeMat);
          tier.position.set(b.position.x, h + h2 / 2, b.position.z);
          // plain wall colour on its roof instead of windows
          const tuv = tier.geometry.attributes.uv;
          for (let i = 8; i < 12; i++) tuv.setXY(i, 0.004, 0.02);
          tier.castShadow = true;
          scene.add(tier);
          b.userData.decor = [tier];
          tier.updateMatrixWorld(true);
          roofParts.push(tier);
          b.userData.decorSolids = [tier];
        }
      }
    }


    // ---------- Building entrances ----------
    // Every building gets a walk-in entrance on the side with the most open
    // street in front of it, leading to a 3-floor interior of one of the
    // building types (see "Building interiors" below), plus a rooftop stair
    // hut whose door connects to the top floor. Each entrance part is one
    // InstancedMesh across the whole city to keep draw calls low on iPad.
    const TYPE_STYLE = {
      hotel: { name: 'HOTEL', color: '#ffb347' },
      apartment: { name: 'APARTMENTS', color: '#7bd389' },
      shop: { name: 'SHOP', color: '#ff6b9a' },
      office: { name: 'OFFICE', color: '#6bb7ff' },
    };
    const DIRS = [[0, 1], [0, -1], [1, 0], [-1, 0]]; // outward normals (x, z)
    function openGap(b, nx, nz) {
      const p = b.geometry.parameters;
      const hw = p.width / 2, hd = p.depth / 2;
      const face = nx ? b.position.x + nx * hw : b.position.z + nz * hd;
      let gap = CITY_SIZE - Math.abs(face);
      for (const o of buildings) {
        if (o === b) continue;
        const op = o.geometry.parameters;
        const ohw = op.width / 2, ohd = op.depth / 2;
        if (nx) {
          if (Math.abs(o.position.z - b.position.z) > hd + ohd) continue; // not in this lane
          const near = o.position.x - nx * ohw;
          const g = (near - face) * nx;
          if (g > -0.5 && g < gap) gap = Math.max(0, g);
        } else {
          if (Math.abs(o.position.x - b.position.x) > hw + ohw) continue;
          const near = o.position.z - nz * ohd;
          const g = (near - face) * nz;
          if (g > -0.5 && g < gap) gap = Math.max(0, g);
        }
      }
      return gap;
    }
    function makeSignTexture(text, color) {
      const c = document.createElement('canvas');
      c.width = 512; c.height = 128;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#141a24';
      ctx.fillRect(0, 0, 512, 128);
      ctx.strokeStyle = color;
      ctx.lineWidth = 8;
      ctx.strokeRect(6, 6, 500, 116);
      ctx.fillStyle = color;
      ctx.font = 'bold 70px -apple-system, Helvetica, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 256, 68);
      return new THREE.CanvasTexture(c);
    }
    function makeGlowTexture() {
      const c = document.createElement('canvas');
      c.width = 128; c.height = 128;
      const ctx = c.getContext('2d');
      const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,214,140,0.85)');
      g.addColorStop(1, 'rgba(255,214,140,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);
      return new THREE.CanvasTexture(c);
    }
    {
      const entries = buildings.map((b) => {
        const p = b.geometry.parameters;
        let best = DIRS[0], bestGap = -1;
        for (const dir of DIRS) {
          const g = openGap(b, dir[0], dir[1]) + Math.random() * 0.5; // random tie-break
          if (g > bestGap) { bestGap = g; best = dir; }
        }
        const [nx, nz] = best;
        const face = new THREE.Vector3(
          b.position.x + nx * p.width / 2, 0, b.position.z + nz * p.depth / 2
        );
        const type = BUILDING_TYPES[Math.floor(Math.random() * BUILDING_TYPES.length)];
        const hutX = b.position.x + p.width / 2 - 1.6, hutZ = b.position.z + p.depth / 2 - 1.6;
        enterables.push({
          type,
          building: b,
          doorPos: new THREE.Vector3(face.x + nx * 0.8, 1.5, face.z + nz * 0.8),
          streetSpawn: new THREE.Vector3(face.x + nx * 3.6, 1.5, face.z + nz * 3.6),
          // camera looks along the street (parallel to the facade) so it isn't
          // left inside the building behind the hero
          exitYaw: Math.atan2(-nx, -nz) + (Math.random() < 0.5 ? 1 : -1) * Math.PI / 2,
          hutDoorPos: new THREE.Vector3(hutX, p.height + 1.5, hutZ - 2.1),
          roofSpawn: new THREE.Vector3(hutX, p.height + 1.5, hutZ - 4.6),
        });
        return { face, rotY: Math.atan2(nx, nz), type, hutX, hutZ, top: p.height };
      });

      const m4 = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const up = new THREE.Vector3(0, 1, 0);
      const one = new THREE.Vector3(1, 1, 1);
      // place a part given in entrance-local coords (+z = out of the building)
      function partMatrix(e, lx, ly, lz, rotX = 0) {
        q.setFromAxisAngle(up, e.rotY);
        if (rotX) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), rotX));
        const off = new THREE.Vector3(lx, ly, lz).applyAxisAngle(up, e.rotY);
        return m4.compose(off.add(e.face), q, one);
      }
      function instanced(geo, mat, list, place) {
        const im = new THREE.InstancedMesh(geo, mat, list.length);
        list.forEach((e, i) => im.setMatrixAt(i, place(e)));
        im.instanceMatrix.needsUpdate = true;
        im.frustumCulled = false; // instances span the whole city
        scene.add(im);
        return im;
      }
      const frameMat = new THREE.MeshStandardMaterial({ color: 0x1b2028, roughness: 0.5, metalness: 0.6 });
      const glassDoorMat = new THREE.MeshBasicMaterial({ color: 0xffe4a8 });
      instanced(new THREE.BoxGeometry(4.4, 3.8, 0.3), frameMat, entries, e => partMatrix(e, 0, 1.9, 0.15));
      instanced(new THREE.PlaneGeometry(3.4, 3.1), glassDoorMat, entries, e => partMatrix(e, 0, 1.55, 0.32));
      instanced(new THREE.BoxGeometry(0.1, 3.1, 0.06), frameMat, entries, e => partMatrix(e, 0, 1.55, 0.34));
      const glowMat = new THREE.MeshBasicMaterial({
        map: makeGlowTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending
      });
      instanced(new THREE.PlaneGeometry(7, 5), glowMat, entries, e => partMatrix(e, 0, 0.04, 2.2, -Math.PI / 2));
      for (const type of BUILDING_TYPES) {
        const list = entries.filter(e => e.type === type);
        if (!list.length) continue;
        const col = TYPE_STYLE[type].color;
        const awningMat = new THREE.MeshStandardMaterial({
          color: col, emissive: col, emissiveIntensity: 0.35, roughness: 0.6
        });
        instanced(new THREE.BoxGeometry(5.2, 0.25, 2.4), awningMat, list, e => partMatrix(e, 0, 4.0, 1.2));
        const signMat = new THREE.MeshBasicMaterial({ map: makeSignTexture(TYPE_STYLE[type].name, col) });
        instanced(new THREE.PlaneGeometry(4.2, 1.05), signMat, list, e => partMatrix(e, 0, 4.9, 0.34));
      }

      // rooftop stair huts (door faces -z)
      const hutMat = new THREE.MeshStandardMaterial({ color: 0x4b525c, roughness: 0.85 });
      const hutDoorMat = new THREE.MeshBasicMaterial({ color: 0xffd68a });
      const huts = instanced(new THREE.BoxGeometry(2.6, 3, 2.6), hutMat, entries,
        e => m4.compose(new THREE.Vector3(e.hutX, e.top + 1.5, e.hutZ), q.identity(), one));
      huts.castShadow = true;
      for (const e of entries) addRoofBox(e.hutX, e.top, e.hutZ, 2.6, 3, 2.6);
      instanced(new THREE.PlaneGeometry(1.4, 2.3), hutDoorMat, entries,
        e => m4.compose(new THREE.Vector3(e.hutX, e.top + 1.15, e.hutZ - 1.32), q.setFromAxisAngle(up, Math.PI), one));
    }

    // ---------- Boss arenas ----------
    // Plaza arena for the Rage Brute: stone paving ringed by pillars with torches.
    {
      const tileTex = new THREE.TextureLoader().load('/textures/large_grey_tiles.jpg');
      tileTex.wrapS = tileTex.wrapT = THREE.RepeatWrapping;
      tileTex.repeat.set(24, 24);
      tileTex.colorSpace = THREE.SRGBColorSpace;
      const floor = new THREE.Mesh(
        new THREE.CircleGeometry(ARENA.r + 2, 64),
        new THREE.MeshStandardMaterial({ map: tileTex, color: 0xcfc4b0, roughness: 0.8 })
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.set(ARENA.x, 0.03, ARENA.z);
      floor.receiveShadow = true;
      scene.add(floor);
      const ring = new THREE.Mesh(new THREE.RingGeometry(ARENA.r - 0.4, ARENA.r + 0.4, 96),
        new THREE.MeshBasicMaterial({ color: 0xb02a2a, side: THREE.DoubleSide }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(ARENA.x, 0.05, ARENA.z);
      scene.add(ring);
      const pillarMat = new THREE.MeshStandardMaterial({ color: 0x8d8478, roughness: 0.9 });
      const fireMat = new THREE.MeshBasicMaterial({ color: 0xffa040 });
      const bannerMat = new THREE.MeshStandardMaterial({ color: 0x9b1c1c, roughness: 0.8, side: THREE.DoubleSide });
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const px = ARENA.x + Math.cos(a) * (ARENA.r + 3), pz = ARENA.z + Math.sin(a) * (ARENA.r + 3);
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 9, 10), pillarMat);
        pillar.position.set(px, 4.5, pz);
        pillar.castShadow = true;
        scene.add(pillar);
        const fire = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.4, 8), fireMat);
        fire.position.set(px, 9.7, pz);
        scene.add(fire);
        const banner = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 4), bannerMat);
        banner.position.set(px - Math.cos(a) * 1.0, 5.5, pz - Math.sin(a) * 1.0);
        banner.lookAt(ARENA.x, 5.5, ARENA.z);
        scene.add(banner);
      }
    }
    // Helipad on the tallest building for the Stone Titan: a wide platform
    // that overhangs the roof. Pushed into `buildings` so the hero can stand
    // on it and web-swing to it.
    const bossRoof = (() => {
      let tallest = buildings[0];
      for (const b of buildings) if (b.geometry.parameters.height > tallest.geometry.parameters.height) tallest = b;
      for (const m of tallest.userData.decor || []) scene.remove(m);
      for (const m of tallest.userData.decorSolids || []) roofParts.splice(roofParts.indexOf(m), 1);
      if (tallest.userData.trim) scene.remove(tallest.userData.trim); // would poke up through the pad
      const top = tallest.geometry.parameters.height + 0.06; // just above the roof so they don't flicker
      const half = 20;
      const padMat = new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.85 });
      const pad = new THREE.Mesh(new THREE.BoxGeometry(half * 2, 1, half * 2), padMat);
      pad.position.set(tallest.position.x, top - 0.5, tallest.position.z);
      pad.receiveShadow = true;
      pad.castShadow = true;
      scene.add(pad);
      buildings.push(pad);
      const markMat = new THREE.MeshBasicMaterial({ color: 0xffd23f, side: THREE.DoubleSide });
      const circle = new THREE.Mesh(new THREE.RingGeometry(9, 10, 64), markMat);
      circle.rotation.x = -Math.PI / 2;
      circle.position.set(pad.position.x, top + 0.02, pad.position.z);
      scene.add(circle);
      for (const [w, d, ox] of [[1.4, 9, -3], [1.4, 9, 3], [6, 1.4, 0]]) {
        const bar = new THREE.Mesh(new THREE.PlaneGeometry(w, d), markMat);
        bar.rotation.x = -Math.PI / 2;
        bar.position.set(pad.position.x + ox, top + 0.03, pad.position.z);
        scene.add(bar);
      }
      const lightMat = new THREE.MeshBasicMaterial({ color: 0xff3030 });
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const l = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), lightMat);
        const r = half - 0.6;
        l.position.set(pad.position.x + Math.max(-r, Math.min(r, Math.cos(a) * r * 1.42)), top + 0.3,
          pad.position.z + Math.max(-r, Math.min(r, Math.sin(a) * r * 1.42)));
        scene.add(l);
      }
      return { x: pad.position.x, y: top, z: pad.position.z, half };
    })();

    // ---------- Nobody walks through buildings ----------
    // Push a point (feet at feetY, radius r) back out through the nearest side
    // of any building it has walked into. Things standing on a roof (feet at or
    // above its top) are left alone. Returns true if it was pushed.
    function pushOutOfBuildings(pos, r, feetY) {
      let pushed = false;
      for (const list of [buildings, roofParts]) for (const b of list) {
        const p = b.geometry.parameters;
        const top = b.position.y + p.height / 2, bottom = b.position.y - p.height / 2;
        if (feetY >= top - 0.5 || feetY + 2 <= bottom) continue;
        const hw = p.width / 2 + r, hd = p.depth / 2 + r;
        const dx = pos.x - b.position.x, dz = pos.z - b.position.z;
        if (Math.abs(dx) >= hw || Math.abs(dz) >= hd) continue;
        if (hw - Math.abs(dx) < hd - Math.abs(dz)) pos.x = b.position.x + Math.sign(dx || 1) * hw;
        else pos.z = b.position.z + Math.sign(dz || 1) * hd;
        pushed = true;
      }
      return pushed;
    }
    // is there a building at street level here (with a margin)?
    // Countryside + farms (north), beach + sea (south): see outskirts.js
    const outskirts = createOutskirts(THREE, scene, { CITY_SIZE, addRoofBox, peopleReady, makeRealPerson, randomCivilian, beachReady: beachLoaded, keepOut: onHousePlot });
    // Carl's beach mansion (house.js)
    const house = createHouse(THREE, scene, { addRoofBox, obstacles: outskirts.obstacles, mapShapes: outskirts.mapShapes, buildHero, OUTFITS, envTex: skyKit.envTex });
    const cabins = []; // toilet cabins (cabin.js)
    // toilet cabins: near the start, at the top of the beach, and by the farms
    for (const tries of [[[-9, -13]], [36, 42, 48, 54, 60, -60, -66, -72].map(x => [x, -284]), [[-128, 405], [-120, 400], [-110, 405], [-100, 410], [-90, 405]]]) {
      const spot = tries.find(([x, z]) => Math.abs(z) < 250 || (!outskirts.carBlocked(x, z, 1.8) && !outskirts.parkedSpots.some(c => Math.hypot(c.x - x, c.z - z) < 9)));
      if (!spot) continue;
      cabins.push(makeCabin(THREE, scene, spot[0], spot[1]));
      addRoofBox(spot[0], 0, spot[1], CABIN.W, CABIN.H, CABIN.D);
    }
    // player = the hero's car: may leave the city (traffic stays inside)
    function streetBlocked(x, z, m, player = false) {
      if (Math.abs(x) > CITY_SIZE - 4 || Math.abs(z) > CITY_SIZE - 4) {
        if (!player || outskirts.carBlocked(x, z, m)) return true;
      }
      for (const c of cabins) if (Math.abs(x - c.x) < 1.3 + m && Math.abs(z - c.z) < 1.3 + m) return true;
      for (const b of buildings) {
        const p = b.geometry.parameters;
        if (b.position.y - p.height / 2 > 1) continue; // raised things (helipad)
        if (Math.abs(x - b.position.x) < p.width / 2 + m && Math.abs(z - b.position.z) < p.depth / 2 + m) return true;
      }
      return false;
    }

    // Decorative traffic: cars drive along the streets and turn at buildings
    function makeCar(color) {
      const grp = new THREE.Group();
      const bodyMatC = new THREE.MeshStandardMaterial({ color, metalness: 0.4, roughness: 0.4 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.7, 4.2), bodyMatC);
      body.position.y = 0.55;
      body.castShadow = true;
      grp.add(body);
      const cabin = new THREE.Mesh(
        new THREE.BoxGeometry(1.8, 0.5, 2.0),
        new THREE.MeshStandardMaterial({ color: 0x1a2230, metalness: 0.3, roughness: 0.5 })
      );
      cabin.position.set(0, 1.05, -0.2);
      grp.add(cabin);
      // wheels (spin while the hero drives) + head/tail lights
      const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.3, 12);
      wheelGeo.rotateZ(Math.PI / 2);
      const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
      const wheels = [];
      for (const [wx, wz] of [[-1.05, 1.35], [1.05, 1.35], [-1.05, -1.35], [1.05, -1.35]]) {
        const w = new THREE.Mesh(wheelGeo, wheelMat);
        w.position.set(wx, 0.38, wz);
        grp.add(w);
        wheels.push(w);
      }
      const lightGeo = new THREE.BoxGeometry(0.4, 0.18, 0.05);
      for (const sx of [-0.7, 0.7]) {
        const head = new THREE.Mesh(lightGeo, new THREE.MeshBasicMaterial({ color: 0xfff6d0 }));
        head.position.set(sx, 0.62, 2.11); grp.add(head);
        const tail = new THREE.Mesh(lightGeo, new THREE.MeshBasicMaterial({ color: 0xc81e1e }));
        tail.position.set(sx, 0.62, -2.11); grp.add(tail);
      }
      grp.userData.wheels = wheels;
      return grp;
    }
    const cars = [];
    const carColors = [0xd23c3c, 0x3c6fd2, 0xd2c23c, 0xe8e8e8, 0x3c3c3c, 0x2f9e5b, 0xf08a24, 0x8b5cf6, 0x7a1f2b, 0x9fb4c8];
    for (let i = 0; i < 24; i++) {
      const car = makeCar(carColors[i % carColors.length]);
      let x = 0, z = 0;
      for (let k = 0; k < 60; k++) {
        x = (Math.random() - 0.5) * CITY_SIZE * 1.6;
        z = (Math.random() - 0.5) * CITY_SIZE * 1.6;
        if (!streetBlocked(x, z, 3)) break;
      }
      const heading = Math.floor(Math.random() * 4) * Math.PI / 2;
      car.userData = { ...car.userData, heading, cruise: 9 + Math.random() * 5, speed: 0 };
      car.position.set(x, 0.02, z);
      car.rotation.y = heading;
      scene.add(car);
      cars.push(car);
    }
    // parked cars along the streets (empty: GET IN without pulling anyone out),
    // plus one right next to where the hero starts
    function addParkedCar(x, z, heading, color) {
      const car = makeCar(color);
      car.userData = { ...car.userData, heading, cruise: 9 + Math.random() * 5, speed: 0, parked: true };
      car.position.set(x, 0.02, z);
      car.rotation.y = heading;
      scene.add(car);
      cars.push(car);
    }
    addParkedCar(3.5, -8, Math.PI / 2, 0xd23c3c);
    cars[cars.length - 1].userData.kindWanted = 'supercar';
    // parked out at the farms (tractors!) and the beach car park
    for (const sp of outskirts.parkedSpots) {
      addParkedCar(sp.x, sp.z, sp.heading, carColors[Math.floor(Math.random() * carColors.length)]);
      if (sp.kind) cars[cars.length - 1].userData.kindWanted = sp.kind;
    }
    addParkedCar(house.garage.x, house.garage.z, 0, 0x2255cc); // always one waiting at home (updateHouse)
    const homeCar = cars[cars.length - 1];
    homeCar.userData.kindWanted = 'supercar';
    for (let i = 0, made = 0; i < 400 && made < 18; i++) {
      const x = (Math.random() - 0.5) * CITY_SIZE * 1.7, z = (Math.random() - 0.5) * CITY_SIZE * 1.7;
      if (streetBlocked(x, z, 3.2) || cars.some(c => Math.hypot(c.position.x - x, c.position.z - z) < 8)) continue;
      addParkedCar(x, z, Math.floor(Math.random() * 4) * Math.PI / 2, carColors[Math.floor(Math.random() * carColors.length)]);
      made++;
    }
    // swap the box cars for real models once they've loaded
    loadCarModels(() => {
      for (const car of cars) dressCar(THREE, car, car.userData.kindWanted || randomCarKind());
    });
    let sirenT = 0;
    const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
    function updateCars(dt) {
      sirenT += dt;
      const flash = Math.floor(sirenT * 5) % 2;
      for (const car of cars) {
        const d = car.userData, p = car.position;
        if (d.siren) { d.siren[0].visible = flash === 0; d.siren[1].visible = flash === 1; }
        if (!d.player && d.wheels) for (const w of d.wheels) w.rotation[d.axle || 'x'] += (d.parked ? 0 : d.speed) * dt / 0.6;
        if (d.player || d.parked) continue; // the hero is driving it / left it parked
        const look = 5 + d.speed * 0.4;
        const clear = (a) => !streetBlocked(p.x + Math.sin(a) * look, p.z + Math.cos(a) * look, 1.6)
          && !streetBlocked(p.x + Math.sin(a) * look * 0.5, p.z + Math.cos(a) * look * 0.5, 1.6);
        if (!d.want && d.want !== 0) d.want = d.heading;
        if (!clear(d.want)) {
          // turn down a side street (prefer left/right, else turn around)
          const side = Math.random() < 0.5 ? 1 : -1;
          const opts = [Math.PI / 2 * side, -Math.PI / 2 * side, Math.PI / 4 * side, -Math.PI / 4 * side, Math.PI];
          d.want = d.heading + (opts.find(o => clear(d.heading + o)) ?? Math.PI);
        }
        const diff = angDiff(d.want, d.heading);
        d.heading += Math.max(-2.2 * dt, Math.min(2.2 * dt, diff));
        d.speed += ((d.cruise - Math.min(6, Math.abs(diff) * 6)) - d.speed) * Math.min(1, dt * 1.5);
        const nx = p.x + Math.sin(d.heading) * d.speed * dt, nz = p.z + Math.cos(d.heading) * d.speed * dt;
        if (!streetBlocked(nx, nz, 1.1) || streetBlocked(p.x, p.z, 1.1)) { p.x = nx; p.z = nz; }
        else { d.speed = 0; d.want = d.heading + Math.PI / 2 * (Math.random() < 0.5 ? 1 : -1); }
        car.rotation.y = d.heading;
      }
    }

    // Ambient pedestrians — decorative civilians wandering the sidewalks/streets,
    // purely visual (no collision or combat interaction) to keep the city feeling lived-in
    function isInsideAnyBuilding(x, z) {
      for (const b of buildings) {
        const p = b.geometry.parameters;
        const halfW = p.width / 2 + 1, halfD = p.depth / 2 + 1;
        if (x > b.position.x - halfW && x < b.position.x + halfW && z > b.position.z - halfD && z < b.position.z + halfD) return true;
      }
      return false;
    }
    function makePedestrian() {
      const grp = new THREE.Group();
      const skinTones = [0xe8b98c, 0xc68642, 0x8d5524, 0xffdbac, 0xf1c27d];
      const shirtColors = [0x3b6ea5, 0x8a3b3b, 0x3b8a5e, 0x6b5b95, 0x5b5b5b, 0xb0824a];
      const pantsColors = [0x2b2b3a, 0x40403f, 0x333944];
      const skinMat = new THREE.MeshStandardMaterial({ color: skinTones[Math.floor(Math.random() * skinTones.length)], roughness: 0.8 });
      const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColors[Math.floor(Math.random() * shirtColors.length)], roughness: 0.7 });
      const pantsMat = new THREE.MeshStandardMaterial({ color: pantsColors[Math.floor(Math.random() * pantsColors.length)], roughness: 0.75 });

      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.6, 8), shirtMat);
      torso.position.y = 1.1; torso.castShadow = true; grp.add(torso);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 10), skinMat);
      head.position.y = 1.58; head.castShadow = true; grp.add(head);

      const armGeoP = new THREE.CylinderGeometry(0.06, 0.06, 0.5, 6);
      const shoulderPL = new THREE.Group();
      shoulderPL.position.set(-0.28, 1.35, 0);
      const armPL = new THREE.Mesh(armGeoP, skinMat); armPL.position.y = -0.25; shoulderPL.add(armPL);
      grp.add(shoulderPL);
      const shoulderPR = new THREE.Group();
      shoulderPR.position.set(0.28, 1.35, 0);
      const armPR = new THREE.Mesh(armGeoP, skinMat); armPR.position.y = -0.25; shoulderPR.add(armPR);
      grp.add(shoulderPR);

      const legGeoP = new THREE.CylinderGeometry(0.09, 0.08, 0.65, 6);
      const hipPL = new THREE.Group();
      hipPL.position.set(-0.11, 0.65, 0);
      const legPL = new THREE.Mesh(legGeoP, pantsMat); legPL.position.y = -0.32; legPL.castShadow = true; hipPL.add(legPL);
      grp.add(hipPL);
      const hipPR = new THREE.Group();
      hipPR.position.set(0.11, 0.65, 0);
      const legPR = new THREE.Mesh(legGeoP, pantsMat); legPR.position.y = -0.32; legPR.castShadow = true; hipPR.add(legPR);
      grp.add(hipPR);

      return { grp, hipL: hipPL, hipR: hipPR, shoulderL: shoulderPL, shoulderR: shoulderPR };
    }
    // Realistic people (smooth mode): each simple person gets a realistic twin
    // made the first time they're near the hero; near = realistic, far = the
    // cheap shape-built version.
    loadPeople(THREE);
    loadRocketbox();
    loadBeachPeople();
    function realLOD(p, dt, near, clip, speed = 1) {
      // made before the high-detail people had loaded: swap while out of sight
      if (!near && p.real && !p.real.rocketbox && p.spec.wantRb && !p.spec.rb && rocketboxCount() > 0) {
        p.grp.remove(p.real.group);
        p.real = null;
      }
      if (near && !p.real && peopleReady()) {
        p.real = makeRealPerson(p.spec);
        if (p.real) {
          p.simpleParts = [...p.grp.children];
          if (p.realOffset) p.real.group.position.y = p.realOffset;
          p.grp.add(p.real.group);
        }
      }
      const showReal = near && !!p.real;
      if (p.simpleParts) for (const c of p.simpleParts) c.visible = !showReal;
      if (p.real) {
        p.real.group.visible = showReal;
        if (showReal) { p.real.play(clip, { speed }); p.real.update(dt); }
      }
    }
    const REAL_NEAR = 70;

    const pedestrians = [];
    for (let i = 0; i < 14; i++) {
      let x = 0, z = 0, tries = 0;
      do {
        x = (Math.random() - 0.5) * CITY_SIZE * 1.3;
        z = (Math.random() - 0.5) * CITY_SIZE * 1.3;
        tries++;
      } while (isInsideAnyBuilding(x, z) && tries < 10);
      if (Math.abs(x) < 10 && Math.abs(z) < 10) continue;
      if (isInsideAnyBuilding(x, z)) continue;
      const ped = makePedestrian();
      ped.grp.position.set(x, 0, z);
      scene.add(ped.grp);
      pedestrians.push({ ...ped, spec: randomCivilian(), target: new THREE.Vector3(x, 0, z), speed: 1 + Math.random() * 0.8, wanderTimer: Math.random() * 3 });
    }
    function updatePedestrians(dt, t) {
      for (const p of pedestrians) {
        p.wanderTimer -= dt;
        if (p.wanderTimer <= 0) {
          p.wanderTimer = 3 + Math.random() * 4;
          let nx = p.grp.position.x, nz = p.grp.position.z, tries = 0;
          do {
            nx = p.grp.position.x + (Math.random() - 0.5) * 30;
            nz = p.grp.position.z + (Math.random() - 0.5) * 30;
            tries++;
          } while (isInsideAnyBuilding(nx, nz) && tries < 6);
          nx = Math.max(-CITY_SIZE, Math.min(CITY_SIZE, nx));
          nz = Math.max(-CITY_SIZE, Math.min(CITY_SIZE, nz));
          p.target.set(nx, 0, nz);
        }
        const dir = new THREE.Vector3().subVectors(p.target, p.grp.position);
        dir.y = 0;
        const dist = dir.length();
        if (dist > 0.3) {
          dir.normalize();
          p.grp.position.addScaledVector(dir, p.speed * dt);
          if (pushOutOfBuildings(p.grp.position, 0.35, 0)) p.wanderTimer = 0; // hit a wall: go somewhere else
          p.grp.lookAt(p.target.x, p.grp.position.y, p.target.z);
          const phase = t * (5 + p.speed * 2);
          const swing = Math.sin(phase) * 0.5;
          p.hipL.rotation.x = swing; p.hipR.rotation.x = -swing;
          p.shoulderL.rotation.x = -swing * 0.7; p.shoulderR.rotation.x = swing * 0.7;
        } else {
          p.hipL.rotation.x *= 0.9; p.hipR.rotation.x *= 0.9;
          p.shoulderL.rotation.x *= 0.9; p.shoulderR.rotation.x *= 0.9;
        }
        const near = !insideBuilding && p.grp.position.distanceToSquared(hero.position) < REAL_NEAR * REAL_NEAR;
        realLOD(p, dt, near, dist > 0.3 ? 'Walk_Loop' : 'Idle_Loop', p.speed / 1.3);
      }
    }

    // ---------- Nobody walks through anybody ----------
    // Every frame, any two people standing in each other get pushed apart
    // (sideways only). Carl is heavier, so he nudges people out of his way
    // more than they nudge him; people sitting down don't budge at all.
    const BODY_R = 0.45;
    const _bodies = [];
    function separateBodies(namiObj, kissing) {
      _bodies.length = 0;
      const heroFree = !driving && !zip && !wallRun && !swim;
      if (heroFree) _bodies.push({ pos: hero.position, feet: hero.position.y - 1.5, inv: 0.35, hero: true });
      if (insideBuilding) {
        const o = insideBuilding.group.position;
        for (const p of indoorPeople) {
          if (p.grp.parent !== insideBuilding.group) continue;
          // their positions are local to the building: offset (no rotation) to world
          _bodies.push({ pos: p.grp.position, off: o, feet: p.grp.position.y + o.y, inv: p.mode === 'walk' ? 1 : 0 });
        }
      } else {
        for (const p of pedestrians) {
          if (Math.abs(p.grp.position.x - hero.position.x) > 120 || Math.abs(p.grp.position.z - hero.position.z) > 120) continue;
          _bodies.push({ pos: p.grp.position, feet: p.grp.position.y, inv: 1 });
        }
        for (const g of outskirts.bodies()) _bodies.push({ pos: g.position, feet: g.position.y, inv: 1 });
        const ng = namiObj && namiObj.person && namiObj.person.group;
        if (ng && ng.visible) _bodies.push({ pos: ng.position, feet: 0, inv: 1, nami: true });
      }
      const n = _bodies.length, min = BODY_R * 2;
      for (let i = 0; i < n; i++) {
        const a = _bodies[i];
        const ax = a.pos.x + (a.off ? a.off.x : 0), az = a.pos.z + (a.off ? a.off.z : 0);
        for (let j = i + 1; j < n; j++) {
          const b = _bodies[j];
          if (a.inv + b.inv === 0) continue;
          if (kissing && ((a.hero && b.nami) || (a.nami && b.hero))) continue;
          let dx = b.pos.x + (b.off ? b.off.x : 0) - ax;
          if (dx > min || dx < -min) continue;
          let dz = b.pos.z + (b.off ? b.off.z : 0) - az;
          if (dz > min || dz < -min) continue;
          if (Math.abs(a.feet - b.feet) > 1.6) continue; // one of them is up on a roof / jumping over
          let d = Math.hypot(dx, dz);
          if (d >= min) continue;
          if (d < 1e-4) { dx = Math.random() - 0.5; dz = Math.random() - 0.5; d = Math.hypot(dx, dz); }
          const push = (min - d) / (a.inv + b.inv);
          dx /= d; dz /= d;
          a.pos.x -= dx * push * a.inv; a.pos.z -= dz * push * a.inv;
          b.pos.x += dx * push * b.inv; b.pos.z += dz * push * b.inv;
        }
      }
    }

    // Soft fake contact-shadow blob under the hero — big cheap boost to ground perception
    function makeShadowTexture() {
      const c = document.createElement('canvas');
      c.width = 64; c.height = 64;
      const ctx = c.getContext('2d');
      const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(0,0,0,0.55)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
      return c;
    }
    const heroShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.8, 1.8),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(makeShadowTexture()), transparent: true, depthWrite: false })
    );
    heroShadow.rotation.x = -Math.PI / 2;
    scene.add(heroShadow);
    function getGroundHeightBelow(x, y, z) {
      let top = outskirts.floorY(x, z);
      for (const list of [buildings, roofParts]) for (const b of list) {
        const p = b.geometry.parameters;
        const halfW = p.width / 2, halfD = p.depth / 2;
        if (x > b.position.x - halfW && x < b.position.x + halfW && z > b.position.z - halfD && z < b.position.z + halfD) {
          const topY = b.position.y + p.height / 2;
          if (topY <= y + 0.05 && topY > top) top = topY;
        }
      }
      return top;
    }

    // ---------- Orbs ----------
    const orbs = [];
    const orbGeo = new THREE.SphereGeometry(0.9, 16, 16);
    const orbMat = new THREE.MeshStandardMaterial({ color: 0x5ef2ff, emissive: 0x18c9e8, emissiveIntensity: 1.2 });
    for (let i = 0; i < 40; i++) {
      const orb = new THREE.Mesh(orbGeo, orbMat);
      orb.position.set((Math.random() - 0.5) * CITY_SIZE * 1.7, 10 + Math.random() * 55, (Math.random() - 0.5) * CITY_SIZE * 1.7);
      orb.userData.baseY = orb.position.y;
      orb.userData.phase = Math.random() * Math.PI * 2;
      scene.add(orb);
      orbs.push(orb);
    }

    // ---------- Enemies (original robotic "Voltbots", plus Heavy and Flyer variants) ----------
    const enemies = [];
    // worn metal for the robots, shared by every Voltbot of a kind
    const robotMats = {};
    const robotMetal = (kind) => robotMats[kind] || (robotMats[kind] = kind === 'heavy'
      ? metalMaterial(THREE, { color: '#232a35', panels: 3, stripes: true, rust: 0.35, metalness: 0.7 })
      : kind === 'flyer' ? metalMaterial(THREE, { color: '#55677d', panels: 2, rust: 0.1, metalness: 0.85, roughness: 0.3 })
        : metalMaterial(THREE, { color: '#3d434f', panels: 3, rust: 0.3 }));
    function makeEnemy(x, z, groundY, type = 'grunt') {
      const grp = new THREE.Group();
      const eyeMat = new THREE.MeshStandardMaterial({ color: 0xff2c3c, emissive: 0xff2c3c, emissiveIntensity: 1.4 });
      let eye, health, speed, dmg, attackRange, hoverHeight = null, shootRange = 0;

      if (type === 'heavy') {
        const bodyMat2 = robotMetal('heavy');
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.7, 1.7, 8), bodyMat2);
        body.position.y = 1.3; body.castShadow = true; grp.add(body);
        const headM = new THREE.Mesh(new THREE.SphereGeometry(0.46, 10, 10), bodyMat2);
        headM.position.y = 2.35; headM.castShadow = true; grp.add(headM);
        eye = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), eyeMat);
        eye.position.set(0, 2.35, 0.42); grp.add(eye);
        const armGeoH = new THREE.CylinderGeometry(0.18, 0.18, 0.9, 6);
        const armLH = new THREE.Mesh(armGeoH, bodyMat2); armLH.position.set(-0.8, 1.5, 0); grp.add(armLH);
        const armRH = new THREE.Mesh(armGeoH, bodyMat2); armRH.position.set(0.8, 1.5, 0); grp.add(armRH);
        const legGeoH = new THREE.CylinderGeometry(0.22, 0.19, 0.75, 6);
        const legLH = new THREE.Mesh(legGeoH, bodyMat2); legLH.position.set(-0.26, 0.38, 0); legLH.castShadow = true; grp.add(legLH);
        const legRH = new THREE.Mesh(legGeoH, bodyMat2); legRH.position.set(0.26, 0.38, 0); legRH.castShadow = true; grp.add(legRH);
        for (const c of grp.children) c.position.y -= 1.85; // feet on the ground
        grp.position.set(x, groundY + 1.85, z);
        health = 110; speed = 1.9; dmg = 16; attackRange = 2.0;
      } else if (type === 'flyer') {
        const bodyMat3 = robotMetal('flyer');
        const domeMat = new THREE.MeshStandardMaterial({ color: 0x88e0ff, emissive: 0x2288aa, emissiveIntensity: 0.8, transparent: true, opacity: 0.85 });
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.9, 0.25, 10), bodyMat3);
        disc.castShadow = true; grp.add(disc);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.4, 10, 10, 0, Math.PI * 2, 0, Math.PI / 2), domeMat);
        dome.position.y = 0.12; grp.add(dome);
        eye = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), eyeMat);
        eye.position.set(0, 0.15, 0.35); grp.add(eye);
        hoverHeight = groundY + 9 + Math.random() * 4;
        grp.position.set(x, hoverHeight, z);
        health = 25; speed = 5.5; dmg = 10; attackRange = 0; shootRange = 32;
      } else {
        const bodyMat2 = robotMetal('grunt');
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.5, 1.2, 8), bodyMat2);
        body.position.y = 1.0; body.castShadow = true; grp.add(body);
        const headM = new THREE.Mesh(new THREE.SphereGeometry(0.34, 10, 10), bodyMat2);
        headM.position.y = 1.75; headM.castShadow = true; grp.add(headM);
        eye = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), eyeMat);
        eye.position.set(0, 1.75, 0.3); grp.add(eye);
        const armGeo2 = new THREE.CylinderGeometry(0.12, 0.12, 0.6, 6);
        const armL2 = new THREE.Mesh(armGeo2, bodyMat2); armL2.position.set(-0.55, 1.15, 0); grp.add(armL2);
        const armR2 = new THREE.Mesh(armGeo2, bodyMat2); armR2.position.set(0.55, 1.15, 0); grp.add(armR2);
        const legGeo2 = new THREE.CylinderGeometry(0.15, 0.13, 0.55, 6);
        const legL2 = new THREE.Mesh(legGeo2, bodyMat2); legL2.position.set(-0.18, 0.28, 0); legL2.castShadow = true; grp.add(legL2);
        const legR2 = new THREE.Mesh(legGeo2, bodyMat2); legR2.position.set(0.18, 0.28, 0); legR2.castShadow = true; grp.add(legR2);
        for (const c of grp.children) c.position.y -= 1.3; // feet on the ground
        grp.position.set(x, groundY + 1.3, z);
        health = 40; speed = 3 + Math.random() * 1.5; dmg = 8; attackRange = 1.6;
      }

      scene.add(grp);
      return {
        mesh: grp,
        eye,
        type,
        health,
        maxHealth: health,
        alive: true,
        state: 'patrol',
        patrolTarget: new THREE.Vector3(grp.position.x, grp.position.y, grp.position.z),
        groundY,
        hoverHeight,
        speed,
        dmg,
        attackRange,
        shootRange,
        lastAttack: 0,
        shootTimer: Math.random() * 2,
        hitFlashT: 0,
        wanderTimer: 0
      };
    }

    // spawn grunts on ground plazas
    for (let i = 0; i < 8; i++) {
      const x = (Math.random() - 0.5) * CITY_SIZE * 1.4;
      const z = (Math.random() - 0.5) * CITY_SIZE * 1.4;
      if (Math.abs(x) < 16 && Math.abs(z) < 16) continue;
      enemies.push(makeEnemy(x, z, 0, 'grunt'));
    }
    // spawn heavy units — slower, tougher, hit harder
    for (let i = 0; i < 3; i++) {
      const x = (Math.random() - 0.5) * CITY_SIZE * 1.4;
      const z = (Math.random() - 0.5) * CITY_SIZE * 1.4;
      if (Math.abs(x) < 20 && Math.abs(z) < 20) continue;
      enemies.push(makeEnemy(x, z, 0, 'heavy'));
    }
    // spawn hovering flyer drones that snipe from range
    for (let i = 0; i < 5; i++) {
      const x = (Math.random() - 0.5) * CITY_SIZE * 1.6;
      const z = (Math.random() - 0.5) * CITY_SIZE * 1.6;
      if (Math.abs(x) < 20 && Math.abs(z) < 20) continue;
      enemies.push(makeEnemy(x, z, 0, 'flyer'));
    }
    // a few grunts on rooftops
    for (let i = 0; i < buildings.length && i < 60; i += 10) {
      const b = buildings[i];
      const topY = b.position.y + b.geometry.parameters.height / 2;
      const en = makeEnemy(b.position.x, b.position.z, topY, 'grunt');
      en.roof = b;
      enemies.push(en);
    }
    // ground spawns that landed inside a building get moved out to the street
    for (const en of enemies) {
      if (en.roof) continue;
      pushOutOfBuildings(en.mesh.position, 1, en.type === 'flyer' ? en.mesh.position.y - 0.5 : 0);
      en.patrolTarget.copy(en.mesh.position);
    }

    // ---------- Building interiors ----------
    // Four 3-floor interiors (one per building type) built by interiors.js and
    // parked far outside the city; entering/exiting teleports the hero.
    const interiors = createInteriors(THREE, scene);

    // People inside: [floor, x, z, mode, facing or walk-to [x, z]] per building type.
    // 'sit' lowers them onto a seat; 'walk' paces back and forth.
    const PEOPLE = {
      hotel: [[0, 1.5, -10.4, 'stand', 0], [0, -6, -4, 'walk', [6, -4]], [0, -3.6, 1.1, 'sit', 0], [1, -5, -0.5, 'walk', [7, -0.5]],
        [2, 1.5, -10.9, 'stand', 0], [2, 1.5, -8.0, 'sit', Math.PI], [2, -3.6, 1.9, 'sit', 0]],
      apartment: [[0, 0, -11.2, 'stand', Math.PI], [0, 5.5, 5.6, 'sit', Math.PI / 2], [1, -5, -1, 'walk', [7, -1]], [2, -1.2, -10.8, 'stand', Math.PI]],
      shop: [[0, 4.4, 6.2, 'stand', 0], [0, 7.6, 6.2, 'stand', 0], [0, -3.3, -6, 'walk', [-3.3, -1]], [0, 3.8, -6, 'walk', [3.8, -1]],
        [0, 10.4, 1, 'stand', Math.PI / 2], [1, -2, -7, 'walk', [4, -7]], [2, -2.56, -4, 'sit', 0]],
      office: [[0, 2, -8.2, 'stand', 0], [0, -4.6, 3, 'sit', Math.PI / 2], [1, -3.3, -11.4, 'sit', Math.PI], [1, 0.9, -11.4, 'sit', Math.PI],
        [1, 5.1, -11.4, 'sit', Math.PI], [1, -5, 1, 'walk', [6, 1]], [2, -1.2, -10.4, 'sit', 0], [2, 2, -10.4, 'sit', 0],
        [2, 0.4, -6.8, 'sit', Math.PI], [2, 5.6, 4.3, 'stand', 0], [2, 5.6, 9.7, 'stand', Math.PI]],
    };
    // Max's idea: someone is always on the toilet in every building's restroom
    // (trousers round the ankles, boxers on). Walking in gets an awkward
    // "Um... hi?" / "Um... hi." — and there's an orb hidden in there.
    // Toilets are against the east wall (furniture.js restroom / apartment bathroom).
    // room: the restroom's walls [x0, x1, z0, z1] (interiors.js PARTITIONS)
    // gag: a different silly thing in each building type's bathroom
    const TOILETS = {
      hotel: { k: 0, x: 12.2, z: 11, orb: [12.1, 12.3], room: [6, 12.85, 7, 12.85], gag: 'newspaper' },
      office: { k: 0, x: 12.2, z: 11, orb: [12.1, 12.3], room: [6, 12.85, 7, 12.85], gag: 'phone' },
      shop: { k: 0, x: 12.2, z: 11.6, orb: [12.1, 9.3], room: [9.2, 12.85, 8.5, 12.85], gag: 'roll' },
      apartment: { k: 1, x: 2.15, z: -7.4, orb: [2.3, -5.9], room: [-4, 3, -12.85, -5], gag: 'duck' },
    };
    for (const [type, tp] of Object.entries(TOILETS)) PEOPLE[type].push([tp.k, tp.x, tp.z, 'sit', -Math.PI / 2, tp.gag]);
    const indoorPeople = [];
    for (const [type, list] of Object.entries(PEOPLE)) {
      const it = interiors[type];
      for (const [k, x, z, mode, arg, onToilet] of list) {
        const p = makePedestrian();
        p.grp.scale.setScalar(1.4); // match the hero's size
        const y = k * FLOOR_H;
        p.grp.position.set(x, y + (mode === 'sit' ? -0.38 : 0), z);
        if (mode === 'sit') {
          p.hipL.rotation.x = p.hipR.rotation.x = -1.45;
          p.shoulderL.rotation.x = p.shoulderR.rotation.x = -0.4;
        }
        if (mode === 'walk') p.grp.lookAt(arg[0], p.grp.position.y, arg[1]);
        else p.grp.rotation.y = arg;
        it.group.add(p.grp); // shown/hidden with its building
        const spec = randomCivilian();
        if (onToilet) spec.outfit = { ...spec.outfit, shorts: false, pantsDown: true };
        indoorPeople.push({ ...p, mode, spec, onToilet, gag: onToilet || null, realOffset: mode === 'sit' ? 0.3 : 0,
          idleClip: mode === 'sit' ? 'Sitting_Idle_Loop' : Math.random() < 0.5 ? 'Idle_Talking_Loop' : 'Idle_Loop',
          from: new THREE.Vector3(x, y, z), to: mode === 'walk' ? new THREE.Vector3(arg[0], y, arg[1]) : null, leg: 1, phase: Math.random() * 6 });
      }
    }
    let toiletMet = false; // the "Um... hi?" happens once per visit
    function updateToiletVisit() {
      const tp = insideBuilding && TOILETS[insideBuilding.type];
      if (!tp || toiletMet || currentFloor !== tp.k) return;
      // fires once the hero is properly through the restroom door
      const o = insideBuilding.origin, [x0, x1, z0, z1] = tp.room;
      const lx = hero.position.x - o.x, lz = hero.position.z - o.z;
      if (lx < x0 + 0.7 || lx > x1 - 0.7 || lz < z0 + 0.7 || lz > z1 - 0.7) return;
      toiletMet = true;
      const sitter = indoorPeople.find(p => p.onToilet && p.grp.parent === insideBuilding.group);
      const um = () => { showMsg('🚽 "Um... hi?"', 1900); playTone({ freq: 330, freqEnd: 300, duration: 0.25, type: 'triangle', gain: 0.1 }); };
      const hi = () => { showMsg('🦸 You: "Um... hi."', 1900); playTone({ freq: 260, freqEnd: 240, duration: 0.25, type: 'triangle', gain: 0.1 }); };
      const gag = sitter ? sitter.gag : null;
      const g = sitter && sitter.gagState;
      // [ms from now, what happens]
      const script = {
        newspaper: [[0, () => { if (g) g.peek = 1; sfxRustle(); um(); }], [2000, hi], [4000, () => { if (g) g.peek = 0; sfxRustle(); }]],
        phone: [[0, () => showMsg('📱 "...yes, the meeting is at three... oh, hang on."', 2300)], [2400, um], [4400, hi],
          [6400, () => showMsg('📱 "Sorry, where was I?"', 1800)]],
        roll: [[0, um], [2000, hi], [3900, () => { showMsg('🚽 "OCCUPIED!!" 🧻', 1600); throwRoll(sitter); }]],
        duck: [[0, () => { sfxSqueak(); um(); if (g) g.bounce = 1; }], [2000, () => { hi(); sfxSqueak(); if (g) g.bounce = 1; }],
          [3600, () => { showMsg('🦆 SQUEAK!', 1200); sfxSqueak(); if (g) g.bounce = 1; }]],
      }[gag] || [[0, um], [2000, hi]];
      if (sitter && sitter.real && (gag === 'roll' || gag === 'duck')) sitter.real.wave = 0.8;
      for (const [ms, fn] of script) toiletTimers.push(setTimeout(fn, ms));
      toiletTimers.push(setTimeout(() => { if (sitter && sitter.real) sitter.real.wave = 0; }, 2000));
    }
    const toiletTimers = [];
    function sfxSqueak() {
      playTone({ freq: 1500, freqEnd: 2100, duration: 0.09, type: 'triangle', gain: 0.12 });
      playTone({ freq: 1700, freqEnd: 1300, duration: 0.12, type: 'triangle', gain: 0.1, delay: 0.1 });
    }
    function sfxRustle() { playNoise({ duration: 0.25, gain: 0.12, filterFreq: 3500 }); }

    // ---- bathroom props (made once the realistic person is loaded, then follow their bones) ----
    const gagMats = {
      paper: new THREE.MeshStandardMaterial({ map: newspaperTexture(), roughness: 0.95, side: THREE.DoubleSide }),
      phone: new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.35, metalness: 0.4 }),
      duck: new THREE.MeshStandardMaterial({ color: 0xffd21f, roughness: 0.5 }),
      beak: new THREE.MeshStandardMaterial({ color: 0xff8a1f, roughness: 0.5 }),
      eye: new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.3 }),
      roll: new THREE.MeshStandardMaterial({ color: 0xf6f6f2, roughness: 0.9, side: THREE.DoubleSide }),
    };
    function newspaperTexture() {
      const c = document.createElement('canvas');
      c.width = 256; c.height = 180;
      const x = c.getContext('2d');
      x.fillStyle = '#efece2'; x.fillRect(0, 0, 256, 180);
      x.fillStyle = '#1b1b1b'; x.font = 'bold 22px Georgia, serif'; x.textAlign = 'center';
      x.fillText('THE DAILY SKYLINE', 128, 26);
      x.fillRect(10, 34, 236, 2);
      x.font = 'bold 15px Georgia, serif'; x.fillText('MYSTERY HERO SAVES CITY AGAIN!', 128, 54);
      x.fillStyle = '#9aa3ad'; x.fillRect(12, 64, 100, 70);
      x.fillStyle = '#c03030'; x.beginPath(); x.arc(62, 99, 18, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#555';
      for (let r = 0; r < 9; r++) x.fillRect(122, 66 + r * 8, 120 - (r % 3) * 12, 3);
      for (let r = 0; r < 4; r++) x.fillRect(12, 142 + r * 8, 230 - (r % 2) * 30, 3);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    }
    function makeDuck() {
      const d = new THREE.Group();
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), gagMats.duck);
      body.scale.set(1, 0.75, 1.25);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 10), gagMats.duck);
      head.position.set(0, 0.12, 0.09);
      const beak = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.025, 0.07), gagMats.beak);
      beak.position.set(0, 0.11, 0.18);
      d.add(body, head, beak);
      for (const s of [-1, 1]) {
        const e = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), gagMats.eye);
        e.position.set(s * 0.045, 0.15, 0.15);
        d.add(e);
      }
      return d;
    }
    function setupGag(p) {
      const parent = p.grp.parent;
      const st = { peek: 0, peekT: 0, bounce: 0 };
      if (p.gag === 'newspaper') {
        st.obj = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.67), gagMats.paper);
        p.real.hold = 1;
      } else if (p.gag === 'phone') {
        st.obj = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.2, 0.1), gagMats.phone);
        p.real.phone = 1;
      } else if (p.gag === 'duck') st.obj = makeDuck();
      if (st.obj) parent.add(st.obj);
      p.gagState = st;
    }
    const _gp = new THREE.Vector3(), _gq = new THREE.Vector3();
    function updateGag(p, dt, t) {
      const st = p.gagState;
      if (!st.obj) return;
      st.obj.visible = !!(p.real && p.real.group.visible);
      if (!st.obj.visible) return;
      const parent = p.grp.parent;
      const yawP = p.grp.rotation.y;
      const fwd = _gq.set(Math.sin(yawP), 0, Math.cos(yawP));
      st.obj.rotation.set(0, yawP, 0);
      if (p.gag === 'newspaper') {
        // held up in front of the face; lowered a bit to peek over it
        st.peekT += ((st.peek ? 1 : 0) - st.peekT) * Math.min(1, dt * 6);
        p.real.bone('Head').getWorldPosition(_gp);
        _gp.addScaledVector(fwd, 0.42);
        _gp.y += 0.02 - st.peekT * 0.32;
        p.real.hold = 1 - st.peekT * 0.25;
      } else if (p.gag === 'phone') {
        p.real.bone('hand_r').getWorldPosition(_gp);
        _gp.y += 0.06;
      } else if (p.gag === 'duck') {
        p.real.bone('Head').getWorldPosition(_gp);
        st.bounce = Math.max(0, st.bounce - dt * 2.5);
        _gp.y += 0.32 + Math.sin(st.bounce * Math.PI) * 0.18;
        st.obj.rotation.z = Math.sin(t * 2) * 0.08;
      }
      st.obj.position.copy(_gp).sub(parent.position);
    }

    // Shop gag: a toilet roll flies at the hero, bounces and unrolls across the floor (no damage)
    const rolls = [];
    function throwRoll(sitter) {
      if (!insideBuilding || !sitter) return;
      const parent = insideBuilding.group;
      const from = new THREE.Vector3();
      (sitter.real ? sitter.real.bone('hand_r') : sitter.grp).getWorldPosition(from);
      const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.2, 14), gagMats.roll);
      roll.position.copy(from).sub(parent.position);
      parent.add(roll);
      const to = hero.position.clone().sub(parent.position);
      const dir = new THREE.Vector3(to.x - roll.position.x, 0, to.z - roll.position.z);
      const d = Math.max(1, dir.length());
      dir.normalize();
      const floorY = currentFloor * FLOOR_H + 0.13;
      sfxSwing();
      rolls.push({ roll, parent, vel: new THREE.Vector3(dir.x * d * 1.1, 4.5, dir.z * d * 1.1), dir, floorY, landed: null, strip: null, life: 12 });
    }
    function updateRolls(dt) {
      for (let i = rolls.length - 1; i >= 0; i--) {
        const r = rolls[i];
        r.life -= dt;
        if (!r.landed) {
          r.vel.y += GRAVITY * dt;
          r.roll.position.addScaledVector(r.vel, dt);
          r.roll.rotation.x += dt * 12;
          if (r.roll.position.y <= r.floorY) {
            r.roll.position.y = r.floorY;
            r.landed = r.roll.position.clone();
            r.speed = Math.max(2.5, Math.hypot(r.vel.x, r.vel.z) * 0.6);
            sfxLand();
            // the unrolled paper trail
            r.strip = new THREE.Mesh(new THREE.PlaneGeometry(0.19, 1), gagMats.roll);
            r.strip.rotation.set(-Math.PI / 2, 0, -Math.atan2(r.dir.x, r.dir.z) + Math.PI);
            r.strip.scale.y = 0.001;
            r.parent.add(r.strip);
          }
        } else if (r.speed > 0) {
          r.roll.position.addScaledVector(r.dir, r.speed * dt);
          r.speed = Math.max(0, r.speed - dt * 1.6);
          // roll on its side, axis across the direction of travel
          r.roll.rotation.set(0, Math.atan2(r.dir.x, r.dir.z), 0);
          r.roll.rotateZ(Math.PI / 2);
          const len = r.roll.position.distanceTo(r.landed);
          r.strip.scale.y = Math.max(0.001, len);
          r.strip.position.copy(r.landed).lerp(r.roll.position, 0.5);
          r.strip.position.y = currentFloor * FLOOR_H + 0.01;
        }
        if (r.life <= 0 || !r.parent.visible) {
          r.parent.remove(r.roll);
          if (r.strip) r.parent.remove(r.strip);
          rolls.splice(i, 1);
        }
      }
    }

    function updateIndoorPeople(dt, t) {
      updateToiletVisit();
      updateRolls(dt);
      for (const p of indoorPeople) {
        if (!p.grp.parent.visible) continue;
        if (p.gag && p.real && !p.gagState) setupGag(p);
        if (p.gagState) updateGag(p, dt, t);
        realLOD(p, dt, true, p.mode === 'walk' ? 'Walk_Loop' : p.idleClip, p.mode === 'walk' ? 1.15 : 1);
        if (p.mode === 'walk') {
          const target = p.leg ? p.to : p.from;
          const dir = new THREE.Vector3().subVectors(target, p.grp.position);
          dir.y = 0;
          if (dir.length() < 0.3) { p.leg = 1 - p.leg; continue; }
          dir.normalize();
          p.grp.position.addScaledVector(dir, 1.6 * dt);
          p.grp.lookAt(target.x, p.grp.position.y, target.z);
          const sw = Math.sin(t * 7 + p.phase) * 0.5;
          p.hipL.rotation.x = sw; p.hipR.rotation.x = -sw;
          p.shoulderL.rotation.x = -sw * 0.7; p.shoulderR.rotation.x = sw * 0.7;
        } else if (p.mode === 'stand') {
          // idle: weight shift and the odd arm gesture
          p.grp.rotation.z = Math.sin(t * 1.3 + p.phase) * 0.03;
          p.shoulderR.rotation.x = Math.max(0, Math.sin(t * 0.7 + p.phase)) * -0.6;
        }
      }
    }

    // Orbs and Voltbots inside: the same spots in every building of a type,
    // but collected orbs / beaten Voltbots are remembered per building.
    const INDOOR_ORBS = [[0, -4, 8], [0, 6, -3], [1, 0, -0.5], [1, -6, -10], [2, 5, -1], [2, -3, -11]];
    const INDOOR_BOTS = [[0, 4, -1.5], [1, 3, 0], [2, -1, 3]];
    const buildingProgress = new Map(); // enterable -> { orbs: Set, bots: Set, meds: Set }
    let indoorOrbs = [];
    // Medicine bottles on the shop floor (Max's idea): walk into one to drink it
    // and get health back. Each shop's bottles stay drunk once they're gone.
    // floor, x, z, height of the surface it stands on (checkout counters, tops of the shelf islands;
    // furniture is 1.4x its size in metres, see furniture.js S)
    const SHOP_MEDS = [[0, 5.15, 7.2, 1.33], [0, 8.35, 7.2, 1.33], [0, -1.5, -3.6, 2.24], [0, 5.5, -3.6, 2.24]];
    const MED_HEAL = 40;
    let indoorMeds = [];
    const medLabelTex = (() => {
      const c = document.createElement('canvas'); c.width = 64; c.height = 64;
      const g = c.getContext('2d');
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 64);
      g.fillStyle = '#e8263a'; g.fillRect(24, 10, 16, 44); g.fillRect(10, 24, 44, 16);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    })();
    const medParts = {
      body: new THREE.CylinderGeometry(0.13, 0.13, 0.34, 14),
      neck: new THREE.CylinderGeometry(0.07, 0.11, 0.08, 14),
      cap: new THREE.CylinderGeometry(0.08, 0.08, 0.08, 14),
      label: new THREE.CylinderGeometry(0.135, 0.135, 0.16, 14, 1, true),
      glass: new THREE.MeshStandardMaterial({ color: 0xff4f8b, emissive: 0x8a1240, emissiveIntensity: 0.6, roughness: 0.2, transparent: true, opacity: 0.85 }),
      capMat: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5 }),
      labelMat: new THREE.MeshStandardMaterial({ map: medLabelTex, roughness: 0.6 }),
      glow: new THREE.MeshBasicMaterial({ color: 0x7dff9a, transparent: true, opacity: 0.22, depthWrite: false }),
      glowGeo: new THREE.SphereGeometry(0.36, 12, 10),
    };
    function makeMedicine() {
      const g = new THREE.Group();
      const body = new THREE.Mesh(medParts.body, medParts.glass); body.position.y = 0.17;
      const neck = new THREE.Mesh(medParts.neck, medParts.glass); neck.position.y = 0.38;
      const cap = new THREE.Mesh(medParts.cap, medParts.capMat); cap.position.y = 0.46;
      const label = new THREE.Mesh(medParts.label, medParts.labelMat); label.position.y = 0.17;
      const glow = new THREE.Mesh(medParts.glowGeo, medParts.glow); glow.position.y = 0.25;
      g.add(body, neck, cap, label, glow);
      g.scale.setScalar(1.3);
      return g;
    }
    let indoorBots = [];
    function populateInterior(ent, interior) {
      if (!buildingProgress.has(ent)) buildingProgress.set(ent, { orbs: new Set(), bots: new Set(), meds: new Set() });
      const prog = buildingProgress.get(ent);
      const o = interior.origin;
      if (interior.type === 'shop') {
        SHOP_MEDS.forEach(([k, x, z, h], i) => {
          if (prog.meds.has(i)) return;
          const med = makeMedicine();
          med.position.set(o.x + x, o.y + k * FLOOR_H + h, o.z + z);
          med.userData = { idx: i, floorY: o.y + k * FLOOR_H, baseY: med.position.y, phase: Math.random() * 6 };
          scene.add(med);
          indoorMeds.push(med);
        });
      }
      INDOOR_ORBS.forEach(([k, x, z], i) => {
        if (prog.orbs.has(i)) return;
        const orb = new THREE.Mesh(orbGeo, orbMat);
        orb.position.set(o.x + x, k * FLOOR_H + 2.6, o.z + z);
        orb.userData = { baseY: orb.position.y - 0.5, phase: Math.random() * 6, indoorIdx: i };
        scene.add(orb);
        orbs.push(orb);
        indoorOrbs.push(orb);
      });
      // the orb hidden in the restroom, low down next to the toilet
      const tp = TOILETS[interior.type];
      if (tp && !prog.orbs.has('toilet')) {
        const orb = new THREE.Mesh(orbGeo, orbMat);
        orb.scale.setScalar(0.4);
        orb.position.set(o.x + tp.orb[0], tp.k * FLOOR_H + 0.4, o.z + tp.orb[1]);
        orb.userData = { baseY: orb.position.y, bob: 0.06, phase: Math.random() * 6, indoorIdx: 'toilet' };
        scene.add(orb);
        orbs.push(orb);
        indoorOrbs.push(orb);
      }
      INDOOR_BOTS.forEach(([k, x, z], i) => {
        if (prog.bots.has(i)) return;
        const en = makeEnemy(o.x + x, o.z + z, k * FLOOR_H, 'grunt');
        en.indoor = { interior, idx: i, floor: k };
        enemies.push(en);
        indoorBots.push(en);
      });
    }
    function clearInterior(ent) {
      const prog = ent && buildingProgress.get(ent);
      for (const orb of indoorOrbs) {
        if (orbs.includes(orb)) { scene.remove(orb); orbs.splice(orbs.indexOf(orb), 1); }
        else if (prog) prog.orbs.add(orb.userData.indoorIdx);
      }
      for (const en of indoorBots) {
        if (!en.alive && prog) prog.bots.add(en.indoor.idx);
        scene.remove(en.mesh);
        const i = enemies.indexOf(en);
        if (i >= 0) enemies.splice(i, 1);
      }
      indoorOrbs = [];
      indoorBots = [];
      for (const med of indoorMeds) scene.remove(med);
      indoorMeds = [];
    }
    const tmpPos = new THREE.Vector3(), zeroVel = new THREE.Vector3();
    // keep indoor Voltbots out of walls/furniture; they only wake up on the hero's floor
    function indoorBotActive(en) {
      if (!en.indoor) return true;
      return insideBuilding === en.indoor.interior && currentFloor === en.indoor.floor;
    }
    function constrainIndoorBot(en) {
      tmpPos.set(en.mesh.position.x, en.groundY + 1.5, en.mesh.position.z);
      zeroVel.set(0, 0, 0);
      collideInterior(en.indoor.interior, tmpPos, zeroVel);
      en.mesh.position.x = tmpPos.x;
      en.mesh.position.z = tmpPos.z;
    }
    let useRequested = false;
    let useShown = null;
    // A fixed rig of interior lights that moves to whichever floor the hero is
    // on. Keeping the light count constant avoids shader recompiles (a visible
    // hitch on iPad) every time the hero goes in or out.
    const interiorLights = [0, 1, 2].map(() => {
      const l = new THREE.PointLight(0xffffff, 0, 24, 0);
      l.position.set(4000, -500, 0);
      scene.add(l);
      return l;
    });
    const SUN_OUTSIDE = sun.intensity, HEMI_OUTSIDE = hemi.intensity;

    let insideBuilding = null; // the interior object while indoors, else null
    let currentEnterable = null; // the city building the hero went into
    let currentFloor = 0;
    let doorCooldown = 0;
    let elevatorRide = null; // { target, t } while the elevator is moving
    let elevatorShown = null; // floor shown on the elevator panel, or null when hidden

    function placeInteriorLights() {
      const spots = insideBuilding.lightSpots(currentFloor);
      interiorLights.forEach((l, i) => {
        l.position.copy(spots[i]);
        l.color.setHex(insideBuilding.lightColor);
        l.intensity = (i === 0 ? 2.6 : 2.0) * (insideBuilding.lightsOn ? 1 : 0.08);
      });
    }
    function setIndoors(interior) {
      insideBuilding = interior;
      for (const i of Object.values(interiors)) i.group.visible = i === interior;
      setIndoorsUI(!!interior);
      sun.intensity = interior ? 0.15 : SUN_OUTSIDE;
      hemi.intensity = interior ? 0.45 : HEMI_OUTSIDE;
      if (interior) placeInteriorLights();
      else interiorLights.forEach(l => { l.intensity = 0; l.position.set(4000, -500, 0); });
    }
    function floorMsg() {
      return `${insideBuilding.label} · Floor ${currentFloor + 1}: ${insideBuilding.floorNames[currentFloor]}`;
    }

    function enterBuilding(ent, via) {
      zip = null;
      setScope(false);
      if (wallRun) endWallRun();
      clearInterior(currentEnterable);
      currentEnterable = ent;
      const interior = interiors[ent.type];
      populateInterior(ent, interior);
      toiletMet = false;
      isSwinging = false;
      heroVelocity.set(0, 0, 0);
      if (via === 'roof') {
        hero.position.copy(interior.roofSpawn);
        yaw = interior.roofSpawnYaw;
      } else {
        hero.position.copy(interior.streetSpawn);
        yaw = interior.streetSpawnYaw;
      }
      currentFloor = interior.floorAt(hero.position.y);
      setIndoors(interior);
      camInit = false;
      doorCooldown = 1.0;
      showMsg(floorMsg(), 2500);
      sfxRelease();
    }
    function exitBuilding(via) {
      const ent = currentEnterable;
      isSwinging = false;
      heroVelocity.set(0, 0, 0);
      elevatorRide = null;
      clearInterior(ent);
      setIndoors(null);
      if (ent) {
        hero.position.copy(via === 'roof' ? ent.roofSpawn : ent.streetSpawn);
      } else {
        hero.position.set(0, 1.5, 0);
      }
      yaw = ent && via !== 'roof' ? ent.exitYaw : 0; // face away from the door
      camInit = false;
      doorCooldown = 1.0;
      showMsg(via === 'roof' ? 'Out on the roof!' : 'Back outside');
      sfxRelease();
    }
    function updateBuildingEntry(dt) {
      if (doorCooldown > 0) doorCooldown -= dt;
      if (doorCooldown > 0) return;
      if (!insideBuilding) {
        for (const e of enterables) {
          if (hero.position.distanceTo(e.doorPos) < 2.2) { enterBuilding(e, 'street'); break; }
          if (hero.position.distanceTo(e.hutDoorPos) < 1.6) { enterBuilding(e, 'roof'); break; }
        }
      } else if (hero.position.distanceTo(insideBuilding.streetExit) < 1.8) {
        exitBuilding('street');
      } else if (hero.position.distanceTo(insideBuilding.roofExit) < 1.8) {
        exitBuilding('roof');
      }
    }

    function sfxDing() {
      playTone({ freq: 1320, duration: 0.25, type: 'sine', gain: 0.12 });
      playTone({ freq: 990, duration: 0.35, type: 'sine', gain: 0.1, delay: 0.18 });
    }
    elevatorGoRef.current = (target) => {
      if (!insideBuilding || elevatorRide || target === currentFloor) return;
      elevatorRide = { target, t: 1.1 };
      showMsg(target > currentFloor ? 'Going up…' : 'Going down…');
    };
    function updateInterior(dt) {
      if (!insideBuilding) {
        if (elevatorShown !== null) { elevatorShown = null; setElevatorFloor(null); }
        if (useShown !== null) { useShown = null; setUseHint(null); }
        useRequested = false;
        return;
      }
      if (elevatorRide) {
        heroVelocity.set(0, 0, 0);
        elevatorRide.t -= dt;
        if (elevatorRide.t <= 0) {
          hero.position.y += (elevatorRide.target - currentFloor) * FLOOR_H;
          elevatorRide = null;
          camInit = false;
          sfxDing();
        }
      }
      updateElevatorDoors(insideBuilding, hero.position, dt, !!elevatorRide);

      // doors and fridge doors swing open as the hero walks up
      for (const sw of insideBuilding.swings) {
        if (!sw.worldPos) { sw.worldPos = new THREE.Vector3(); sw.pivot.getWorldPosition(sw.worldPos); }
        const near = sw.floor === currentFloor &&
          Math.hypot(hero.position.x - sw.worldPos.x, hero.position.z - sw.worldPos.z) < 3;
        sw.open += ((near ? 1 : 0) - sw.open) * Math.min(1, dt * 5);
        sw.pivot.rotation.y = sw.pivot.userData.baseRot - sw.open * sw.max;
      }
      // nearest thing to USE (light switch / TV)
      let nearest = null, nd = 2.6;
      for (const u of insideBuilding.uses) {
        if (u.floor !== currentFloor) continue;
        if (!u.worldPos) { u.worldPos = new THREE.Vector3(); u.obj.getWorldPosition(u.worldPos); }
        const d = Math.hypot(hero.position.x - u.worldPos.x, hero.position.z - u.worldPos.z);
        if (d < nd) { nd = d; nearest = u; }
      }
      const hint = nearest ? (nearest.kind === 'switch' ? (insideBuilding.lightsOn ? 'Lights off' : 'Lights on') : (insideBuilding.tvsOn ? 'TV off' : 'TV on')) : null;
      if (hint !== useShown) { useShown = hint; setUseHint(hint); }
      if (useRequested) {
        useRequested = false;
        if (nearest && nearest.kind === 'switch') {
          insideBuilding.lightsOn = !insideBuilding.lightsOn;
          insideBuilding.ceilingMat.color.setHex(insideBuilding.lightsOn ? 0xfffaf0 : 0x2a2a2a);
          placeInteriorLights();
          playTone({ freq: 1800, duration: 0.04, type: 'square', gain: 0.08 });
        } else if (nearest && nearest.kind === 'tv') {
          insideBuilding.tvsOn = !insideBuilding.tvsOn;
          insideBuilding.tvMat.color.setHex(insideBuilding.tvsOn ? 0xffffff : 0x050505);
          playTone({ freq: 240, freqEnd: 900, duration: 0.15, type: 'sine', gain: 0.08 });
        }
      }

      const floor = insideBuilding.floorAt(hero.position.y);
      if (floor !== currentFloor) {
        currentFloor = floor;
        placeInteriorLights();
        showMsg(floorMsg(), 2500);
      }
      // safety net: fell out of the level somehow
      if (hero.position.y < insideBuilding.origin.y - 10) {
        hero.position.copy(insideBuilding.streetSpawn);
        heroVelocity.set(0, 0, 0);
      }

      const show = insideBuilding.inElevator(hero.position) && !elevatorRide ? currentFloor : null;
      if (show !== elevatorShown) { elevatorShown = show; setElevatorFloor(show); }
    }

    // ---------- Hero ----------
    const heroRig = buildHero(THREE);
    const hero = heroRig.root;
    const { shoulderL, shoulderR, hipL, hipR } = heroRig;
    // the realistic hero model replaces the shape-built body once it has loaded
    const realHero = loadRealHero(THREE, heroRig);
    applyOutfitRef.current = (id, maskOn) => { heroRig.applyOutfit(id, maskOn); realHero.applyOutfit(id, maskOn); };
    applyOutfitRef.current(outfitRef.current.id, outfitRef.current.mask);
    // which animation the realistic hero should play right now
    function heroAnimState() {
      const sp = Math.hypot(heroVelocity.x, heroVelocity.z);
      let mode = 'idle';
      if (swim) return { mode: swim.moving ? 'swim' : 'tread', speed: sp, anchor: null };
      if (zip) mode = 'zip';
      else if (wallRun) mode = 'wall';
      else if (isSwinging) mode = 'swing';
      else if (!onGround) mode = heroVelocity.y > 2 ? 'jump' : 'fall';
      else if (sp > 9) mode = 'sprint';
      else if (sp > 3.2) mode = 'jog';
      else if (sp > 0.6) mode = 'walk';
      return { mode, speed: sp, anchor: zip ? zip.to : isSwinging ? swingAnchor : null };
    }
    hero.position.set(0, 1.5, 0);
    scene.add(hero);

    // ---------- Control state ----------
    const heroVelocity = new THREE.Vector3();
    let isSwinging = false;
    let swingAnchor = null;
    let swingLength = 0;
    let onGround = false;
    let onGroundPrev = false;
    let webLine = null;
    let yaw = 0, pitch = -0.15;
    let webPressed = false;
    let jumpPressed = false;
    let fightRequested = false;
    let playerHealth = 100;
    let invincibleT = 0;
    let attackCooldownT = 0;
    let punchT = 0;
    let shakeT = 0, shakeMag = 0;
    const PUNCH_DURATION = 0.28;
    const smoothedJoy = { x: 0, y: 0 };
    const joystick = { active: false, id: null, originX: 0, originY: 0, x: 0, y: 0 };
    const look = { active: false, id: null, lastX: 0, lastY: 0 };
    const GRAVITY = -28;
    const JOY_RADIUS = 55;
    const camPos = new THREE.Vector3();
    const camLookAt = new THREE.Vector3();
    let camInit = false;

    // ---------- Procedural sound effects (no audio files — synthesized on the fly) ----------
    function playTone({ freq = 440, freqEnd = null, duration = 0.15, type = 'sine', gain = 0.15, delay = 0 }) {
      if (!audioCtx) return;
      const t0 = audioCtx.currentTime + delay;
      const osc = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + duration);
      g.gain.setValueAtTime(gain, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      osc.connect(g).connect(audioCtx.destination);
      osc.start(t0);
      osc.stop(t0 + duration + 0.02);
    }
    function playNoise({ duration = 0.2, gain = 0.25, filterFreq = 800, delay = 0 }) {
      if (!audioCtx) return;
      const t0 = audioCtx.currentTime + delay;
      const bufferSize = Math.max(1, Math.floor(audioCtx.sampleRate * duration));
      const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
      const src = audioCtx.createBufferSource();
      src.buffer = buffer;
      const filter = audioCtx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = filterFreq;
      const g = audioCtx.createGain();
      g.gain.setValueAtTime(gain, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
      src.connect(filter).connect(g).connect(audioCtx.destination);
      src.start(t0);
    }
    function sfxSwing() { playTone({ freq: 260, freqEnd: 640, duration: 0.16, type: 'sine', gain: 0.14 }); }
    function sfxRelease() { playTone({ freq: 500, freqEnd: 340, duration: 0.1, type: 'sine', gain: 0.08 }); }
    function sfxJump() { playTone({ freq: 420, freqEnd: 760, duration: 0.12, type: 'triangle', gain: 0.14 }); }
    function sfxLand() { playNoise({ duration: 0.14, gain: 0.22, filterFreq: 350 }); }
    function sfxPunch() { playTone({ freq: 180, type: 'square', duration: 0.07, gain: 0.18 }); }
    function sfxHit() { playTone({ freq: 900, freqEnd: 280, duration: 0.1, type: 'sawtooth', gain: 0.14 }); }
    function sfxDefeat() {
      playNoise({ duration: 0.3, gain: 0.28, filterFreq: 1200 });
      playTone({ freq: 520, freqEnd: 120, duration: 0.3, type: 'sawtooth', gain: 0.12, delay: 0.02 });
    }
    function sfxOrb() { playTone({ freq: 760, freqEnd: 1400, duration: 0.14, type: 'sine', gain: 0.16 }); }
    function sfxDamage() { playTone({ freq: 180, freqEnd: 70, duration: 0.22, type: 'sawtooth', gain: 0.2 }); }
    function sfxZap() { playTone({ freq: 1100, freqEnd: 500, duration: 0.09, type: 'square', gain: 0.1 }); }

    // ---------- Lightweight particle bursts (hit sparks, dust, explosions) ----------
    const particles = [];
    const particleGeo = new THREE.BoxGeometry(0.12, 0.12, 0.12);
    // Mild cartoon blood (Bonnie OK'd 2026-11-26): a few small red drops that fall and fade. Hero + human villains only.
    // 2026-11-26: Bonnie OK'd "a little more, nothing too gory": more/bigger drops + a few small
    // drip marks on the ground that fade away after a few seconds (max 24 at once).
    const dripGeo = new THREE.CircleGeometry(0.14, 10);
    dripGeo.rotateX(-Math.PI / 2);
    const drips = [];
    function bloodSplash(pos) {
      spawnBurst(pos, 0xb3121b, 9, { speed: 4.5, life: 0.6, gravity: -20, size: 0.55 });
      const groundY = insideBuilding
        ? interiorGroundBelow(insideBuilding, pos.x, pos.y, pos.z)
        : getGroundHeightBelow(pos.x, pos.y, pos.z);
      const n = 2 + Math.floor(Math.random() * 2);
      for (let i = 0; i < n; i++) {
        if (drips.length >= 24) { const old = drips.shift(); scene.remove(old.mesh); old.mesh.material.dispose(); }
        const mesh = new THREE.Mesh(dripGeo, new THREE.MeshBasicMaterial({ color: 0x8e0f16, transparent: true, opacity: 0.85, depthWrite: false }));
        mesh.position.set(pos.x + (Math.random() - 0.5) * 1.2, groundY + 0.03, pos.z + (Math.random() - 0.5) * 1.2);
        mesh.scale.setScalar(0.6 + Math.random() * 0.8);
        scene.add(mesh);
        drips.push({ mesh, t: 0 });
      }
    }
    // splashes when the hero wades in the sea
    let splashT = 0;
    function updateWaterSplash(dt) {
      if (driving || insideBuilding || !outskirts.inWater(hero.position.x, hero.position.z) || hero.position.y > 2.2 || (swim && swim.depth > 0.5)) return;
      const sp = Math.hypot(heroVelocity.x, heroVelocity.z);
      splashT -= dt;
      if (sp > 1 && splashT <= 0) {
        splashT = swim ? 0.32 : 0.18;
        spawnBurst(new THREE.Vector3(hero.position.x, 0.4, hero.position.z), 0xe8f6ff, 4, { speed: 3, life: 0.4, gravity: -14, size: 0.5 });
      }
    }
    function updateDrips(dt) {
      for (let i = drips.length - 1; i >= 0; i--) {
        const d = drips[i];
        d.t += dt;
        if (d.t > 2.5) d.mesh.material.opacity = Math.max(0, 0.85 * (1 - (d.t - 2.5) / 1.5));
        if (d.t > 4) { scene.remove(d.mesh); d.mesh.material.dispose(); drips.splice(i, 1); }
      }
    }
    function spawnBurst(pos, color, count = 10, opts = {}) {
      const { speed = 6, life = 0.5, gravity = -18, size = 1 } = opts;
      for (let i = 0; i < count; i++) {
        const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1 });
        const m = new THREE.Mesh(particleGeo, mat);
        m.scale.setScalar(size);
        m.position.copy(pos);
        scene.add(m);
        const dir = new THREE.Vector3((Math.random() - 0.5), Math.random() * 0.6 + 0.2, (Math.random() - 0.5)).normalize();
        const vel = dir.multiplyScalar(speed * (0.5 + Math.random() * 0.5));
        particles.push({ mesh: m, vel, life, maxLife: life, gravity });
      }
    }
    function updateParticles(dt) {
      updateDrips(dt);
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.vel.y += p.gravity * dt;
        p.mesh.position.addScaledVector(p.vel, dt);
        p.life -= dt;
        p.mesh.material.opacity = Math.max(0, p.life / p.maxLife);
        p.mesh.scale.multiplyScalar(0.98);
        if (p.life <= 0) {
          scene.remove(p.mesh);
          p.mesh.material.dispose();
          particles.splice(i, 1);
        }
      }
    }

    // ---------- Flyer projectiles ----------
    const projectiles = [];
    const projGeo = new THREE.SphereGeometry(0.18, 8, 8);
    const projMat = new THREE.MeshStandardMaterial({ color: 0xff3355, emissive: 0xff3355, emissiveIntensity: 1.5 });
    function spawnProjectile(from, to, opts = {}) {
      const { speed = 20, damage = 10 } = opts;
      const m = new THREE.Mesh(projGeo, projMat);
      m.position.copy(from);
      scene.add(m);
      const dir = new THREE.Vector3().subVectors(to, from).normalize();
      projectiles.push({ mesh: m, vel: dir.multiplyScalar(speed), damage, life: 3 });
    }
    function updateProjectiles(dt) {
      for (let i = projectiles.length - 1; i >= 0; i--) {
        const p = projectiles[i];
        p.mesh.position.addScaledVector(p.vel, dt);
        p.life -= dt;
        if (p.mesh.position.distanceTo(hero.position) < 1.3) {
          damagePlayer(p.damage, p.vel.clone().normalize(), 3);
          spawnBurst(p.mesh.position, 0xff3355, 6, { speed: 4, life: 0.3, size: 0.6 });
          scene.remove(p.mesh);
          projectiles.splice(i, 1);
          continue;
        }
        if (p.life <= 0) { scene.remove(p.mesh); projectiles.splice(i, 1); }
      }
    }

    let msgTimeout;
    function showMsg(t, ms = 900) {
      setMessage(t);
      clearTimeout(msgTimeout);
      msgTimeout = setTimeout(() => setMessage(''), ms);
    }

    function triggerShake(mag, dur) {
      shakeMag = Math.max(shakeMag, mag);
      shakeT = Math.max(shakeT, dur);
    }

    // ---------- Focus Charge (see focus.js) ----------
    // Focus only charges while the hero is standing on something solid.
    const focus = createFocus(THREE, {
      hero, scene, audioCtx, spawnBurst, showMsg,
      canFocus: () => !driving && onGround && !isSwinging && !zip && !wallRun && !scope && !story.inCutscene,
      onHud: (hud) => setFocusHud(hud),
    });
    focusRef.current = focus;
    let superSwingOn = false; // the current swing is a Super Swing
    let superTrailT = 0;      // light trail keeps going briefly after letting go
    let sinceHitT = 99;       // seconds since the hero was last hurt

    function raycastFromCamera() {
      const dir = new THREE.Vector3(0, 0, -1);
      dir.applyEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
      const origin = hero.position.clone().add(new THREE.Vector3(0, -0.4, 0));
      const raycaster = new THREE.Raycaster(origin, dir, 0, 140);
      const hits = raycaster.intersectObjects([...buildings, ...roofParts], false);
      if (hits.length > 0) return hits[0].point;
      return origin.clone().add(dir.multiplyScalar(60)).setY(Math.max(30, origin.y + 15));
    }

    // ---------- Swinging (Spider-Man 2 style) ----------
    // Auto-aim: the web grabs the best building point ahead of and above the
    // hero, in the direction they're moving (or looking), instead of wherever
    // the camera ray happens to land.
    const lastMove = new THREE.Vector3(); // joystick direction in world space, from updateHero
    const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
    function findAnchor() {
      const hp = hero.position;
      const dir = new THREE.Vector3(heroVelocity.x, 0, heroVelocity.z);
      if (lastMove.lengthSq() > 0.04) dir.copy(lastMove);
      else if (dir.lengthSq() < 9) dir.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      dir.normalize();
      const ideal = hp.clone().addScaledVector(dir, 16).add(new THREE.Vector3(0, 14, 0));
      let best = null, bestScore = Infinity;
      const pt = new THREE.Vector3();
      for (const b of buildings) {
        const p = b.geometry.parameters;
        const top = b.position.y + p.height / 2;
        if (top < hp.y + 3 || p.width < 3) continue;
        if (Math.abs(b.position.x - hp.x) > 70 || Math.abs(b.position.z - hp.z) > 70) continue;
        const hw = p.width / 2, hd = p.depth / 2;
        pt.set(clampN(ideal.x, b.position.x - hw, b.position.x + hw), clampN(ideal.y, hp.y + 4, top), clampN(ideal.z, b.position.z - hd, b.position.z + hd));
        // if the ideal point is inside the building, use the nearest wall instead
        const ix = hw - Math.abs(pt.x - b.position.x), iz = hd - Math.abs(pt.z - b.position.z);
        if (ix > 0.01 && iz > 0.01) {
          if (ix < iz) pt.x = b.position.x + Math.sign(pt.x - b.position.x || 1) * hw;
          else pt.z = b.position.z + Math.sign(pt.z - b.position.z || 1) * hd;
        }
        const d = pt.distanceTo(hp);
        if (d < 6 || d > 48) continue;
        const ahead = ((pt.x - hp.x) * dir.x + (pt.z - hp.z) * dir.z) / Math.max(0.01, Math.hypot(pt.x - hp.x, pt.z - hp.z));
        const score = pt.distanceTo(ideal) + (ahead < 0 ? 30 : (1 - ahead) * 6);
        if (score < bestScore) { bestScore = score; best = pt.clone(); }
      }
      return best;
    }
    function startSwing() {
      if (isSwinging) return;
      setScope(false);
      if (wallRun) endWallRun();
      zip = null;
      const point = findAnchor() || raycastFromCamera();
      swingAnchor = point;
      swingLength = hero.position.distanceTo(point) * 0.92; // a little pull as the web catches
      isSwinging = true;
      sfxSwing();
      superSwingOn = focus.takeSuperSwing();
      if (superSwingOn) {
        swingLength *= 1.12; // a longer rope = a bigger arc
        playTone({ freq: 400, freqEnd: 1200, duration: 0.35, type: 'triangle', gain: 0.12 });
      }
    }
    // Swing boost: letting go near the bottom of the swing, while moving fast,
    // flings the hero forward and up ("perfect release").
    function releaseSwing() {
      if (!isSwinging) return;
      isSwinging = false;
      sfxRelease();
      const below = swingAnchor.y - hero.position.y;
      const side = Math.hypot(hero.position.x - swingAnchor.x, hero.position.z - swingAnchor.z);
      const speed = Math.hypot(heroVelocity.x, heroVelocity.z);
      if (speed > 9 && below > 0 && Math.atan2(side, below) < 0.65 && heroVelocity.y > -4) {
        heroVelocity.x *= 1.3;
        heroVelocity.z *= 1.3;
        heroVelocity.y = Math.max(heroVelocity.y, 0) + 9;
        showMsg('PERFECT RELEASE! ⚡', 900);
        playTone({ freq: 700, freqEnd: 1500, duration: 0.2, type: 'triangle', gain: 0.13 });
      } else {
        heroVelocity.y += 3;
      }
      let maxV = 48;
      if (superSwingOn) {
        // Super Swing release: always a big fling, and a higher speed limit
        superSwingOn = false;
        superTrailT = 1.6;
        heroVelocity.x *= 1.3;
        heroVelocity.z *= 1.3;
        heroVelocity.y = Math.max(heroVelocity.y, 0) + 8;
        maxV = 64;
        showMsg('SUPER SWING! ⚡', 900);
      }
      const v = heroVelocity.length();
      if (v > maxV) heroVelocity.multiplyScalar(maxV / v);
    }

    // Web-zip: shoot a web at the rooftop in front and zip straight onto it
    // (or onto a wall straight ahead, which starts a wall run).
    let zip = null; // { from, to, t, T, roof, wall }
    const zipRay = new THREE.Raycaster();
    function findZipTarget() {
      const look = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
      const fh = new THREE.Vector3(look.x, 0, look.z).normalize();
      const hp = hero.position;
      let best = null, bestScore = Infinity;
      for (const b of buildings) {
        const p = b.geometry.parameters;
        if (p.width < 4 || p.depth < 4) continue;
        const top = b.position.y + p.height / 2;
        if (top > hp.y + 45) continue;
        const dx = b.position.x - hp.x, dz = b.position.z - hp.z;
        const along = dx * fh.x + dz * fh.z;
        if (along < 2 || along > 65) continue;
        const lateral = Math.abs(dx * fh.z - dz * fh.x);
        if (lateral > Math.max(p.width, p.depth) / 2 + 6) continue;
        const hw = p.width / 2, hd = p.depth / 2;
        const to = new THREE.Vector3(clampN(hp.x, b.position.x - hw + 1.5, b.position.x + hw - 1.5), top + 1.5, clampN(hp.z, b.position.z - hd + 1.5, b.position.z + hd - 1.5));
        if (to.distanceTo(hp) < 4) continue;
        const score = lateral * 1.5 + along * 0.4 + Math.max(0, top - hp.y) * 0.3;
        if (score < bestScore) { bestScore = score; best = to; }
      }
      if (best) return { to: best, roof: true };
      zipRay.set(hp, look);
      zipRay.far = 60;
      const hit = zipRay.intersectObjects([...buildings, ...roofParts], false)[0];
      if (hit && hit.face && Math.abs(hit.face.normal.y) < 0.5) {
        const b = hit.object, p = b.geometry.parameters;
        const nx = Math.round(hit.face.normal.x), nz = Math.round(hit.face.normal.z);
        const to = hit.point.clone().add(new THREE.Vector3(nx * HERO_R, 0, nz * HERO_R));
        to.y = Math.max(1.5, to.y);
        return { to, wall: { b, nx, nz, top: b.position.y + p.height / 2 } };
      }
      return null;
    }
    function startZip() {
      if (insideBuilding || zip || story.inCutscene || driving || loo || sleeping || homeIn || (swim && swim.depth > 0.5)) return;
      setScope(false);
      const target = findZipTarget();
      if (!target) { showMsg('Nothing to zip to — look at a building!', 1200); return; }
      if (wallRun) endWallRun();
      isSwinging = false;
      const from = hero.position.clone();
      zip = { from, ...target, t: 0, T: Math.max(0.25, from.distanceTo(target.to) / 50) };
      playTone({ freq: 400, freqEnd: 1800, duration: 0.25, type: 'sawtooth', gain: 0.08 });
    }
    zipRef.current = startZip;

    // Wall run: run up the side of a building while pushing into it.
    let wallRun = null; // { b, nx, nz, top }
    let wallCd = 0;
    let lastWall = null; // wall the hero was pushed out of this frame
    function startWallRun(w) {
      wallRun = { ...w };
      isSwinging = false;
      heroVelocity.set(0, 0, 0);
      showMsg('Wall run!', 700);
    }
    function endWallRun() {
      wallRun = null;
      wallCd = 0.4;
    }
    function updateZipWall(dt, t, moveX, moveZ) {
      if (zip) {
        zip.t += dt;
        const u = Math.min(1, zip.t / zip.T);
        hero.position.lerpVectors(zip.from, zip.to, 1 - (1 - u) * (1 - u));
        hero.position.y += Math.sin(u * Math.PI) * Math.min(3, zip.T * 4);
        heroVelocity.set(0, 0, 0);
        hero.rotation.y = Math.atan2(zip.to.x - zip.from.x, zip.to.z - zip.from.z);
        shoulderR.rotation.x = -2.8; shoulderL.rotation.x = -0.4;
        hipL.rotation.x = 0.6; hipR.rotation.x = 0.3;
        if (u >= 1) {
          const z = zip;
          zip = null;
          if (z.roof) {
            const f = new THREE.Vector3(z.to.x - z.from.x, 0, z.to.z - z.from.z).normalize();
            heroVelocity.set(f.x * 5, 5, f.z * 5);
            sfxLand();
          } else if (z.wall) startWallRun(z.wall);
        }
        return;
      }
      const w = wallRun, b = w.b, p = b.geometry.parameters;
      const into = -(moveX * w.nx + moveZ * w.nz);
      const tx = -w.nz, tz = w.nx;
      const along = moveX * tx + moveZ * tz;
      // stay stuck to the wall, can drift sideways along it
      if (w.nx) hero.position.x = b.position.x + w.nx * (p.width / 2 + HERO_R);
      else hero.position.z = b.position.z + w.nz * (p.depth / 2 + HERO_R);
      hero.position.x += tx * along * 6 * dt;
      hero.position.z += tz * along * 6 * dt;
      const offEdge = w.nx ? Math.abs(hero.position.z - b.position.z) > p.depth / 2 + 0.3 : Math.abs(hero.position.x - b.position.x) > p.width / 2 + 0.3;
      const climbing = into > 0.3;
      hero.position.y += (climbing ? 13 : -5) * dt;
      heroVelocity.set(0, 0, 0);
      hero.rotation.y = Math.atan2(-w.nx, -w.nz);
      hero.rotation.z = 0;
      // running up the wall: legs pumping, arms reaching
      const ph = t * (climbing ? 16 : 6);
      hipL.rotation.x = -0.7 + Math.sin(ph) * 0.8;
      hipR.rotation.x = -0.7 - Math.sin(ph) * 0.8;
      shoulderL.rotation.x = -2.4 + Math.sin(ph) * 0.6;
      shoulderR.rotation.x = -2.4 - Math.sin(ph) * 0.6;
      // run up the wall like it's the floor: body sticks straight out from the
      // wall, feet on the bricks, head pointing away (eases in over ~0.2s)
      const k = Math.min(1, dt * 12);
      heroRig.flip.rotation.x += (-Math.PI / 2 - heroRig.flip.rotation.x) * k;
      heroRig.flip.position.z += (-1.0 - heroRig.flip.position.z) * k;
      const feet = hero.position.y - 1.5;
      if (feet >= w.top - 0.3) {
        // made it to the top: hop over onto the roof
        hero.position.y = w.top + 1.7;
        hero.position.x -= w.nx * 1.4;
        hero.position.z -= w.nz * 1.4;
        endWallRun();
        heroVelocity.set(-w.nx * 4, 5, -w.nz * 4);
        sfxJump();
        showMsg('Up and over!', 800);
        return;
      }
      if (offEdge || (feet <= 0.05 && !climbing)) {
        endWallRun();
        heroVelocity.set(w.nx * 3, 0, w.nz * 3);
        if (hero.position.y < 1.5) hero.position.y = 1.5;
      }
    }

    // Solid building walls: push the hero back out of a building's sides and
    // stop the part of their velocity going into the wall (so they slide along
    // it). Only below the roofline — near the top, checkGround lands them on
    // the roof instead.
    const HERO_R = 0.5;
    function collideWalls() {
      house.catchOnRoof(hero.position);
      if (house.inside(hero.position)) { lastWall = null; return; } // house.walk does the walls at home
      const feet = hero.position.y - 1.5;
      lastWall = null;
      for (const list of [buildings, roofParts]) for (const b of list) {
        const p = b.geometry.parameters;
        const top = b.position.y + p.height / 2, bottom = b.position.y - p.height / 2;
        if (feet >= top - 2.5 || feet + 2.4 <= bottom) continue;
        const hw = p.width / 2 + HERO_R, hd = p.depth / 2 + HERO_R;
        const dx = hero.position.x - b.position.x, dz = hero.position.z - b.position.z;
        if (Math.abs(dx) >= hw || Math.abs(dz) >= hd) continue;
        // push out through the nearest side
        const ox = hw - Math.abs(dx), oz = hd - Math.abs(dz);
        if (ox < oz) {
          hero.position.x = b.position.x + Math.sign(dx || 1) * hw;
          if (heroVelocity.x * Math.sign(dx || 1) < 0) heroVelocity.x = 0;
          lastWall = { b, nx: Math.sign(dx || 1), nz: 0, top };
        } else {
          hero.position.z = b.position.z + Math.sign(dz || 1) * hd;
          if (heroVelocity.z * Math.sign(dz || 1) < 0) heroVelocity.z = 0;
          lastWall = { b, nx: 0, nz: Math.sign(dz || 1), top };
        }
      }
    }

    function checkGround() {
      if (house.inside(hero.position)) { onGround = house.walk(hero.position, heroVelocity, onGroundPrev); return; }
      const base = 1.5 + outskirts.floorY(hero.position.x, hero.position.z); // the sea floor slopes down
      onGround = hero.position.y <= base + 0.0001;
      for (const list of [buildings, roofParts]) for (const b of list) {
        const bb = new THREE.Box3().setFromObject(b);
        if (hero.position.x > bb.min.x - 0.5 && hero.position.x < bb.max.x + 0.5 &&
            hero.position.z > bb.min.z - 0.5 && hero.position.z < bb.max.z + 0.5) {
          if (hero.position.y <= bb.max.y + 1.5 && hero.position.y >= bb.max.y - 1.0 && heroVelocity.y <= 0) {
            hero.position.y = bb.max.y + 1.5;
            heroVelocity.y = 0;
            onGround = true;
          }
        }
      }
      // walking down the beach into the water: stick to the slope
      if (hero.position.y < base || (base < 1.499 && onGroundPrev && heroVelocity.y <= 0 && hero.position.y < base + 0.35)) {
        hero.position.y = base;
        heroVelocity.y = 0;
        onGround = true;
      }
    }

    // ---------- Swimming ----------
    // Out past the shallows Carl swims: joystick to move, UP / DIVE to go up and
    // down. Under water his air runs out slowly; when it's gone he floats up
    // for a breath (it never hurts him).
    const SWIM_TOP = 1.8;      // hero.position.y while swimming on the surface
    const AIR_SECS = 30;
    let swim = null;           // { depth, moving, forced, tilt, bubbleT }
    // Big Lungs perk: time under water adds up over all dives (saved every few
    // seconds and whenever he comes up)
    let diveUnsaved = 0;
    const lungs = () => saveRef.current.perks.bigLungs;
    function saveDiving() {
      if (diveUnsaved <= 0 || lungs().owned) { diveUnsaved = 0; return; }
      const perk = perkById('bigLungs'), before = lungs().progress, now = Math.min(perk.goal, before + diveUnsaved);
      diveUnsaved = 0;
      const owned = now >= perk.goal;
      const next = { ...saveRef.current, perks: { ...saveRef.current.perks, bigLungs: { progress: now, owned, on: owned } } };
      saveRef.current = next; // the game loop may read it again before React redraws
      setSave(s => ({ ...s, perks: next.perks }));
      if (owned) {
        showMsg('🫁 New perk: BIG LUNGS! You can stay underwater forever', 5000);
        [523, 659, 784, 1047].forEach((f, i) => playTone({ freq: f, duration: 0.22, type: 'triangle', gain: 0.13, delay: i * 0.12 }));
      } else if (Math.floor(now / 60) > Math.floor(before / 60)) {
        showMsg(`🫁 Big Lungs: ${clockText(now)} of ${clockText(perk.goal)} underwater`, 2500);
      }
    }
    let air = 1, diveHeld = false, swimTipShown = false, swimUiLast = '';
    function sfxSplash(big) { playNoise({ duration: big ? 0.5 : 0.25, gain: big ? 0.3 : 0.14, filterFreq: big ? 1500 : 1100 }); }
    // one press = one web: after landing in the sea he must press WEB again
    // (holding it used to splash in and out many times a second)
    let webSpent = false, leapT = 0;
    function wantsSwim() {
      if (leapT > 0 && isSwinging) return false;
      if (insideBuilding || driving || zip || wallRun) return false;
      const p = hero.position;
      if (outskirts.floorY(p.x, p.z) > (swim ? -1.0 : -1.15)) return false;
      if (outskirts.overPier(p.x, p.z) && p.y > 0.4) return false; // climbs onto the pier
      return swim ? !isSwinging : p.y <= SWIM_TOP;
    }
    function startSwim() {
      const vy = heroVelocity.y, hard = vy < -8 || isSwinging;
      webSpent = webPressed;
      if (isSwinging) releaseSwing();
      swim = { clear: 2.3, rising: true, depth: Math.max(0, SWIM_TOP - hero.position.y), moving: false, forced: false, tilt: 0, bubbleT: 0.5, vy: Math.max(-7, Math.min(0, vy * 0.3)) };
      onGround = onGroundPrev = false;
      heroVelocity.y = 0;
      hero.rotation.z = 0;
      sfxSplash(hard);
      spawnBurst(new THREE.Vector3(hero.position.x, 0.5, hero.position.z), 0xe8f6ff, hard ? 22 : 6, { speed: hard ? 9 : 3, life: 0.7, gravity: -16, size: 0.7 });
      if (!swimTipShown) { swimTipShown = true; showMsg(isTouch ? 'Hold DIVE to go under, UP to come back' : 'Hold F to dive, Space to come up', 3500); }
    }
    function endSwim() {
      if (!swim) return;
      saveDiving();
      swim = null;
      diveHeld = false;
      heroRig.flip.rotation.x = 0;
      heroRig.flip.position.set(0, 0, 0);
    }
    function updateSwim(dt, t, moveX, moveZ, moveMag) {
      const p = hero.position, SPEED = 3.2, ease = Math.min(1, dt * 3.5);
      swim.moving = moveMag > 0.12;
      heroVelocity.x += (moveX * SPEED - heroVelocity.x) * ease;
      heroVelocity.z += (moveZ * SPEED - heroVelocity.z) * ease;
      if (air <= 0 && !swim.forced) { swim.forced = true; showMsg('Out of air! Floating up for a breath', 2200); }
      const canDive = !focus.focusing && !scope;
      const wantY = swim.forced ? 3 : jumpPressed ? 2.4 : diveHeld && canDive ? -2.4 : 0;
      swim.vy += (wantY - swim.vy) * ease;
      if (wantY < 0 || swim.depth < 0.1) swim.rising = false; // walked in: float up to the top first
      if ((swim.depth < 1.1 || swim.rising) && wantY >= 0) {
        // near the top: float at the surface and bob with the waves
        p.y += (SWIM_TOP + Math.sin(t * 1.7) * 0.06 - p.y) * Math.min(1, dt * 3);
        swim.vy = Math.max(-7, Math.min(0, swim.vy));
      }
      heroVelocity.y = swim.vy;
      p.addScaledVector(heroVelocity, dt);
      collideWalls();
      // belly just above the sand while swimming; higher when he stops, because his legs hang down
      swim.clear += ((swim.moving ? 2.3 : 3.5) - swim.clear) * Math.min(1, dt * 2.5);
      const low = outskirts.floorY(p.x, p.z) + swim.clear;
      if (p.y < Math.min(low, SWIM_TOP)) { p.y += (Math.min(low, SWIM_TOP) - p.y) * Math.min(1, dt * 8); swim.vy = Math.max(0, swim.vy); }
      if (p.y > SWIM_TOP + 0.07) { p.y = SWIM_TOP + 0.07; swim.vy = Math.min(0, swim.vy); }
      const wasUnder = swim.depth > 0.5;
      swim.depth = SWIM_TOP - p.y;
      const under = swim.depth > 0.5;
      if (under !== wasUnder) {
        sfxSplash(false);
        spawnBurst(new THREE.Vector3(p.x, 0.45, p.z), 0xe8f6ff, 7, { speed: 3.5, life: 0.5, gravity: -14, size: 0.6 });
      }
      if (lungs().on) { air = 1; swim.forced = false; }
      if (under) {
        if (!lungs().on) air = Math.max(0, air - dt / AIR_SECS);
        if (!lungs().owned) { diveUnsaved += dt; if (diveUnsaved >= 5) saveDiving(); }
        swim.bubbleT -= dt;
        if (swim.bubbleT <= 0) {
          swim.bubbleT = 0.5 + Math.random() * 0.7;
          const f = hero.rotation.y;
          spawnBurst(new THREE.Vector3(p.x + Math.sin(f) * 1.1, p.y - 1.2, p.z + Math.cos(f) * 1.1), 0xdff7ff, 3, { speed: 0.8, life: 1.3, gravity: 2.5, size: 0.35 });
        }
      } else {
        if (diveUnsaved > 0) saveDiving();
        air = Math.min(1, air + dt / 3);
        if (air > 0.4) swim.forced = false; // a proper breath before he can dive again
      }
      if (swim.moving) hero.rotation.y += angDiff(Math.atan2(moveX, moveZ), hero.rotation.y) * Math.min(1, dt * 5);
      // tip the body up or down, turning around his middle (which is at the waterline height)
      const tiltTo = swim.moving && under ? Math.max(-0.9, Math.min(0.9, -swim.vy * 0.32)) : 0;
      swim.tilt += (tiltTo - swim.tilt) * Math.min(1, dt * 4);
      const py = -1.4;
      heroRig.flip.rotation.x = swim.tilt;
      heroRig.flip.position.set(0, py * (1 - Math.cos(swim.tilt)), -py * Math.sin(swim.tilt));
      if (dirt > 0) dirt = Math.max(0, dirt - dt * 0.3); // the sea washes the mud off
      wet = 1;
      onGround = onGroundPrev = false;
      outskirts.clampHero(p);
    }
    function updateSwimUi() {
      const ui = swim ? { air: Math.round(air * 50) * 2, under: swim.depth > 0.5 && !lungs().on } : null;
      const key = ui ? `${ui.air}${ui.under}` : '';
      if (key !== swimUiLast) { swimUiLast = key; setSwimUi(ui); }
      if (!swim) air = 1;
    }
    // under the surface everything fades into blue-green water
    let underNow = false;
    function updateUnderwaterView() {
      const c = camera.position;
      const under = !insideBuilding && c.y < 0.3 && outskirts.floorY(c.x, c.z) < -0.2;
      if (under === underNow) return;
      underNow = under;
      scene.fog.color.setHex(under ? WATER : HAZE);
      scene.fog.near = under ? 2 : 130;
      scene.fog.far = under ? 52 : 540;
      skyKit.uniforms.under.value = under ? 1 : 0;
      if (!insideBuilding) { // softer light down there
        sun.intensity = SUN_OUTSIDE * (under ? 0.5 : 1);
        hemi.intensity = HEMI_OUTSIDE * (under ? 0.75 : 1);
      }
    }

    function updateHero(dt, t) {
      // camera-relative: the camera sits at (sin yaw, cos yaw) behind the hero,
      // so "forward" is the opposite of that offset
      const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
      const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));

      // smooth the raw joystick input so movement eases in/out instead of snapping
      const kb = keyAxis();
      const still = scope || focus.focusing; // binoculars / Focus: the hero stands still
      const targetJoyX = still ? 0 : joystick.active ? joystick.x : kb.x;
      const targetJoyY = still ? 0 : joystick.active ? joystick.y : kb.y;
      const smoothing = 1 - Math.pow(0.001, dt); // frame-rate independent lerp
      smoothedJoy.x += (targetJoyX - smoothedJoy.x) * smoothing;
      smoothedJoy.y += (targetJoyY - smoothedJoy.y) * smoothing;

      const fwdAmt = -smoothedJoy.y;
      const rightAmt = smoothedJoy.x;
      const moveX = forward.x * fwdAmt + right.x * rightAmt;
      const moveZ = forward.z * fwdAmt + right.z * rightAmt;
      const moveMag = Math.min(1, Math.hypot(fwdAmt, rightAmt));
      lastMove.set(moveX, 0, moveZ);
      if (wallCd > 0) wallCd -= dt;
      if (zip || wallRun) { endSwim(); updateZipWall(dt, t, moveX, moveZ); return; }
      if (wantsSwim()) {
        if (!swim) startSwim();
        updateSwim(dt, t, moveX, moveZ, moveMag);
        return;
      }
      endSwim();

      if (isSwinging) {
        heroVelocity.y += GRAVITY * dt;
        heroVelocity.x += moveX * 22 * dt;
        heroVelocity.z += moveZ * 22 * dt;
        if (superSwingOn) {
          // Super Swing: extra push along the direction of travel = faster swing
          const hs = Math.hypot(heroVelocity.x, heroVelocity.z);
          if (hs > 0.5) {
            heroVelocity.x += (heroVelocity.x / hs) * 16 * dt;
            heroVelocity.z += (heroVelocity.z / hs) * 16 * dt;
          }
        }
        // slight air resistance keeps the swing from feeling twitchy
        heroVelocity.multiplyScalar(0.999);
        hero.position.addScaledVector(heroVelocity, dt);

        const toAnchor = new THREE.Vector3().subVectors(hero.position, swingAnchor);
        const dist = toAnchor.length();
        if (dist > swingLength) {
          // soft rope constraint: pull back toward the rope length gradually
          // instead of snapping instantly, so the swing feels elastic and smooth
          const correctionStrength = 1 - Math.pow(0.0001, dt);
          const targetPos = swingAnchor.clone().add(toAnchor.clone().setLength(swingLength));
          hero.position.lerp(targetPos, correctionStrength);

          const radial = toAnchor.clone().normalize();
          const vDotR = heroVelocity.dot(radial);
          if (vDotR > 0) heroVelocity.addScaledVector(radial, -vDotR * correctionStrength);
        }
      } else {
        const speed = 11;
        heroVelocity.x += (moveX * speed - heroVelocity.x) * smoothing;
        heroVelocity.z += (moveZ * speed - heroVelocity.z) * smoothing;
        heroVelocity.y += GRAVITY * dt;
        if (onGround && jumpPressed && !focus.focusing) { heroVelocity.y = 11; sfxJump(); }
        hero.position.addScaledVector(heroVelocity, dt);
      }

      if (!insideBuilding) {
        collideWalls();
        // pushing into a wall (or swinging into one) starts a wall run
        const nearDoor = house.atWalls(hero.position) || enterables.some(e => (Math.abs(e.doorPos.x - hero.position.x) < 3 && Math.abs(e.doorPos.z - hero.position.z) < 3 && hero.position.y < 4)
          || (Math.abs(e.hutDoorPos.x - hero.position.x) < 2.5 && Math.abs(e.hutDoorPos.z - hero.position.z) < 2.5 && Math.abs(e.hutDoorPos.y - hero.position.y) < 2));
        if (lastWall && !wallRun && wallCd <= 0 && !nearDoor) {
          const into = -(moveX * lastWall.nx + moveZ * lastWall.nz);
          if (into > 0.6 || (isSwinging && into > 0.2)) { startWallRun(lastWall); return; }
        }
      }
      const preLandVY = heroVelocity.y;
      if (insideBuilding) onGround = collideInterior(insideBuilding, hero.position, heroVelocity);
      else checkGround();
      if (onGround && !onGroundPrev && preLandVY < -13) {
        spawnBurst(hero.position.clone(), 0xcfc7b3, 8, { speed: 3, life: 0.4, gravity: -25, size: 0.7 });
        triggerShake(0.1, 0.15);
        sfxLand();
        realHero.oneShot('Jump_Land', 0.35);
        if (!insideBuilding && hero.position.y < 2.5) addDirt(0.025); // dusty landing on the street
      }
      onGroundPrev = onGround;

      const flySpeed = Math.hypot(heroVelocity.x, heroVelocity.z);
      if ((isSwinging || !onGround) && flySpeed > 4) {
        hero.rotation.y = Math.atan2(heroVelocity.x, heroVelocity.z);
        // the camera swings round behind the direction of travel (unless you're steering it)
        if (!look.active && !mouseLook.active && flySpeed > 8) {
          yaw += angDiff(Math.atan2(-heroVelocity.x, -heroVelocity.z), yaw) * Math.min(1, dt * 1.2);
        }
      } else if (moveX !== 0 || moveZ !== 0) hero.rotation.y = Math.atan2(moveX, moveZ);
      if (!insideBuilding) {
        outskirts.clampHero(hero.position);
      }

      // ---- procedural limb animation for a more lifelike, less static pose ----
      const horizSpeed = Math.hypot(heroVelocity.x, heroVelocity.z);
      if (isSwinging) {
        // arms up gripping the line, legs tucked/trailing based on swing speed
        const swingPhase = Math.min(1, horizSpeed / 14);
        shoulderL.rotation.x = -2.1;
        shoulderR.rotation.x = -2.1;
        hipL.rotation.x = 0.5 + swingPhase * 0.4;
        hipR.rotation.x = 0.5 + swingPhase * 0.4;
        // bank the whole body slightly toward the swing's lateral motion
        const lateral = new THREE.Vector3(heroVelocity.x, 0, heroVelocity.z);
        const fwdDot = lateral.dot(forward);
        hero.rotation.z += (THREE.MathUtils.clamp(-fwdDot * 0.02, -0.5, 0.5) - hero.rotation.z) * 0.08;
      } else if (!onGround) {
        // brief falling/jumping pose
        shoulderL.rotation.x += (-0.3 - shoulderL.rotation.x) * 0.15;
        shoulderR.rotation.x += (-0.3 - shoulderR.rotation.x) * 0.15;
        hipL.rotation.x += (0.2 - hipL.rotation.x) * 0.15;
        hipR.rotation.x += (-0.2 - hipR.rotation.x) * 0.15;
        hero.rotation.z += (0 - hero.rotation.z) * 0.1;
      } else if (moveMag > 0.05) {
        // walking/running cycle, stride speed scales with velocity
        const strideSpeed = 6 + horizSpeed * 0.9;
        const phase = t * strideSpeed;
        const swing = Math.sin(phase) * (0.5 + moveMag * 0.4);
        hipL.rotation.x = swing;
        hipR.rotation.x = -swing;
        shoulderL.rotation.x = -swing * 0.8;
        shoulderR.rotation.x = swing * 0.8;
        hero.rotation.z += (0 - hero.rotation.z) * 0.1;
      } else {
        // idle: ease limbs back to neutral
        hipL.rotation.x += (0 - hipL.rotation.x) * 0.1;
        hipR.rotation.x += (0 - hipR.rotation.x) * 0.1;
        shoulderL.rotation.x += (0 - shoulderL.rotation.x) * 0.1;
        shoulderR.rotation.x += (0 - shoulderR.rotation.x) * 0.1;
        hero.rotation.z += (0 - hero.rotation.z) * 0.1;
      }

      // knees bend as each leg swings back; tucked while airborne or swinging
      const tuck = isSwinging ? 0.7 : !onGround ? 0.45 : 0.05;
      heroRig.knees[0].rotation.x += (Math.max(0, hipL.rotation.x) * 0.9 + tuck - heroRig.knees[0].rotation.x) * 0.3;
      heroRig.knees[1].rotation.x += (Math.max(0, hipR.rotation.x) * 0.9 + tuck - heroRig.knees[1].rotation.x) * 0.3;
      const elbowBend = isSwinging ? -0.15 : -0.35 - Math.min(0.4, horizSpeed * 0.03);
      heroRig.elbows[0].rotation.x += (elbowBend - heroRig.elbows[0].rotation.x) * 0.3;
      heroRig.elbows[1].rotation.x += ((punchT > 0 ? 0 : elbowBend) - heroRig.elbows[1].rotation.x) * 0.3;

      // punch swing overrides the right arm pose for its short duration
      if (punchT > 0) {
        punchT = Math.max(0, punchT - dt);
        const p = 1 - punchT / PUNCH_DURATION;
        shoulderR.rotation.x = -2.3 + p * 2.6;
        shoulderR.rotation.z = -0.3 * Math.sin(p * Math.PI);
        shoulderL.rotation.x = -0.25;
      }
    }

    const camRay = new THREE.Raycaster();
    let debugCamDist = 0; // ?debug close-ups
    // ---------- Zoom: camera closer/further, and binoculars ----------
    // zoomLevel scales the camera distance (small = close up). In binoculars
    // mode the camera looks out of the hero's eyes and zoom narrows the view.
    let zoomLevel = 1;
    try { zoomLevel = Math.max(0.45, Math.min(2.2, parseFloat(localStorage.getItem('skyline-swinger-zoom')) || 1)); } catch (e) { /* private mode */ }
    let scope = null; // { fov } while looking through the binoculars
    const SCOPE_MAX_FOV = 50;
    function zoomBy(f) {
      if (scope) {
        scope.fov = Math.max(5, Math.min(SCOPE_MAX_FOV, scope.fov / f));
        setScopeZoom(Math.round((72 / scope.fov) * 10) / 10);
        return;
      }
      zoomLevel = Math.max(0.45, Math.min(2.2, zoomLevel / f));
      try { localStorage.setItem('skyline-swinger-zoom', String(zoomLevel)); } catch (e) { /* private mode */ }
    }
    function setScope(on) {
      if (on && (insideBuilding || story.inCutscene)) return;
      if (on && !scope) {
        scope = { fov: 30 };
        isSwinging = false;
        if (wallRun) endWallRun();
        zip = null;
        hero.visible = false; // looking out of the hero's eyes
        setScopeZoom(Math.round((72 / scope.fov) * 10) / 10);
        playTone({ freq: 900, freqEnd: 1300, duration: 0.08, type: 'sine', gain: 0.06 });
      } else if (!on && scope) {
        scope = null;
        hero.visible = true;
        camInit = false;
        setScopeZoom(0);
      }
    }
    zoomRef.current = { by: zoomBy, scope: () => setScope(!scope) };
    // looking around is slower when zoomed in, so you can aim
    const lookScale = () => (scope ? scope.fov / 72 : 1);
    function updateCamera(dt, t) {
      if (scope) {
        const eye = hero.position.clone().add(new THREE.Vector3(0, 0.85, 0));
        const dir = new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
        camera.position.copy(eye);
        camera.lookAt(eye.add(dir));
        camera.fov += (scope.fov - camera.fov) * Math.min(1, dt * 10);
        camera.updateProjectionMatrix();
        return;
      }
      const camDist = debugCamDist || (insideBuilding ? 5 : homeIn ? 4.6 : driving ? 9.5 : isSwinging ? 8.5 : 5.5) * (insideBuilding || homeIn ? Math.min(1, zoomLevel) : zoomLevel);
      const offset = new THREE.Vector3(
        Math.sin(yaw) * Math.cos(pitch),
        Math.sin(pitch) + 0.35,
        Math.cos(yaw) * Math.cos(pitch)
      ).multiplyScalar(camDist);
      // body centre is ~0.3 below hero.position (see the hero model note)
      const desiredPos = hero.position.clone().add(offset).add(new THREE.Vector3(0, -0.4, 0));
      const desiredLookAt = hero.position.clone().add(new THREE.Vector3(0, -0.3, 0));
      if (wallRun) {
        // wall run: camera below and behind his back, looking up the wall
        const out = new THREE.Vector3(wallRun.nx, 0, wallRun.nz);
        desiredPos.copy(hero.position).addScaledVector(out, 2.2 + camDist * 0.35).add(new THREE.Vector3(0, -camDist * 0.9, 0));
        desiredLookAt.copy(hero.position).addScaledVector(out, 1.0).add(new THREE.Vector3(0, 2.5, 0));
      }

      // subtle head-bob while running on the ground adds a tactile, physical feel
      const horizSpeed = Math.hypot(heroVelocity.x, heroVelocity.z);
      if (onGround && !isSwinging && horizSpeed > 1) {
        const bob = Math.sin(t * 10) * Math.min(0.12, horizSpeed * 0.01);
        desiredPos.y += bob;
      }

      if (!camInit) {
        camPos.copy(desiredPos);
        camLookAt.copy(desiredLookAt);
        camInit = true;
      } else {
        const followSpeed = isSwinging ? 10 : 14;
        const followT = 1 - Math.exp(-followSpeed * dt);
        camPos.lerp(desiredPos, followT);
        camLookAt.lerp(desiredLookAt, followT);
      }

      // widen the field of view at swinging speed for a felt sense of velocity
      const targetFov = 72 + (isSwinging ? Math.min(20, horizSpeed * 0.7) : 0);
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 4);
      camera.updateProjectionMatrix();

      const finalPos = camPos.clone();
      if (shakeT > 0) {
        shakeT -= dt;
        finalPos.x += (Math.random() - 0.5) * shakeMag;
        finalPos.y += (Math.random() - 0.5) * shakeMag;
        finalPos.z += (Math.random() - 0.5) * shakeMag;
        if (shakeT <= 0) shakeMag = 0;
      }
      if (swim) {
        // stay clearly above or clearly below the waterline, and off the sea floor
        if (swim.depth > 0.9) finalPos.y = Math.min(finalPos.y, -0.15);
        else finalPos.y = Math.max(finalPos.y, 0.75);
        finalPos.y = Math.max(finalPos.y, outskirts.floorY(finalPos.x, finalPos.z) + 0.5);
      } else if (!insideBuilding && finalPos.y < 0.6 && outskirts.inWater(finalPos.x, finalPos.z)) finalPos.y = 0.6; // wading
      const camWalls = insideBuilding ? insideBuilding.camBlockers : Math.hypot(hero.position.x - house.x, hero.position.z - house.z) < 45 ? house.camBlockers : null;
      if (camWalls) {
        // keep the camera on the hero's side of walls, floors and ceilings
        const toCam = finalPos.clone().sub(camLookAt);
        const dist = toCam.length();
        camRay.set(camLookAt, toCam.normalize());
        camRay.far = dist;
        const hit = camRay.intersectObjects(camWalls, false)[0];
        if (hit) finalPos.copy(camLookAt).addScaledVector(toCam, Math.max(0.3, hit.distance - 0.35));
      }
      camera.position.copy(finalPos);
      camera.lookAt(camLookAt);
    }

    const webTubeMat = new THREE.MeshBasicMaterial({ color: 0xf5f5ff, transparent: true, opacity: 0.9 });
    function updateWebLine() {
      if (webLine) {
        scene.remove(webLine);
        webLine.geometry.dispose();
        webLine = null;
      }
      const anchorNow = isSwinging ? swingAnchor : zip ? zip.to : null;
      if (anchorNow) {
        const start = new THREE.Vector3();
        shoulderR.getWorldPosition(start);
        const end = anchorNow;
        const dist = start.distanceTo(end);
        const mid = start.clone().lerp(end, 0.5);
        mid.y -= Math.min(2.5, dist * 0.08); // rope sags realistically instead of a rigid straight line
        const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
        const tubeGeo = new THREE.TubeGeometry(curve, 10, 0.045, 5, false);
        webLine = new THREE.Mesh(tubeGeo, webTubeMat);
        scene.add(webLine);
      }
    }

    function updateOrbs(dt, t) {
      for (let i = orbs.length - 1; i >= 0; i--) {
        const orb = orbs[i];
        orb.position.y = orb.userData.baseY + Math.sin(t * 1.5 + orb.userData.phase) * (orb.userData.bob ?? 1.5);
        orb.rotation.y += dt * 2;
        if (hero.position.distanceTo(orb.position) < 2.2) {
          spawnBurst(orb.position.clone(), 0x5ef2ff, 8, { speed: 4, life: 0.35, size: 0.5, gravity: -10 });
          sfxOrb();
          scene.remove(orb);
          orbs.splice(i, 1);
          setScore(s => s + 1);
          showMsg('+1 Orb!');
        }
      }
    }

    function sfxDrink() {
      // glug glug, then a happy chime
      for (let i = 0; i < 3; i++) playTone({ freq: 220 - i * 20, freqEnd: 140, duration: 0.09, type: 'sine', gain: 0.18, delay: i * 0.14 });
      playTone({ freq: 660, freqEnd: 990, duration: 0.25, type: 'triangle', gain: 0.12, delay: 0.45 });
      playTone({ freq: 990, freqEnd: 1320, duration: 0.3, type: 'triangle', gain: 0.1, delay: 0.6 });
    }
    let medFullMsgT = 0;
    function updateMedicine(dt, t) {
      medFullMsgT = Math.max(0, medFullMsgT - dt);
      const prog = currentEnterable && buildingProgress.get(currentEnterable);
      for (let i = indoorMeds.length - 1; i >= 0; i--) {
        const med = indoorMeds[i];
        med.rotation.y += dt * 1.5;
        med.position.y = med.userData.baseY + (Math.sin(t * 2 + med.userData.phase) + 1) * 0.06;
        const feetY = hero.position.y - 1.5;
        if (Math.abs(feetY - med.userData.floorY) > 2) continue; // different floor
        if (Math.hypot(hero.position.x - med.position.x, hero.position.z - med.position.z) > 1.5) continue;
        if (playerHealth >= 99.5) {
          if (medFullMsgT <= 0) { showMsg('Health is full - save the medicine for later!', 1500); medFullMsgT = 3; }
          continue;
        }
        playerHealth = Math.min(100, playerHealth + MED_HEAL);
        setHealth(playerHealth);
        sfxDrink();
        spawnBurst(hero.position.clone(), 0x7dff9a, 14, { speed: 3, life: 0.6, size: 0.35, gravity: -4 });
        showMsg('Glug glug! +' + MED_HEAL + ' health', 1400);
        scene.remove(med);
        indoorMeds.splice(i, 1);
        if (prog) prog.meds.add(med.userData.idx);
      }
    }

    // ---------- Getting muddy + beach showers (Max's idea) ----------
    // Mud puddles at the farms, beating Voltbots up close and hard landings
    // make Carl dirty (mud splotches on his suit, legs first). Stand under one
    // of the 🚿 showers on the beach to wash it off (he keeps his suit on).
    let dirt = 0, wet = 0, squelchT = 0, showerT = 0, muddyWarned = false;
    let showering = null, showerCd = 0;
    const SHOWER_T = 5.5;
    function updateShower(dt) {
      const S = showering, sh = S.sh;
      S.t += dt;
      const t = S.t;
      heroVelocity.set(0, 0, 0);
      hero.position.x = sh.x; hero.position.z = sh.z - 0.15;
      // curtain: shut over 0.6 s, open again at the end
      sh.setCurtain(t < 0.6 ? t / 0.6 : t > SHOWER_T - 0.6 ? (SHOWER_T - t) / 0.6 : 1);
      const running = t > 0.5 && t < SHOWER_T - 0.7;
      // behind the shut curtain he takes his clothes off and throws them over the
      // rail (nothing of him is shown), and puts them back on before it opens
      const undressed = t > 0.6 && t < SHOWER_T - 0.7;
      hero.visible = !undressed;
      if (undressed && !S.clothes) {
        S.clothes = realHero.clothesColours ? realHero.clothesColours() : null;
        if (S.clothes) playNoise({ duration: 0.25, gain: 0.08, filterFreq: 900 }); // whoosh
      }
      if (S.clothes) {
        const since = t - 0.6, left = SHOWER_T - 0.7 - t;
        if (left <= 0) { sh.setClothes(null); S.clothes = null; }
        else sh.setClothes(S.clothes, since < 0.3 ? 1 - since / 0.3 : left < 0.3 ? 1 - left / 0.3 : 0);
      }
      sh.setWater(running);
      if (running) {
        wet = 1;
        dirt = Math.max(0, dirt - dt * Math.max(0.3, S.startDirt / 3));
        // turning round under the water, washing his hair (well, mask)
        hero.rotation.y = Math.sin(t * 2.2) * 0.7;
        showerT -= dt;
        if (showerT <= 0) { showerT = 0.22; playNoise({ duration: 0.3, gain: 0.07, filterFreq: 4200 }); }
        // soap bubbles round his head, steam rising out of the top
        if (Math.random() < dt * 9) spawnBurst(hero.position.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.7, 0.9, (Math.random() - 0.5) * 0.5)),
          0xffffff, 1, { speed: 0.6, life: 0.9, size: 0.22, gravity: 1 });
        if (Math.random() < dt * 5) spawnBurst(new THREE.Vector3(sh.x + (Math.random() - 0.5) * 1.6, 2.7, sh.z + (Math.random() - 0.5) * 1.6),
          0xe8eef2, 1, { speed: 0.3, life: 1.6, size: 0.9, gravity: 1.5 });
        // humming a little tune
        S.hum -= dt;
        if (S.hum <= 0) {
          S.hum = 0.55;
          const notes = [523, 587, 659, 523, 659, 698, 784];
          playTone({ freq: notes[Math.floor(t / 0.55) % notes.length], duration: 0.4, type: 'sine', gain: 0.045 });
        }
      } else {
        hero.rotation.y += (0 - hero.rotation.y) * Math.min(1, dt * 8);
      }
      if (!S.done && t > SHOWER_T - 0.6) {
        S.done = true;
        dirt = 0;
        muddyWarned = false;
        showMsg('Squeaky clean! ✨🧼', 1800);
        playTone({ freq: 880, freqEnd: 1760, duration: 0.25, type: 'triangle', gain: 0.1 });
        nami.remark('clean');
      }
      if (t >= SHOWER_T) {
        // step out through the open curtain
        hero.rotation.set(0, 0, 0);
        hero.position.set(sh.x, 1.5, sh.frontZ + 0.9);
        sh.setCurtain(0);
        sh.setWater(false);
        sh.setClothes(null);
        hero.visible = true;
        spawnBurst(hero.position.clone(), 0xffffff, 12, { speed: 3, life: 0.6, size: 0.3, gravity: 2 });
        showering = null;
        showerCd = 2;
      }
    }
    // ---------- At home (house.js) ----------
    // In his house the WEB button is a USE button: bed, TV, fridge, suits.
    let homeIn = false, homeUp = false, homeLabel = null, homeCd = 0, sleeping = null, homeSaid = false, homeSuits = '';
    const homeSpot = () => {
      if (house.upstairs(hero.position)) return null;
      let best = null, bd = 1;
      for (const s of house.spots) {
        const d = Math.hypot(hero.position.x - s.x, hero.position.z - s.z) / s.r;
        if (d < bd) { bd = d; best = s; }
      }
      return best;
    };
    function useAtHome() {
      if (homeCd > 0 || sleeping || showering || loo || nami.kissing) return;
      homeCd = 0.4;
      const s = homeSpot();
      if (!s) { showMsg(house.upstairs(hero.position) ? 'What a view! The bed, TV, fridge and suits are downstairs' : 'Walk up to the bed, the TV, the fridge or a suit', 1800); return; }
      if (s.id === 'bed') {
        sleeping = { t: 0, z: 0 };
        heroVelocity.set(0, 0, 0);
        showMsg('😴 Good night, Carl...', 2200);
      } else if (s.id === 'tv') {
        const ch = house.nextChannel();
        playTone({ freq: ch ? 700 + ch * 120 : 420, freqEnd: ch ? 900 + ch * 120 : 180, duration: 0.12, type: 'square', gain: 0.05 });
        showMsg(['TV off', '📺 Skyline News', '📺 Cooking with Captain Crab', '📺 Funny Fish'][ch], 1400);
      } else if (s.id === 'fridge') {
        house.openFridge();
        if (playerHealth >= 99.5) { showMsg("Carl is full! He's saving the snacks for later", 1600); return; }
        homeCd = 1.6;
        playerHealth = Math.min(100, playerHealth + 25);
        setHealth(playerHealth);
        for (let i = 0; i < 3; i++) playNoise({ duration: 0.09, gain: 0.16, filterFreq: 1800, delay: i * 0.2 });
        playTone({ freq: 660, freqEnd: 990, duration: 0.25, type: 'triangle', gain: 0.12, delay: 0.6 });
        spawnBurst(hero.position.clone(), 0x7dff9a, 14, { speed: 3, life: 0.6, size: 0.35, gravity: -4 });
        showMsg('🍎 Munch munch! +25 health', 1400);
      } else {
        const o = s.suit, sv = saveRef.current;
        if (o.unlock && !sv.unlocked.includes(o.id)) { showMsg(`🔒 ${o.name}: ${o.unlock.text}`, 2200); return; }
        if (sv.outfit === o.id) { showMsg(`Carl is already wearing the ${o.name}`, 1400); return; }
        setSave(v => ({ ...v, outfit: o.id }));
        spawnBurst(hero.position.clone(), 0xffffff, 18, { speed: 4, life: 0.6, size: 0.35, gravity: 0 });
        playTone({ freq: 440, freqEnd: 1320, duration: 0.3, type: 'triangle', gain: 0.12 });
        showMsg(`👕 ${o.name}!`, 1400);
      }
    }
    // lying on his back, head on the pillow (west)
    const lieQuat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0)));
    const EXPOSURE = renderer.toneMappingExposure;
    function wakeUp() {
      if (!sleeping) return;
      sleeping = null;
      renderer.toneMappingExposure = EXPOSURE;
      hero.rotation.set(0, Math.PI / 2, 0);
      hero.position.set(house.bed.outX, 1.5, house.bed.outZ);
      camInit = false;
    }
    function updateHouse(dt, t) {
      homeCd = Math.max(0, homeCd - dt);
      house.update(dt, t, hero.position, homeCar.position, camera.position);
      const now = !insideBuilding && !driving && house.inside(hero.position);
      const up = now && house.upstairs(hero.position);
      if (up !== homeUp) { homeUp = up; if (now && homeIn) interiorLights.forEach((l, i) => l.position.copy(house.lightsFor(up)[i])); }
      if (now !== homeIn) {
        homeIn = now;
        if (now) {
          if (isSwinging) releaseSwing();
          setScope(false);
          if (!homeSaid) { homeSaid = true; showMsg('🏠 Home sweet home!', 2200); }
        }
        if (!insideBuilding) interiorLights.forEach((l, i) => {
          l.intensity = now ? 0.9 : 0;
          l.color.setHex(0xfff1dc);
          if (now) l.position.copy(house.lightsFor(up)[i]); else l.position.set(4000, -500, 0);
        });
      }
      const sv = saveRef.current, key = sv.outfit + sv.unlocked.join();
      if (key !== homeSuits) { homeSuits = key; house.showSuits(o => !o.unlock || sv.unlocked.includes(o.id), sv.outfit); }
      const spot = homeIn && !sleeping ? homeSpot() : null;
      const label = homeIn ? (spot ? spot.label : 'USE') : null;
      if (label !== homeLabel) { homeLabel = label; setHomeUi(label); }
      if (!sleeping && !driving) house.pushOut(hero.position, 0.45);
      // a car is always waiting at home: if his was left far away, it's back when he's not looking
      const gx = house.garage.x, gz = house.garage.z, far = (p) => Math.hypot(p.x - gx, p.z - gz) > 70;
      if (!(driving && driving.car === homeCar) && far(homeCar.position) && far(hero.position)
        && Math.hypot(homeCar.position.x - hero.position.x, homeCar.position.z - hero.position.z) > 70) {
        homeCar.position.set(gx, 0.02, gz);
        homeCar.rotation.set(0, 0, 0);
        Object.assign(homeCar.userData, { heading: 0, speed: 0, parked: true });
      }
      if (house.inPool(hero.position) && Math.hypot(heroVelocity.x, heroVelocity.z) > 1 && Math.random() < dt * 12) {
        spawnBurst(new THREE.Vector3(hero.position.x, house.poolY + 0.1, hero.position.z), 0xe8f6ff, 3, { speed: 2.5, life: 0.5, gravity: -14, size: 0.35 });
        if (Math.random() < 0.3) playNoise({ duration: 0.2, gain: 0.08, filterFreq: 1200 });
      }
      if (sleeping) {
        const S = sleeping;
        S.t += dt;
        heroVelocity.set(0, 0, 0);
        hero.quaternion.copy(lieQuat);
        hero.position.set(house.bed.x, house.bed.y, house.bed.z);
        yaw += angDiff(Math.PI / 2, yaw) * Math.min(1, dt * 4); // look from the foot of the bed
        const night = Math.max(0, Math.min(1, (S.t - 0.6) / 1.2, (5.6 - S.t) / 0.8));
        renderer.toneMappingExposure = EXPOSURE * (1 - 0.85 * night);
        S.z -= dt;
        if (S.z <= 0 && S.t > 1.2 && S.t < 4.8) {
          S.z = 1.1;
          playTone({ freq: 95, freqEnd: 140, duration: 0.5, type: 'sawtooth', gain: 0.035 }); // a little snore
          showMsg('💤 Zzz...', 900);
        }
        if (S.t > 5.6) {
          wakeUp();
          playerHealth = 100;
          setHealth(100);
          showMsg('☀️ Good morning! Full health', 2200);
          [523, 659, 784].forEach((f, i) => playTone({ freq: f, duration: 0.2, type: 'triangle', gain: 0.1, delay: i * 0.12 }));
        }
      }
    }
    // ---------- Bathroom break ----------
    // Walk up to a toilet cabin: Carl goes in, the door shuts, you only HEAR a
    // silly tinkle and a flush, and he comes out relieved. Nothing is shown.
    let loo = null, looReady = true;
    const LOO_T = 7.6;
    function endLoo() {
      if (!loo) return;
      const c = loo.c;
      c.setDoor(0); c.setBusy(false); c.wobble(0);
      hero.visible = true;
      hero.rotation.set(0, 0, 0);
      hero.position.set(c.x, 1.5, c.frontZ + 1.1);
      camInit = false;
      loo = null;
    }
    function updateLoo(dt) {
      if (!loo) {
        const near = !insideBuilding && !driving && !showering && !nami.kissing && cabins.find(c => c.atDoor(hero.position));
        if (!near || !onGround) { if (!near) looReady = true; return; }
        if (!looReady) return; // step away first before he goes again
        looReady = false;
        isSwinging = false;
        loo = { c: near, t: 0, drop: 0, flushed: false, out: false, from: hero.position.clone() };
      }
      const L = loo, c = L.c;
      L.t += dt;
      const t = L.t;
      heroVelocity.set(0, 0, 0);
      yaw += angDiff(0, yaw) * Math.min(1, dt * 5); // look at the door
      const step = (a, b) => Math.max(0, Math.min(1, (t - a) / (b - a)));
      c.setDoor(t < 3 ? step(0, 0.4) - step(1.1, 1.5) : step(6, 6.4) - step(7.1, 7.5));
      c.setBusy(t > 1.4 && t < 6.1);
      if (t < 1.5) { // walks in
        const k = step(0.3, 1.1);
        hero.rotation.y = Math.PI;
        hero.position.set(L.from.x + (c.x - L.from.x) * k, 1.5, L.from.z + (c.z - L.from.z) * k);
      }
      hero.visible = t < 1.5 || t > 6;
      if (t > 1.9 && t < 4.4) {
        L.drop -= dt;
        if (L.drop <= 0) { // tinkle tinkle: tiny water notes
          L.drop = 0.075;
          const f = 1500 + Math.sin(t * 5) * 350 + Math.random() * 450;
          playTone({ freq: f, freqEnd: f * 1.25, duration: 0.05, type: 'sine', gain: 0.045 });
        }
        if (!L.said) { L.said = true; showMsg('🎵 tinkle tinkle tinkle...', 2300); }
      }
      if (!L.flushed && t > 4.8) {
        L.flushed = true;
        showMsg('🚽 FLUSH!', 1100);
        playNoise({ duration: 1.2, gain: 0.26, filterFreq: 900 });
        playTone({ freq: 420, freqEnd: 90, duration: 1.1, type: 'sine', gain: 0.09 });
      }
      c.wobble(t > 4.8 && t < 5.8 ? Math.sin(t * 38) * 0.018 * (5.8 - t) : 0); // the whole cabin shakes
      if (t > 6) { // comes out
        const k = step(6.3, 7);
        hero.rotation.y = 0;
        hero.position.set(c.x, 1.5, c.z + (c.frontZ + 1.1 - c.z) * k);
        if (!L.out && t > 6.4) {
          L.out = true;
          showMsg('😌 "Ahhh... much better!"', 2000);
          playTone({ freq: 520, freqEnd: 260, duration: 0.6, type: 'triangle', gain: 0.1 });
        }
      }
      if (t >= LOO_T) endLoo();
    }
    function addDirt(v) { dirt = Math.min(1, dirt + v); }
    // muddy footprints: left in the mud and for a few steps after (muddy boots), fading away
    const prints = [], printGeo = new THREE.PlaneGeometry(0.32, 0.62);
    let printFoot = 1, printDist = 0, muddyFeet = 0;
    const lastPrintPos = new THREE.Vector3();
    function leavePrint(strength) {
      let pr = prints.length >= 80 ? prints.shift() : null;
      if (pr) scene.remove(pr.m);
      const mat = new THREE.MeshStandardMaterial({ map: footprintTexture(THREE), transparent: true, depthWrite: false, roughness: 0.5,
        polygonOffset: true, polygonOffsetFactor: -4 });
      const m = new THREE.Mesh(printGeo, mat);
      const yawH = hero.rotation.y, side = printFoot * 0.2;
      printFoot = -printFoot;
      m.rotation.set(-Math.PI / 2, yawH + Math.PI, 0, 'YXZ'); // flat on the ground, toes pointing the way he walks
      m.position.set(hero.position.x + Math.cos(yawH) * side, 0.04, hero.position.z - Math.sin(yawH) * side);
      m.renderOrder = 2;
      scene.add(m);
      prints.push({ m, a: strength, t: 0 });
      mat.opacity = strength;
    }
    // ripples in the muddy water
    const ripples = [], rippleGeo = new THREE.RingGeometry(0.85, 1, 32);
    function ripple(x, z) {
      const m = new THREE.Mesh(rippleGeo, new THREE.MeshBasicMaterial({ color: 0xc9b89a, transparent: true, opacity: 0.5, depthWrite: false }));
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.05, z);
      m.scale.setScalar(0.2);
      scene.add(m);
      ripples.push({ m, t: 0 });
    }
    function updatePrints(dt, inMud) {
      const out = !insideBuilding && !driving;
      const moving = Math.hypot(heroVelocity.x, heroVelocity.z) > 1;
      if (inMud) muddyFeet = 1;
      if (out && onGround && hero.position.y < 2.5 && moving && (inMud || muddyFeet > 0.08)) {
        printDist += hero.position.distanceTo(lastPrintPos);
        if (printDist > 1.05) {
          printDist = 0;
          leavePrint(inMud ? 0.75 : 0.85 * muddyFeet);
          if (!inMud) muddyFeet *= 0.72; // fainter with every step
        }
      }
      lastPrintPos.copy(hero.position);
      for (let i = prints.length - 1; i >= 0; i--) {
        const p = prints[i];
        p.t += dt;
        if (p.t > 20) {
          p.m.material.opacity = p.a * Math.max(0, 1 - (p.t - 20) / 10);
          if (p.t > 30) { scene.remove(p.m); p.m.material.dispose(); prints.splice(i, 1); }
        }
      }
      for (let i = ripples.length - 1; i >= 0; i--) {
        const r = ripples[i];
        r.t += dt;
        r.m.scale.setScalar(0.2 + r.t * 1.6);
        r.m.material.opacity = 0.5 * Math.max(0, 1 - r.t / 0.9);
        if (r.t > 0.9) { scene.remove(r.m); r.m.material.dispose(); ripples.splice(i, 1); }
      }
    }
    function updateDirt(dt) {
      const out = !insideBuilding && !driving;
      const inMud = out && onGround && hero.position.y < 2.5 && outskirts.mudAt(hero.position.x, hero.position.z);
      updatePrints(dt, inMud);
      if (inMud) {
        const moving = Math.hypot(heroVelocity.x, heroVelocity.z) > 1;
        addDirt(dt * (moving ? 0.4 : 0.15));
        squelchT -= dt;
        if (squelchT <= 0) {
          squelchT = moving ? 0.28 : 0.8;
          playNoise({ duration: 0.12, gain: 0.18, filterFreq: 260 });
          if (outskirts.mudPoolAt(hero.position.x, hero.position.z)) {
            ripple(hero.position.x, hero.position.z);
            playNoise({ duration: 0.18, gain: 0.08, filterFreq: 1400 }); // splosh
          }
          spawnBurst(hero.position.clone().add(new THREE.Vector3(0, -1.3, 0)), 0x4a3420, 5, { speed: 2.5, life: 0.4, size: 0.35, gravity: -18 });
        }
      }
      // a proper shower: walk into a cubicle and Carl pulls the curtain shut,
      // washes (suit on; only his head shows over the curtain), then steps out
      showerCd = Math.max(0, showerCd - dt);
      if (!showering && showerCd <= 0 && out && onGround) {
        const sh = outskirts.showerAt(hero.position.x, hero.position.z);
        if (sh) {
          showering = { sh, t: 0, startDirt: dirt, hum: 0.8, done: false };
          hero.position.set(sh.x, 1.5, sh.z - 0.15);
          hero.rotation.set(0, 0, 0); // facing out through the curtain
          heroVelocity.set(0, 0, 0);
          isSwinging = false;
        }
      }
      if (showering) updateShower(dt);
      else wet = Math.max(0, wet - dt / 6);
      if (dirt > 0.35 && !muddyWarned) {
        muddyWarned = true;
        showMsg("You're all muddy! 😆 Find a 🚿 shower at the beach", 3200);
        nami.remark('muddy');
      }
      realHero.setDirt(dirt);
      realHero.setWet(wet);
    }

    function damagePlayer(amount, knockDir = null, knockForce = 0) {
      if (invincibleT > 0) return;
      if (focus.absorbHit()) { invincibleT = 0.8; return; }
      focus.interrupt();
      sinceHitT = 0;
      playerHealth = Math.max(0, playerHealth - amount);
      invincibleT = 0.8;
      if (!driving) bloodSplash(hero.position.clone().add(new THREE.Vector3(0, -0.2, 0)));
      setHealth(playerHealth);
      setHitFlash(true);
      setTimeout(() => setHitFlash(false), 150);
      sfxDamage();
      realHero.oneShot('Hit_Chest', 0.35);
      triggerShake(0.22, 0.28);
      if (knockDir && knockForce) {
        heroVelocity.x += knockDir.x * knockForce;
        heroVelocity.z += knockDir.z * knockForce;
      }
      if (playerHealth <= 0 && story.heroDown()) {
        // lost a story fight: the "you lost" scene plays and the story goes on
        playerHealth = 100;
        setHealth(100);
        invincibleT = 2;
        return;
      }
      if (playerHealth <= 0) {
        if (driving) getOutOfCar();
        showMsg('Down! Recovering...');
        zip = null;
        if (wallRun) endWallRun();
        playerHealth = 100;
        setHealth(100);
        if (insideBuilding) { clearInterior(currentEnterable); setIndoors(null); }
        hero.position.set(0, 1.5, 0);
        heroVelocity.set(0, 0, 0);
        isSwinging = false;
        invincibleT = 1.5;
      }
    }

    function performAttack() {
      const attackRadius = 3.4;
      let hitAny = false;
      let defeatedAny = false;
      for (const en of enemies) {
        if (!en.alive) continue;
        const d = hero.position.distanceTo(en.mesh.position);
        if (d < attackRadius) {
          hitAny = true;
          en.health -= 22;
          en.hitFlashT = 0.15;
          spawnBurst(en.mesh.position.clone().add(new THREE.Vector3(0, 1, 0)), 0xffe066, 6, { speed: 5, life: 0.3, size: 0.6 });
          sfxHit();
          const knock = new THREE.Vector3().subVectors(en.mesh.position, hero.position).normalize().multiplyScalar(2.5);
          en.mesh.position.add(knock);
          if (en.health <= 0 && en.alive) {
            en.alive = false;
            defeatedAny = true;
            nami.enemyDefeated(en.mesh.position);
            if (d < 6) addDirt(0.06); // oily robot bits
            spawnBurst(en.mesh.position.clone(), en.type === 'flyer' ? 0x88e0ff : 0xff5533, 14, { speed: 7, life: 0.6, size: 0.9 });
            sfxDefeat();
            if (d < 8) triggerShake(0.15, 0.2);
            const startScale = en.mesh.scale.clone();
            let fadeT = 0;
            const fadeInterval = setInterval(() => {
              fadeT += 0.05;
              const s = Math.max(0, 1 - fadeT);
              en.mesh.scale.set(startScale.x * s, startScale.y * s, startScale.z * s);
              if (fadeT >= 1) {
                clearInterval(fadeInterval);
                scene.remove(en.mesh);
              }
            }, 16);
            setDefeated(d2 => d2 + 1);
            const label = en.type === 'heavy' ? 'Heavy Bot' : en.type === 'flyer' ? 'Drone' : 'Voltbot';
            showMsg(`${label} defeated!`);
          }
        }
      }
      const bossHits = bosses.punch(3.4) + story.punch(3.4);
      if (bossHits) sfxHit();
      if (!defeatedAny && (hitAny || bossHits)) showMsg('Hit!');
    }

    function updateEnemies(dt, t) {
      moveEnemies(dt, t);
      for (const en of enemies) {
        if (!en.alive || en.indoor) continue;
        const pos = en.mesh.position;
        if (en.roof) {
          const p = en.roof.geometry.parameters;
          const lx = p.width / 2 - 0.6, lz = p.depth / 2 - 0.6;
          pos.x = Math.max(en.roof.position.x - lx, Math.min(en.roof.position.x + lx, pos.x));
          pos.z = Math.max(en.roof.position.z - lz, Math.min(en.roof.position.z + lz, pos.z));
          pushOutOfBuildings(pos, 0.5, en.groundY);
        } else {
          const r = en.type === 'heavy' ? 0.8 : en.type === 'flyer' ? 0.9 : 0.5;
          const feet = en.type === 'flyer' ? pos.y - 0.5 : en.groundY;
          if (pushOutOfBuildings(pos, r, feet) && en.state !== 'chase') en.wanderTimer = 0;
        }
      }
    }
    function moveEnemies(dt, t) {
      for (const en of enemies) {
        if (!en.alive) continue;
        if (en.indoor && !indoorBotActive(en)) continue;
        // Stealth Mode: Voltbots and drones lose track of the hero
        const distToPlayer = focus.stealth ? Infinity : en.mesh.position.distanceTo(hero.position);

        if (en.hitFlashT > 0) {
          en.hitFlashT -= dt;
          en.eye.material.emissiveIntensity = 2.5;
        } else {
          en.eye.material.emissiveIntensity = 1.2 + Math.sin(t * 4 + en.mesh.position.x) * 0.2;
        }

        if (en.type === 'flyer') {
          const bob = Math.sin(t * 1.6 + en.mesh.position.x) * 0.6;
          const desiredY = en.hoverHeight + bob;
          en.mesh.position.y += (desiredY - en.mesh.position.y) * Math.min(1, dt * 2);

          if (distToPlayer < en.shootRange) {
            const desired = new THREE.Vector3(hero.position.x, en.mesh.position.y, hero.position.z);
            const toDesired = desired.clone().sub(en.mesh.position);
            toDesired.y = 0;
            if (toDesired.length() > 14) {
              toDesired.normalize();
              en.mesh.position.addScaledVector(toDesired, en.speed * dt);
            }
            en.mesh.lookAt(hero.position.x, en.mesh.position.y, hero.position.z);

            en.shootTimer -= dt;
            if (en.shootTimer <= 0) {
              en.shootTimer = 1.6 + Math.random() * 0.8;
              const from = en.mesh.position.clone();
              const to = hero.position.clone().add(new THREE.Vector3(0, -0.3, 0));
              spawnProjectile(from, to, { speed: 20, damage: en.dmg });
              sfxZap();
            }
          } else {
            en.wanderTimer -= dt;
            if (en.wanderTimer <= 0) {
              en.wanderTimer = 3 + Math.random() * 3;
              en.patrolTarget.set(
                en.mesh.position.x + (Math.random() - 0.5) * 20,
                en.hoverHeight,
                en.mesh.position.z + (Math.random() - 0.5) * 20
              );
            }
            const dir = new THREE.Vector3().subVectors(en.patrolTarget, en.mesh.position);
            dir.y = 0;
            if (dir.length() > 1) {
              dir.normalize();
              en.mesh.position.addScaledVector(dir, en.speed * 0.5 * dt);
              en.mesh.lookAt(en.patrolTarget.x, en.mesh.position.y, en.patrolTarget.z);
            }
          }
          continue;
        }

        if (distToPlayer < 22) {
          en.state = 'chase';
        } else if (distToPlayer > 30) {
          en.state = 'patrol';
        }

        if (en.state === 'chase') {
          const dir = new THREE.Vector3().subVectors(hero.position, en.mesh.position);
          dir.y = 0;
          if (dir.length() > en.attackRange) {
            dir.normalize();
            en.mesh.position.addScaledVector(dir, en.speed * dt);
            en.mesh.lookAt(hero.position.x, en.mesh.position.y, hero.position.z);
          } else {
            if (t - en.lastAttack > 1.1) {
              en.lastAttack = t;
              const knockDir = new THREE.Vector3().subVectors(hero.position, en.mesh.position).normalize();
              damagePlayer(en.dmg, knockDir, en.type === 'heavy' ? 9 : 2);
            }
          }
        } else {
          en.wanderTimer -= dt;
          if (en.wanderTimer <= 0) {
            en.wanderTimer = 2 + Math.random() * 3;
            en.patrolTarget.set(
              en.mesh.position.x + (Math.random() - 0.5) * 14,
              en.groundY + (en.type === 'heavy' ? 1.85 : 1.3),
              en.mesh.position.z + (Math.random() - 0.5) * 14
            );
          }
          const dir = new THREE.Vector3().subVectors(en.patrolTarget, en.mesh.position);
          dir.y = 0;
          if (dir.length() > 0.5) {
            dir.normalize();
            en.mesh.position.addScaledVector(dir, en.speed * 0.4 * dt);
            en.mesh.lookAt(en.patrolTarget.x, en.mesh.position.y, en.patrolTarget.z);
          }
        }
      }
    }

    // ---------- Mini-map (heading-up: the way the camera faces is always "up") ----------
    const MAP_PX = 120, MAP_RANGE = 70; // canvas size, world units from centre to edge
    let mapTimer = 0;
    function drawMiniMap(dt) {
      mapTimer -= dt;
      if (mapTimer > 0) return;
      mapTimer = 0.1;
      const canvas = miniMapRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      const r = MAP_PX / 2, sc = r / MAP_RANGE;
      ctx.clearRect(0, 0, MAP_PX, MAP_PX);
      ctx.save();
      ctx.beginPath();
      ctx.arc(r, r, r - 1, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = 'rgba(12,18,30,0.72)';
      ctx.fillRect(0, 0, MAP_PX, MAP_PX);
      ctx.translate(r, r);
      ctx.scale(sc, sc);
      ctx.rotate(yaw);
      const hx = hero.position.x, hz = hero.position.z;
      // outside the city: fields, roads, sand, sea
      for (const sh of outskirts.mapShapes) {
        const dx = sh.x - hx, dz = sh.z - hz;
        if (Math.abs(dx) - sh.w / 2 > MAP_RANGE * 1.5 || Math.abs(dz) - sh.d / 2 > MAP_RANGE * 1.5) continue;
        ctx.fillStyle = sh.color;
        ctx.fillRect(dx - sh.w / 2, dz - sh.d / 2, sh.w, sh.d);
      }
      ctx.fillStyle = '#7d8796';
      for (const b of buildings) {
        const dx = b.position.x - hx, dz = b.position.z - hz;
        if (Math.abs(dx) > MAP_RANGE * 1.5 || Math.abs(dz) > MAP_RANGE * 1.5) continue;
        const p = b.geometry.parameters;
        ctx.fillRect(dx - p.width / 2, dz - p.depth / 2, p.width, p.depth);
      }
      // cars: yellow dots (so you can find one to drive)
      ctx.fillStyle = '#ffd23f';
      for (const c of cars) {
        if (driving && c === driving.car) continue;
        const dx = c.position.x - hx, dz = c.position.z - hz;
        if (Math.abs(dx) > MAP_RANGE * 1.5 || Math.abs(dz) > MAP_RANGE * 1.5) continue;
        ctx.beginPath(); ctx.arc(dx, dz, 3.5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
      // door dots drawn in screen space so they stay a constant size
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      for (const e of enterables) {
        const dx = e.doorPos.x - hx, dz = e.doorPos.z - hz;
        if (Math.abs(dx) > MAP_RANGE * 1.5 || Math.abs(dz) > MAP_RANGE * 1.5) continue;
        const px = r + (dx * cy - dz * sy) * sc, py = r + (dx * sy + dz * cy) * sc;
        if ((px - r) ** 2 + (py - r) ** 2 > (r - 4) ** 2) continue;
        ctx.fillStyle = TYPE_STYLE[e.type].color;
        ctx.beginPath();
        ctx.arc(px, py, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      // boss lairs
      ctx.font = '14px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const z of Object.values(bosses.zones)) {
        let dx = z.x - hx, dz = z.z - hz;
        let px = (dx * cy - dz * sy) * sc, py = (dx * sy + dz * cy) * sc;
        const d = Math.hypot(px, py), lim = r - 9;
        if (d > lim) { px = px / d * lim; py = py / d * lim; } // pin far lairs to the map edge
        ctx.fillText('💀', r + px, r + py);
      }
      // story mission target
      const homeMark = [{ x: house.x, z: house.z, icon: '🏠' }];
      const looMarks = cabins.filter(c => Math.hypot(c.x - hx, c.z - hz) < MAP_RANGE * 0.9).map(c => ({ x: c.x, z: c.z, icon: '🚽' })); // only when close by
      const showerMarks = dirt > 0.2 ? outskirts.showers.map(sh => ({ x: sh.x, z: sh.z, icon: '🚿' })) : [];
      for (const m of [...story.markers, ...nami.markers, ...homeMark, ...looMarks, ...showerMarks]) {
        let px = ((m.x - hx) * cy - (m.z - hz) * sy) * sc, py = ((m.x - hx) * sy + (m.z - hz) * cy) * sc;
        const d = Math.hypot(px, py), lim = r - 9;
        if (d > lim) { px = px / d * lim; py = py / d * lim; }
        ctx.font = '16px sans-serif';
        ctx.fillText(m.icon || '⭐', r + px, r + py);
      }
      // the hero, pointing up
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.moveTo(r, r - 7); ctx.lineTo(r + 5, r + 5); ctx.lineTo(r, r + 2); ctx.lineTo(r - 5, r + 5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(r, r, r - 1, 0, Math.PI * 2);
      ctx.stroke();
    }

    function updateHeroShadow() {
      const groundY = insideBuilding
        ? interiorGroundBelow(insideBuilding, hero.position.x, hero.position.y, hero.position.z)
        : homeIn ? house.groundAt(hero.position) : getGroundHeightBelow(hero.position.x, hero.position.y, hero.position.z);
      heroShadow.position.set(hero.position.x, groundY + 0.03, hero.position.z);
      const feetY = hero.position.y - 1.5;
      const diff = Math.max(0, feetY - groundY);
      heroShadow.scale.setScalar(Math.max(0.3, 1 - diff * 0.04));
      heroShadow.material.opacity = swim ? 0 : Math.max(0.05, 0.5 - diff * 0.02);
    }

    // ---------- Bosses, danger sense and dodge ----------
    let timeScale = 1;
    let dangerActive = false;
    const dangerFrom = { boss: false, story: false };
    function setDangerFrom(src, on) {
      dangerFrom[src] = on;
      const any = dangerFrom.boss || dangerFrom.story;
      if (any === dangerActive) return;
      dangerActive = any;
      setDanger(any);
      if (any) playTone({ freq: 1500, freqEnd: 1900, duration: 0.12, type: 'sine', gain: 0.07 });
    }
    let dodgeCooldown = 0;
    let flipT = 0;
    const bosses = createBosses(THREE, scene, {
      hero, heroVel: heroVelocity, damagePlayer, spawnBurst, bloodSplash, triggerShake, playTone, playNoise, showMsg,
      roof: bossRoof,
      onHud: (list) => setBossHud(list),
      onDanger: (on) => setDangerFrom('boss', on),
      onDefeated: (types, rematch) => bossDefeatedRef.current && bossDefeatedRef.current(types, rematch),
      bothBeaten: () => ['brute', 'titan'].every(b => saveRef.current.bossesBeaten.includes(b)),
    });
    // ---------- Story mode (missions, phone calls, movie scenes) ----------
    const story = createStory(THREE, scene, {
      hero, heroVel: heroVelocity, heroRig, camera, buildings, CITY_SIZE, bossRoof,
      damagePlayer, spawnBurst, bloodSplash, triggerShake, playTone, playNoise, showMsg,
      healHero: () => { playerHealth = 100; setHealth(100); },
      onUi: (u) => setStoryUi(u),
      onHud: (list) => setStoryHud(list),
      onDanger: (on) => setDangerFrom('story', on),
      getProgress: () => saveRef.current.story,
      setProgress: (p) => setSave(s => ({ ...s, story: p })),
      callsOn: () => saveRef.current.storyOn,
      busyReason: () => insideBuilding ? 'Go outside first!' : bosses.inFight ? 'Finish the boss fight first!' : null,
      freezeHero: () => {
        setScope(false);
        isSwinging = false;
        zip = null;
        if (wallRun) endWallRun();
        webPressed = false;
        heroVelocity.set(0, 0, 0);
        invincibleT = Math.max(invincibleT, 1);
        updateWebLine();
      },
      resetCamera: () => { camInit = false; camera.fov = 72; camera.updateProjectionMatrix(); },
      setBossesPaused: (v) => bosses.setPaused(v),
    });
    storyRef.current = story;
    // Nami, the hero's girlfriend (nami.js)
    const nami = createNami(THREE, scene, {
      hero, heroModel: () => realHero.model, makeRealPerson, peopleReady, pushOutOfBuildings, playTone, showMsg,
      onUi: (u) => setNamiUi(u),
      heroState: () => ({
        inside: !!insideBuilding, driving: !!driving, onGround, story: story.active,
        cutscene: story.inCutscene, storyRinging: story.ringing,
      }),
    });
    namiRef.current = nami;
    hero.rotation.order = 'YXZ'; // lean forward (x) after turning (y); same as before while x = 0
    let kissUiLast = false;
    // danger-sense "tingle" lines around the hero's head
    const senseGroup = new THREE.Group();
    {
      const senseMat = new THREE.MeshBasicMaterial({ color: 0xfff2a8, transparent: true, opacity: 0.9, depthWrite: false });
      for (let i = 0; i < 6; i++) {
        const arc = new THREE.Mesh(new THREE.TorusGeometry(0.42 + (i % 2) * 0.12, 0.018, 4, 12, Math.PI * 0.35), senseMat);
        const a = (i / 6) * Math.PI * 2;
        arc.position.set(Math.cos(a) * 0.08, 0, Math.sin(a) * 0.08);
        arc.rotation.set(Math.PI / 2, 0, a);
        senseGroup.add(arc);
      }
      senseGroup.position.y = 0.85; // around the head
      senseGroup.visible = false;
      hero.add(senseGroup);
    }
    function doDodge() {
      if (dodgeCooldown > 0 || insideBuilding || driving || swim || loo || sleeping) return;
      const side = joystick.active ? joystick.x : keyAxis().x || (Math.random() < 0.5 ? -1 : 1);
      let dir = bosses.dodgeDir(side) || story.dodgeDir(side);
      if (!dir) {
        // no boss around: dodge sideways relative to the camera
        dir = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)).multiplyScalar(side >= 0 ? 1 : -1);
      }
      if (isSwinging) { isSwinging = false; }
      heroVelocity.x = dir.x * 16;
      heroVelocity.z = dir.z * 16;
      heroVelocity.y = 8;
      invincibleT = Math.max(invincibleT, 0.75);
      dodgeCooldown = 0.9;
      flipT = 0.55;
      playTone({ freq: 500, freqEnd: 1100, duration: 0.18, type: 'triangle', gain: 0.12 });
      if (dangerActive) showMsg('Dodged!', 700);
    }
    dodgeRef.current = doDodge;
    function updateDodge(dt, t) {
      if (flipT > 0) {
        flipT = Math.max(0, flipT - dt);
        // a full turn ends back at upright: store 0, not -2π (easing from -2π
        // back to 0 spun him round a second time, upside down halfway)
        heroRig.flip.rotation.x = flipT > 0 ? -(1 - flipT / 0.55) * Math.PI * 2 : 0;
      } else if (!wallRun) {
        // ease back upright (after a wall run) instead of snapping
        const k = Math.min(1, dt * 10);
        heroRig.flip.rotation.x += (0 - heroRig.flip.rotation.x) * k;
        heroRig.flip.position.z += (0 - heroRig.flip.position.z) * k;
        if (Math.abs(heroRig.flip.rotation.x) < 0.002) heroRig.flip.rotation.x = 0;
      }
      senseGroup.visible = dangerActive;
      if (dangerActive) {
        senseGroup.rotation.y = t * 3;
        senseGroup.scale.setScalar(1 + Math.sin(t * 25) * 0.08);
      }
    }

    let errorShown = false;
    function reportError(where, err) {
      if (errorShown) return;
      errorShown = true;
      const msg = `${where}: ${err && err.message ? err.message : String(err)}`;
      const stack = err && err.stack ? String(err.stack).split('\n').slice(0, 4).join('\n') : '';
      console.error(msg, err);
      setFatalError(`${msg}\n${stack}\n${navigator.userAgent}`);
    }
    // Focus Charge, every frame: charge, health, Super Swing trail, ring + meter on screen
    const _ringPos = new THREE.Vector3();
    let shownHealth = 100;
    function updateFocus(dt, t) {
      focus.update(dt, t);
      sinceHitT += dt;
      // health only comes back while focusing (or slowly on its own when
      // Mission Control has switched Focus requirements off)
      const regen = focus.focusing ? 6 : !focusRequiredRef.current && sinceHitT > 4 ? 4 : 0;
      if (regen && playerHealth < 100) {
        playerHealth = Math.min(100, playerHealth + regen * dt);
        if (Math.round(playerHealth) !== shownHealth) { shownHealth = Math.round(playerHealth); setHealth(playerHealth); }
      } else shownHealth = Math.round(playerHealth);
      if (superSwingOn || superTrailT > 0) {
        if (!superSwingOn) superTrailT -= dt;
        spawnBurst(hero.position.clone().add(new THREE.Vector3(0, -0.2, 0)), 0x9ff8ff, 1, { speed: 0.4, life: 0.5, size: 1.4, gravity: 0 });
      }
      const ring = focusRingRef.current;
      if (ring) {
        const s = focus.ring;
        if (!focus.focusing) ring.style.display = 'none';
        else {
          _ringPos.copy(hero.position).project(camera);
          const w = mount.clientWidth, h = mount.clientHeight;
          const d = Math.min(w, h) * 0.42 * (0.45 + 0.55 * s);
          ring.style.display = 'block';
          ring.style.width = ring.style.height = `${d}px`;
          ring.style.left = `${(_ringPos.x + 1) / 2 * w - d / 2}px`;
          ring.style.top = `${(1 - _ringPos.y) / 2 * h - d / 2}px`;
          ring.style.opacity = String(0.55 + 0.45 * s);
          if (focusCueRef.current && focusCueRef.current.textContent !== focus.cue) focusCueRef.current.textContent = focus.cue;
        }
      }
      if (focusFillRef.current) focusFillRef.current.style.width = `${focus.progress * 100}%`;
      if (focusBtnRef.current) {
        focusBtnRef.current.style.boxShadow = focus.focusing ? `0 0 ${10 + focus.ring * 26}px rgba(94,242,255,0.9)` : 'none';
        focusBtnRef.current.style.opacity = focus.holding && !focus.focusing ? '0.6' : '1';
      }
    }

    // ---------- Driving (Max: "like San Andreas") ----------
    // Walk up to any traffic car → CAR button / G → the hero pulls the driver out
    // (they tumble out, get up and run off shouting — nobody gets hurt) and drives.
    // Joystick / WASD: up = gas, down = brake then reverse, left/right = steer.
    // JUMP = handbrake, FIGHT = horn, CAR / G again = get out (car stays parked).
    let driving = null; // { car, phase: 'pull' | 'drive', t, engine }
    let carUiLast = null;
    const fleeingDrivers = [];
    function nearestCar(maxDist) {
      let best = null, bd = maxDist;
      for (const car of cars) {
        const dd = Math.hypot(car.position.x - hero.position.x, car.position.z - hero.position.z);
        if (dd < bd && hero.position.y < 4) { bd = dd; best = car; }
      }
      return best;
    }
    function canUseCar() {
      return !insideBuilding && !isSwinging && !zip && !wallRun && !story.inCutscene && !focus.focusing && !loo && !sleeping;
    }
    function startEngine() {
      if (!audioCtx) return null;
      const osc = audioCtx.createOscillator();
      const filter = audioCtx.createBiquadFilter();
      const g = audioCtx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = 45;
      filter.type = 'lowpass';
      filter.frequency.value = 420;
      g.gain.value = 0.035;
      osc.connect(filter).connect(g).connect(audioCtx.destination);
      osc.start();
      return { osc, g };
    }
    function sfxHorn() {
      playTone({ freq: 392, duration: 0.35, type: 'square', gain: 0.07 });
      playTone({ freq: 494, duration: 0.35, type: 'square', gain: 0.07 });
    }
    function sfxCrash(power) {
      playNoise({ duration: 0.35, gain: Math.min(0.4, 0.12 + power * 0.01), filterFreq: 1200 });
      playTone({ freq: 140, freqEnd: 60, duration: 0.25, type: 'square', gain: 0.12 });
    }
    function getInCar() {
      if (driving || !canUseCar()) return;
      const car = nearestCar(5);
      if (!car) return;
      setScope(false);
      const d = car.userData;
      d.player = true;
      const hadDriver = !d.parked;
      d.parked = false;
      d.speed = 0;
      // driver's door = the car's left side
      const h = d.heading;
      const door = new THREE.Vector3(car.position.x + Math.cos(h) * 1.7, 1.5, car.position.z - Math.sin(h) * 1.7);
      hero.position.copy(door);
      heroVelocity.set(0, 0, 0);
      if (hadDriver) {
        const ped = makePedestrian();
        ped.grp.position.set(car.position.x + Math.cos(h) * 1.2, 0, car.position.z - Math.sin(h) * 1.2);
        ped.grp.rotation.y = h + Math.PI / 2;
        scene.add(ped.grp);
        const away = new THREE.Vector3(Math.cos(h), 0, -Math.sin(h));
        fleeingDrivers.push({ ...ped, spec: randomCivilian(), t: 0, away, speed: 5 });
        const shouts = ['"Hey! My car!"', '"Not again!"', '"I just washed that!"', '"Bring it back!"', '"Help! A superhero stole my car!"'];
        showMsg(shouts[Math.floor(Math.random() * shouts.length)], 1800);
      }
      driving = { car, phase: 'pull', t: hadDriver ? 0.7 : 0.25, engine: null };
      realHero.oneShot('Punch_Cross', 0.4);
    }
    function getOutOfCar() {
      if (!driving) return;
      const { car, engine } = driving;
      const d = car.userData;
      d.player = false;
      d.parked = true;
      d.speed = 0;
      if (engine) {
        engine.g.gain.setTargetAtTime(0, audioCtx.currentTime, 0.05);
        engine.osc.stop(audioCtx.currentTime + 0.3);
      }
      const h = d.heading;
      let x = car.position.x + Math.cos(h) * 2.2, z = car.position.z - Math.sin(h) * 2.2;
      if (streetBlocked(x, z, 0.5, true)) { x = car.position.x - Math.cos(h) * 2.2; z = car.position.z + Math.sin(h) * 2.2; }
      hero.position.set(x, 1.5, z);
      heroVelocity.set(0, 0, 0);
      hero.rotation.set(0, h, 0); // always step out the right way up
      hero.visible = true;
      driving = null;
      doorCooldown = Math.max(doorCooldown, 1);
    }
    function toggleCar() { if (driving) getOutOfCar(); else getInCar(); }
    function updateFleeingDrivers(dt, t) {
      for (let i = fleeingDrivers.length - 1; i >= 0; i--) {
        const p = fleeingDrivers[i];
        p.t += dt;
        if (p.t < 0.6) {
          // tumble out onto the road, then get back up
          p.grp.position.addScaledVector(p.away, 3 * dt);
          p.grp.rotation.z = Math.sin((p.t / 0.6) * Math.PI) * 1.1;
        } else {
          p.grp.rotation.z = 0;
          p.grp.position.addScaledVector(p.away, p.speed * dt);
          if (pushOutOfBuildings(p.grp.position, 0.35, 0)) p.away.set(-p.away.z, 0, p.away.x);
          p.grp.lookAt(p.grp.position.x + p.away.x, 0, p.grp.position.z + p.away.z);
          const swing = Math.sin(t * 14) * 0.8;
          p.hipL.rotation.x = swing; p.hipR.rotation.x = -swing;
          p.shoulderL.rotation.x = -1.4 - swing * 0.3; p.shoulderR.rotation.x = -1.4 + swing * 0.3; // arms waving
        }
        realLOD(p, dt, !insideBuilding, p.t < 0.6 ? 'Idle_Loop' : 'Sprint_Loop', 1);
        if (p.t > 7) { scene.remove(p.grp); fleeingDrivers.splice(i, 1); }
      }
    }
    function updateDriving(dt, t) {
      const { car } = driving;
      const d = car.userData;
      if (driving.phase === 'pull') {
        driving.t -= dt;
        // face the car by turning only (lookAt can store a backwards facing as
        // "flipped over on two axes", and the running code then only un-flips
        // one of them: Carl ran upside down after getting out of the car)
        hero.rotation.set(0, Math.atan2(car.position.x - hero.position.x, car.position.z - hero.position.z), 0);
        if (driving.t <= 0) {
          driving.phase = 'drive';
          hero.visible = false;
          driving.engine = startEngine();
          playTone({ freq: 90, freqEnd: 160, duration: 0.5, type: 'sawtooth', gain: 0.08 });
        }
        return;
      }
      const kb = keyAxis();
      const jx = joystick.active ? joystick.x : kb.x;
      const jy = joystick.active ? joystick.y : kb.y;
      const smoothing = 1 - Math.pow(0.001, dt);
      smoothedJoy.x += (jx - smoothedJoy.x) * smoothing;
      smoothedJoy.y += (jy - smoothedJoy.y) * smoothing;
      const throttle = -smoothedJoy.y, steer = smoothedJoy.x;
      const handbrake = jumpPressed;
      if (throttle > 0.05) d.speed += throttle * (d.speed < 0 ? 30 : 13) * dt;
      else if (throttle < -0.05) d.speed += throttle * (d.speed > 0 ? 30 : 9) * dt;
      else d.speed *= Math.max(0, 1 - 0.8 * dt);
      if (handbrake) d.speed *= Math.max(0, 1 - 2.2 * dt);
      d.speed = Math.max(-9, Math.min(d.top || 32, d.speed));
      const grip = Math.max(-1, Math.min(1, d.speed / 6));
      d.heading -= steer * (handbrake ? 2.6 : 1.7) * grip * dt;
      const nx = car.position.x + Math.sin(d.heading) * d.speed * dt;
      const nz = car.position.z + Math.cos(d.heading) * d.speed * dt;
      let crashed = streetBlocked(nx, nz, 1.3, true) && !streetBlocked(car.position.x, car.position.z, 1.3, true);
      if (!crashed) {
        for (const other of cars) {
          if (other === car) continue;
          if (Math.hypot(other.position.x - nx, other.position.z - nz) < 3.4
            && Math.hypot(other.position.x - car.position.x, other.position.z - car.position.z) >= 3.4) { crashed = true; break; }
        }
      }
      if (crashed) {
        const power = Math.abs(d.speed);
        if (power > 6) { sfxCrash(power); triggerShake(Math.min(0.8, power * 0.03), 0.3); }
        d.speed = -d.speed * 0.25;
      } else {
        car.position.x = nx; car.position.z = nz;
      }
      car.rotation.y = d.heading;
      // body leans in turns, wheels spin, front wheels steer
      car.rotation.z = -steer * grip * 0.06;
      const wheels = car.userData.wheels || [];
      const fronts = car.userData.frontWheels || wheels.slice(0, 2);
      for (const w of wheels) {
        w.rotation[d.axle || 'x'] += d.speed * dt / (car.userData.frontWheels ? 0.6 : 0.38);
        w.rotation.y = fronts.includes(w) ? -steer * 0.45 : 0;
      }
      // people jump out of the way
      if (Math.abs(d.speed) > 3) {
        for (const p of pedestrians) {
          const dx = p.grp.position.x - car.position.x, dz = p.grp.position.z - car.position.z;
          const dd = Math.hypot(dx, dz);
          if (dd < 2.6) {
            const sx = Math.cos(d.heading), sz = -Math.sin(d.heading);
            const side = dx * sx + dz * sz >= 0 ? 1 : -1;
            p.grp.position.x += sx * side * 3; p.grp.position.z += sz * side * 3;
            pushOutOfBuildings(p.grp.position, 0.35, 0);
            p.wanderTimer = 0;
          }
        }
      }
      hero.position.set(car.position.x, 1.5, car.position.z);
      heroVelocity.set(Math.sin(d.heading) * d.speed, 0, Math.cos(d.heading) * d.speed);
      onGround = true;
      if (driving.engine) {
        const rev = Math.abs(d.speed);
        driving.engine.osc.frequency.setTargetAtTime(40 + rev * 4.5 + Math.abs(throttle) * 12, audioCtx.currentTime, 0.08);
      }
      // camera swings round behind the car, and stays behind it when reversing
      // (Max didn't like the view flipping round to the front)
      if (Math.abs(d.speed) > 1.5 && !mouseLook.active) {
        const behind = d.heading + Math.PI;
        yaw += angDiff(behind, yaw) * Math.min(1, dt * 2.5);
      }
    }
    function updateCarUi() {
      const ui = driving ? 'drive' : (canUseCar() && nearestCar(5)) ? 'near' : null;
      if (ui !== carUiLast) { carUiLast = ui; setCarUi(ui); }
    }
    carRef.current = { toggle: toggleCar };

    // the sky travels with the camera (the world is bigger than the dome)
    const sunSolids = [buildings, roofParts];
    function followSky(dt) { updateUnderwaterView(); skyKit.update(dt, camera, sunSolids, !!insideBuilding || underNow); }
    function animate() {
      animationId = requestAnimationFrame(animate);
      try {
        frame();
      } catch (err) {
        reportError('frame', err);
      }
    }
    let debugView = null; // ?debug: [cameraPos, lookAt]
    let simDt = 0; // ?debug fast-forward: fixed steps, no rendering
    function frame() {
      // danger sense slows time a little while a boss attack is incoming
      timeScale += ((dangerActive ? 0.55 : 1) - timeScale) * 0.15;
      const dt = (simDt || Math.min(clock.getDelta(), 0.05)) * timeScale;
      const t = clock.getElapsedTime();
      story.update(dt, t);
      if (story.inCutscene) {
        endSwim();
        endLoo();
        wakeUp();
        // movie scene: the story drives the camera; the hero and enemies wait
        if (driving) getOutOfCar();
        focus.interrupt();
        if (focusRingRef.current) focusRingRef.current.style.display = 'none';
        updateParticles(dt);
        updateCars(dt);
        updatePedestrians(dt, t);
        realHero.update(dt, { mode: 'idle', speed: 0, anchor: null });
        followSky(dt);
        if (!simDt) renderer.render(scene, camera);
        return;
      }
      if (dodgeCooldown > 0) dodgeCooldown -= dt;
      updateDodge(dt, t);
      if (invincibleT > 0) invincibleT -= dt;
      if (attackCooldownT > 0) attackCooldownT -= dt;
      if (webPressed && homeIn && !driving) { webPressed = false; useAtHome(); } // WEB is USE at home
      if (webPressed && !isSwinging && !insideBuilding && !driving && !loo && !sleeping && !webSpent && !(swim && swim.depth > 0.5)) {
        const fromSea = !!swim;
        endSwim();
        startSwing();
        if (fromSea) { // the web pulls him up out of the water
          leapT = 0.9;
          hero.position.y = Math.max(hero.position.y, SWIM_TOP + 0.1);
          heroVelocity.y = 12;
          sfxSplash(true);
        }
      }
      if (!webPressed) webSpent = false;
      leapT = Math.max(0, leapT - dt);
      if (swim) fightRequested = false; // FIGHT is DIVE in the sea
      if (fightRequested && driving) { fightRequested = false; sfxHorn(); }
      if (fightRequested) {
        fightRequested = false;
        if (attackCooldownT <= 0) {
          attackCooldownT = 0.45;
          punchT = PUNCH_DURATION;
          sfxPunch();
          realHero.oneShot(Math.random() < 0.5 ? 'Punch_Jab' : 'Punch_Cross', 0.4);
          performAttack();
        }
      }
      if (driving) updateDriving(dt, t);
      else if (nami.kissing || showering || loo || sleeping) { heroVelocity.set(0, 0, 0); isSwinging = false; } // Carl stands still for the kiss / shower
      else updateHero(dt, t);
      const kissable = nami.canKiss() && !showering && !loo && !sleeping;
      if (kissable !== kissUiLast) { kissUiLast = kissable; setKissUi(kissable); }
      updateFocus(dt, t);
      realHero.update(dt, driving ? { mode: 'idle', speed: 0, anchor: null } : { ...heroAnimState(), breath: focus.ring });
      if (!driving) updateBuildingEntry(dt);
      updateFleeingDrivers(dt, t);
      updateCarUi();
      updateSwimUi();
      updateInterior(dt);
      updateEnemies(dt, t);
      bosses.update(dt, t);
      for (const en of indoorBots) if (en.alive && indoorBotActive(en)) constrainIndoorBot(en);
      if (insideBuilding) updateIndoorPeople(dt, t);
      updateProjectiles(dt);
      updateParticles(dt);
      updateCars(dt);
      updatePedestrians(dt, t);
      outskirts.update(dt, t, hero.position);
      outskirts.sea.update(dt, t, hero.position, underNow);
      nami.update(dt, t);
      separateBodies(nami, nami.kissing);
      updateDirt(dt);
      updateLoo(dt);
      updateHouse(dt, t);
      updateWaterSplash(dt);
      // the sun (and its shadow box) follows the hero so shadows work out of town too
      skyKit.aimSun(sun, hero.position);
      updateCamera(dt, t);
      if (debugView) { camera.position.fromArray(debugView[0]); camera.lookAt(...debugView[1]); }
      followSky(dt);
      updateWebLine();
      updateOrbs(dt, t);
      if (indoorMeds.length) updateMedicine(dt, t);
      updateHeroShadow();
      if (!insideBuilding) drawMiniMap(dt);
      if (fightBtnRef.current) fightBtnRef.current.style.opacity = attackCooldownT > 0 ? '0.45' : '1';
      if (speedFxRef.current) {
        const horizSpeed = Math.hypot(heroVelocity.x, heroVelocity.z);
        speedFxRef.current.style.opacity = String(Math.min(0.35, Math.max(0, (horizSpeed - 15) * 0.025)));
      }
      if (!simDt) renderer.render(scene, camera);
    }

    // ---------- Touch input ----------
    function isInside(el, x, y) {
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    }

    function handleTouchStart(e) {
      for (const t of e.changedTouches) {
        if (t.target && t.target.closest && t.target.closest('[data-ui]')) continue;
        if (isInside(webBtnRef.current, t.clientX, t.clientY) || isInside(jumpBtnRef.current, t.clientX, t.clientY) || isInside(fightBtnRef.current, t.clientX, t.clientY) || isInside(elevatorPanelRef.current, t.clientX, t.clientY) || isInside(wardrobeBtnRef.current, t.clientX, t.clientY) || isInside(wardrobePanelRef.current, t.clientX, t.clientY) || isInside(dodgeBtnRef.current, t.clientX, t.clientY)) {
          continue;
        }
        const rect = containerRef.current.getBoundingClientRect();
        const localX = t.clientX - rect.left;
        if (!joystick.active && localX < rect.width * 0.5) {
          joystick.active = true;
          joystick.id = t.identifier;
          joystick.originX = t.clientX;
          joystick.originY = t.clientY;
          joystick.x = 0;
          joystick.y = 0;
        } else if (!look.active && !pinch) {
          look.active = true;
          look.id = t.identifier;
          look.lastX = t.clientX;
          look.lastY = t.clientY;
        } else if (look.active && !pinch) {
          // second finger on the look side: pinch to zoom
          pinch = { a: look.id, b: t.identifier, d: Math.hypot(t.clientX - look.lastX, t.clientY - look.lastY), pts: { [look.id]: [look.lastX, look.lastY], [t.identifier]: [t.clientX, t.clientY] } };
          look.active = false;
          look.id = null;
        }
      }
    }
    let pinch = null;
    function handleTouchMove(e) {
      if (pinch) {
        for (const t of e.changedTouches) if (pinch.pts[t.identifier]) pinch.pts[t.identifier] = [t.clientX, t.clientY];
        const [ax, ay] = pinch.pts[pinch.a], [bx, by] = pinch.pts[pinch.b];
        const d = Math.hypot(ax - bx, ay - by);
        if (pinch.d > 10 && d > 10) zoomBy(d / pinch.d); // fingers apart = zoom in
        pinch.d = d;
      }
      for (const t of e.changedTouches) {
        if (joystick.active && t.identifier === joystick.id) {
          let dx = t.clientX - joystick.originX;
          let dy = t.clientY - joystick.originY;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist > JOY_RADIUS) { dx = (dx / dist) * JOY_RADIUS; dy = (dy / dist) * JOY_RADIUS; }
          joystick.x = dx / JOY_RADIUS;
          joystick.y = dy / JOY_RADIUS;
          if (stickRef.current) {
            stickRef.current.style.transform = `translate(${dx}px, ${dy}px)`;
          }
        } else if (look.active && t.identifier === look.id) {
          const dx = t.clientX - look.lastX;
          const dy = t.clientY - look.lastY;
          yaw -= dx * 0.0045 * lookScale();
          pitch -= dy * 0.0045 * lookScale();
          pitch = Math.max(-1.2, Math.min(1.0, pitch));
          look.lastX = t.clientX;
          look.lastY = t.clientY;
        }
      }
    }
    function handleTouchEnd(e) {
      for (const t of e.changedTouches) {
        if (joystick.active && t.identifier === joystick.id) {
          joystick.active = false;
          joystick.id = null;
          joystick.x = 0;
          joystick.y = 0;
          if (stickRef.current) stickRef.current.style.transform = 'translate(0px, 0px)';
        }
        if (look.active && t.identifier === look.id) {
          look.active = false;
          look.id = null;
        }
        if (pinch && (t.identifier === pinch.a || t.identifier === pinch.b)) pinch = null;
      }
    }

    function onWebStart(e) {
      e.stopPropagation();
      if (insideBuilding) { useRequested = true; return; } // WEB becomes USE indoors
      webPressed = true;
    }
    function onWebEnd(e) { e.stopPropagation(); webPressed = false; releaseSwing(); }
    function onJumpStart(e) {
      e.stopPropagation();
      if (wallRun) {
        const w = wallRun;
        endWallRun();
        heroVelocity.set(w.nx * 13, 11, w.nz * 13);
        sfxJump();
        showMsg('Wall jump!', 700);
        return;
      }
      if (isSwinging) {
        // swing-jump: release with an upward boost on top of current momentum — a skill move for extra height/distance
        releaseSwing();
        heroVelocity.y = Math.max(heroVelocity.y, 0) + 10;
        sfxJump();
        showMsg('Swing Jump!');
      } else {
        jumpPressed = true;
      }
    }
    function onJumpEnd(e) { e.stopPropagation(); jumpPressed = false; }
    function onFightStart(e) { e.stopPropagation(); fightRequested = true; diveHeld = !!swim; }
    function onFightEnd(e) { e.stopPropagation(); diveHeld = false; }

    // ---------- Keyboard + mouse (laptops/desktops) ----------
    // WASD/arrows move, drag to look, Space jump, hold E web, F fight.
    const keys = new Set();
    const noop = { stopPropagation() {} };
    function keyAxis() {
      const has = (...k) => k.some(x => keys.has(x));
      let x = (has('d', 'arrowright') ? 1 : 0) - (has('a', 'arrowleft') ? 1 : 0);
      let y = (has('s', 'arrowdown') ? 1 : 0) - (has('w', 'arrowup') ? 1 : 0);
      const m = Math.hypot(x, y);
      if (m > 1) { x /= m; y /= m; }
      return { x, y };
    }
    function onKeyDown(e) {
      if (e.target && e.target.tagName === 'INPUT') return; // typing a Mission Control code
      const k = e.key.toLowerCase();
      if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
      if (e.repeat) return;
      if (story.inCutscene) {
        if (k === ' ' || k === 'enter') story.advance();
        if (k === 'escape') story.skip();
        return;
      }
      keys.add(k);
      if (k === ' ') onJumpStart(noop);
      if (k === 'e') { if (insideBuilding) useRequested = true; else webPressed = true; }
      if (k === 'f') onFightStart(noop);
      if (k === 'q') doDodge();
      if (k === 'r') startZip();
      if (k === 'b') setScope(!scope);
      if (k === 'g' || k === 'enter') toggleCar();
      if (k === 'k' && !showering && !loo && !sleeping) nami.kiss();
      if (k === 'c') focus.press(true);
      if (k === '1') focus.spend('swing');
      if (k === '2') focus.spend('shield');
      if (k === '3') focus.spend('stealth');
    }
    function onKeyUp(e) {
      const k = e.key.toLowerCase();
      keys.delete(k);
      if (k === ' ') jumpPressed = false;
      if (k === 'f') diveHeld = false;
      if (k === 'e') onWebEnd(noop);
      if (k === 'c') focus.press(false);
    }
    function onBlur() {
      focus.press(false);
      if (keys.has('e')) onWebEnd(noop);
      keys.clear();
      diveHeld = false;
      jumpPressed = false;
      mouseLook.active = false;
    }
    const mouseLook = { active: false, lastX: 0, lastY: 0 };
    function onMouseDown(e) {
      if (e.button !== 0 || (e.target.closest && e.target.closest('[data-ui]')) || isInside(elevatorPanelRef.current, e.clientX, e.clientY) ||
          isInside(wardrobeBtnRef.current, e.clientX, e.clientY) || isInside(wardrobePanelRef.current, e.clientX, e.clientY)) return;
      mouseLook.active = true;
      mouseLook.lastX = e.clientX;
      mouseLook.lastY = e.clientY;
      e.preventDefault(); // no text selection while dragging
    }
    function onMouseMove(e) {
      if (!mouseLook.active) return;
      yaw -= (e.clientX - mouseLook.lastX) * 0.0045 * lookScale();
      pitch -= (e.clientY - mouseLook.lastY) * 0.0045 * lookScale();
      pitch = Math.max(-1.2, Math.min(1.0, pitch));
      mouseLook.lastX = e.clientX;
      mouseLook.lastY = e.clientY;
    }
    function onMouseUp() { mouseLook.active = false; }

    function onResize() {
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    }

    const container = containerRef.current;
    container.addEventListener('touchstart', handleTouchStart, { passive: true });
    container.addEventListener('touchmove', handleTouchMove, { passive: true });
    container.addEventListener('touchend', handleTouchEnd, { passive: true });
    container.addEventListener('touchcancel', handleTouchEnd, { passive: true });
    container.addEventListener('mousedown', onMouseDown);
    function onWheel(e) {
      if (e.target.closest && e.target.closest('[data-ui]')) return;
      e.preventDefault();
      zoomBy(e.deltaY < 0 ? 1.1 : 1 / 1.1);
    }
    container.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);

    const webBtn = webBtnRef.current;
    const jumpBtn = jumpBtnRef.current;
    webBtn.addEventListener('touchstart', onWebStart, { passive: true });
    webBtn.addEventListener('touchend', onWebEnd, { passive: true });
    webBtn.addEventListener('touchcancel', onWebEnd, { passive: true });
    jumpBtn.addEventListener('touchstart', onJumpStart, { passive: true });
    jumpBtn.addEventListener('touchend', onJumpEnd, { passive: true });
    jumpBtn.addEventListener('touchcancel', onJumpEnd, { passive: true });

    const fightBtn = fightBtnRef.current;
    fightBtn.addEventListener('touchstart', onFightStart, { passive: true });
    fightBtn.addEventListener('touchend', onFightEnd, { passive: true });
    fightBtn.addEventListener('touchcancel', onFightEnd, { passive: true });

    window.addEventListener('resize', onResize);
    const resizeObs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    if (resizeObs) resizeObs.observe(mount);
    if (import.meta.env.DEV || location.search.includes('debug')) {
      // test hook for driving the game from a desktop browser (add ?debug to the URL)
      window.__ss = {
        hero, heroRig, enterables, interiors, joystick, bosses, bossRoof, story, cars, pedestrians, buildings, roofParts, realHero, camera, dodge: () => doDodge(),
        punch: () => { fightRequested = true; },
        use: () => { useRequested = true; },
        get indoorBots() { return indoorBots; }, get indoorOrbs() { return indoorOrbs; }, nami, get dirt() { return dirt; }, setDirt: (v) => { dirt = v; }, get showering() { return showering; }, get indoorMeds() { return indoorMeds; }, enemies,
        heal: () => { playerHealth = 100; setHealth(100); },
        // run the game for `secs` of game time right now (each=fn called every step)
        sim: (secs, each) => {
          simDt = 1 / 30;
          for (let i = 0; i < secs * 30; i++) { frame(); if (each && each(i) === false) break; }
          simDt = 0;
          clock.getDelta();
        },
        get health() { return playerHealth; },
        enter: (i = 0, via = 'street') => enterBuilding(enterables[i], via),
        setYaw: (v) => { yaw = v; }, setPitch: (v) => { pitch = v; },
        jump: () => { jumpPressed = true; setTimeout(() => { jumpPressed = false; }, 100); },
        jumpBtn: () => onJumpStart(noop),
        zip: () => startZip(),
        web: (on) => { webPressed = on; if (!on) releaseSwing(); },
        get wallRun() { return wallRun; },
        get swim() { return swim; }, get air() { return air; }, get save() { return saveRef.current; }, setAir: (v) => { air = v; }, dive: (on) => { diveHeld = on; }, up: (on) => { jumpPressed = on; },
        cabins, get loo() { return loo; }, house, homeCar, get homeIn() { return homeIn; }, get sleeping() { return sleeping; }, useAtHome: () => useAtHome(),
        view: (p, l) => { debugView = p ? [p, l] : null; }, skyKit, renderer, sun, hemi,
        camDist: (d) => { debugCamDist = d; },
        get zoomLevel() { return zoomLevel; },
        get scope() { return scope; },
        get driving() { return driving; }, toggleCar: () => toggleCar(), fleeingDrivers, outskirts,
        zoomBy: (f) => zoomBy(f),
        setScope: (on) => setScope(on),
        get swinging() { return isSwinging; },
        get anchor() { return swingAnchor; },
        get vel() { return heroVelocity; },
        get inside() { return insideBuilding && insideBuilding.type; },
        get floor() { return currentFloor; },
        get onGround() { return onGround; },
        focus,
        hurt: (n) => damagePlayer(n),
        toiletPeople: indoorPeople.filter(p => p.onToilet),
        pedestrians, scene, camera, rocketboxCount, mhCount, makeRealPerson, randomCivilian,
      };
    }
    animate();

    return () => {
      cancelAnimationFrame(animationId);
      clearTimeout(msgTimeout);
      toiletTimers.forEach(clearTimeout);
      focus.press(false);
      container.removeEventListener('touchstart', handleTouchStart);
      container.removeEventListener('touchmove', handleTouchMove);
      container.removeEventListener('touchend', handleTouchEnd);
      container.removeEventListener('touchcancel', handleTouchEnd);
      container.removeEventListener('mousedown', onMouseDown);
      container.removeEventListener('wheel', onWheel);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      webBtn.removeEventListener('touchstart', onWebStart);
      webBtn.removeEventListener('touchend', onWebEnd);
      webBtn.removeEventListener('touchcancel', onWebEnd);
      jumpBtn.removeEventListener('touchstart', onJumpStart);
      jumpBtn.removeEventListener('touchend', onJumpEnd);
      jumpBtn.removeEventListener('touchcancel', onJumpEnd);
      fightBtn.removeEventListener('touchstart', onFightStart);
      fightBtn.removeEventListener('touchend', onFightEnd);
      fightBtn.removeEventListener('touchcancel', onFightEnd);
      window.removeEventListener('resize', onResize);
      if (resizeObs) resizeObs.disconnect();
      renderer.dispose();
      if (mount.contains(renderer.domElement)) mount.removeChild(renderer.domElement);
    };
  }, [started]);

  return (
    <div
      ref={containerRef}
      style={bigScreen ? {
        // fill the whole screen, keeping clear of the iPhone notch / home bar
        position: 'fixed', top: 0, bottom: 0, left: 'env(safe-area-inset-left)', right: 'env(safe-area-inset-right)',
        background: '#0b1020', overflow: 'hidden', touchAction: 'none', zIndex: 10
      } : {
        position: 'relative', width: '100%', height: '85vh', maxHeight: 700,
        background: '#0b1020', overflow: 'hidden', borderRadius: 12, touchAction: 'none'
      }}
    >
      <div ref={mountRef} style={{ width: '100%', height: '100%' }} />

      {started && (
        <>
          <div style={{ display: storyUi.cut ? 'none' : 'contents' }}>
          <div style={{
            position: 'absolute', inset: 0, pointerEvents: 'none', opacity: 0,
            background: 'radial-gradient(ellipse at center, rgba(255,255,255,0) 40%, rgba(255,255,255,0.9) 100%)'
          }} ref={speedFxRef} />

          <div style={{
            position: 'absolute', top: 10, left: 10, color: '#fff', background: 'rgba(0,0,0,0.35)',
            padding: '6px 12px', borderRadius: 10, fontSize: 12, lineHeight: 1.4
          }}>
            {isTouch
              ? <>Left side: move &nbsp; Right side: look &nbsp; JUMP mid-swing: boost &nbsp; Walk up to a car and tap GET IN to drive &nbsp; Hold FOCUS to charge powers &nbsp; Walk into a glowing doorway to go inside</>
              : <>WASD / arrows: move &nbsp; Drag mouse: look &nbsp; Space: jump &nbsp; Hold E: web &nbsp; R: zip &nbsp; F: fight &nbsp; Q: dodge &nbsp; G: get in/out of a car &nbsp; Hold C: focus &nbsp; 1 / 2 / 3: powers &nbsp; 💀 on the map = boss</>}
          </div>
          <div data-ui
            onPointerDown={mcPressStart} onPointerUp={mcPressEnd} onPointerCancel={mcPressEnd} onPointerLeave={mcPressEnd}
            onContextMenu={(e) => e.preventDefault()}
            style={{
              position: 'absolute', top: 10, right: 10, color: '#fff', background: 'rgba(0,0,0,0.35)',
              padding: '8px 14px', borderRadius: 10, fontSize: 14, fontWeight: 'bold', textAlign: 'right',
              userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none'
            }}>
            <div>Orbs: {score}</div>
            <div>Voltbots: {defeated}</div>
          </div>

          {/* Mini-map + legend */}
          <div style={{
            position: 'absolute', top: 66, right: 10, pointerEvents: 'none',
            display: indoors ? 'none' : 'flex', flexDirection: 'column', alignItems: 'center'
          }}>
            <canvas ref={miniMapRef} width={120} height={120} style={{ width: shortScreen ? 84 : 120, height: shortScreen ? 84 : 120 }} />
            <div style={{
              marginTop: 4, padding: '3px 6px', borderRadius: 8, background: 'rgba(0,0,0,0.4)',
              display: shortScreen ? 'none' : 'grid', gridTemplateColumns: 'auto auto', columnGap: 8, rowGap: 1,
              fontSize: 9, color: '#fff'
            }}>
              {[['Hotel', '#ffb347'], ['Apartments', '#7bd389'], ['Shop', '#ff6b9a'], ['Office', '#6bb7ff'], ['Car', '#ffd23f']].map(([n, c]) => (
                <span key={n}><span style={{ color: c }}>●</span> {n}</span>
              ))}
            </div>
          </div>

          {/* Zoom: + / − and binoculars, in a column under the full screen button */}
          {!indoors && [['+', 'Zoom in', () => zoomRef.current && zoomRef.current.by(1.25)],
            ['−', 'Zoom out', () => zoomRef.current && zoomRef.current.by(0.8)],
            ['🔭', 'Binoculars', () => zoomRef.current && zoomRef.current.scope()]].map(([label, title, fn], i) => (
            <div key={title} data-ui title={title}
              onTouchStart={(e) => { e.stopPropagation(); e.preventDefault(); fn(); }}
              onMouseDown={(e) => { e.stopPropagation(); fn(); }}
              style={{
                position: 'absolute', top: 112 + i * 46, right: shortScreen ? 104 : 140, width: 40, height: 40, borderRadius: 10, cursor: 'pointer', zIndex: 6,
                background: i === 2 && scopeZoom ? 'rgba(94,242,255,0.5)' : 'rgba(0,0,0,0.45)', border: '2px solid rgba(255,255,255,0.35)', color: '#fff',
                display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: i === 2 ? 19 : 24, fontWeight: 'bold', userSelect: 'none'
              }}>
              {label}
            </div>
          ))}
          {scopeZoom > 0 && (
            <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
              <svg width="100%" height="100%" style={{ position: 'absolute', inset: 0 }}>
                <defs>
                  <mask id="ssScope">
                    <rect width="100%" height="100%" fill="white" />
                    <circle cx="38%" cy="50%" r="27%" fill="black" />
                    <circle cx="62%" cy="50%" r="27%" fill="black" />
                  </mask>
                </defs>
                <rect width="100%" height="100%" fill="rgba(0,0,0,0.93)" mask="url(#ssScope)" />
                <line x1="50%" y1="44%" x2="50%" y2="56%" stroke="rgba(255,255,255,0.7)" strokeWidth="2" />
                <line x1="47%" y1="50%" x2="53%" y2="50%" stroke="rgba(255,255,255,0.7)" strokeWidth="2" />
              </svg>
              <div style={{
                position: 'absolute', bottom: 18, left: '50%', transform: 'translateX(-50%)', color: '#5ef2ff',
                fontWeight: 'bold', fontSize: 15, textShadow: '0 1px 3px #000', letterSpacing: 1
              }}>
                🔭 x{scopeZoom} &nbsp;·&nbsp; {isTouch ? 'pinch or + / −' : 'wheel or + / −'} to zoom &nbsp;·&nbsp; {isTouch ? 'tap 🔭' : 'B'} to stop
              </div>
            </div>
          )}

          {/* Full screen button */}
          {!isStandalone && (
            <div data-ui onClick={toggleFullscreen} style={{
              position: 'absolute', top: 66, right: shortScreen ? 104 : 140, width: 40, height: 40, borderRadius: 10, cursor: 'pointer',
              background: 'rgba(0,0,0,0.45)', border: '2px solid rgba(255,255,255,0.35)', color: '#fff',
              display: indoors ? 'none' : 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 20, userSelect: 'none'
            }} title="Full screen">
              {bigScreen ? '🗗' : '⛶'}
            </div>
          )}
          {homeTip && (
            <div data-ui style={{
              position: 'absolute', top: '18%', left: '50%', transform: 'translateX(-50%)', zIndex: 46, width: 'min(320px, 90%)',
              background: 'rgba(14,20,32,0.96)', border: '2px solid rgba(94,242,255,0.6)', borderRadius: 16, padding: 16,
              color: '#fff', textAlign: 'center', fontSize: 14, lineHeight: 1.5
            }}>
              <div style={{ fontSize: 30 }}>📲</div>
              <b style={{ fontSize: 16 }}>Want REAL full screen on iPhone?</b>
              <div style={{ margin: '8px 0 4px' }}>1. Tap the <b>Share</b> button <span style={{ fontSize: 17 }}>⬆️</span> in Safari</div>
              <div>2. Tap <b>Add to Home Screen</b></div>
              <div style={{ marginBottom: 10 }}>3. Open <b>Skyline</b> from your home screen 🕷️</div>
              <div style={{ fontSize: 12, opacity: 0.75, marginBottom: 12 }}>Tip: turn your phone sideways for the best view!</div>
              <div onClick={() => setHomeTip(false)} style={{
                padding: '10px 0', borderRadius: 12, background: '#22c55e', fontWeight: 'bold', cursor: 'pointer'
              }}>GOT IT</div>
            </div>
          )}

          {/* Health bar */}
          <div style={{
            position: 'absolute', top: 10, left: '50%', transform: 'translateX(-50%)',
            width: 160, height: 14, background: 'rgba(0,0,0,0.4)', borderRadius: 8,
            border: '2px solid rgba(255,255,255,0.4)', overflow: 'hidden'
          }}>
            <div style={{
              width: `${health}%`, height: '100%',
              background: health > 40 ? '#4ade80' : '#ff3860',
              transition: 'width 0.2s ease'
            }} />
          </div>

          {/* Air bar: while Carl is under water, or catching his breath */}
          {swimUi && (swimUi.under || swimUi.air < 100) && (
            <div style={{ position: 'absolute', top: 32, left: '50%', transform: 'translateX(-50%)', display: 'flex', alignItems: 'center', gap: 6, color: '#fff', fontSize: 11, fontWeight: 'bold', textShadow: '0 1px 2px #000', pointerEvents: 'none', zIndex: 5 }}>
              AIR
              <div style={{ width: 130, height: 12, background: 'rgba(0,0,0,0.45)', borderRadius: 8, border: '2px solid rgba(255,255,255,0.5)', overflow: 'hidden' }}>
                <div style={{ width: `${swimUi.air}%`, height: '100%', background: swimUi.air > 25 ? '#38bdf8' : '#ffb347', transition: 'width 0.3s linear' }} />
              </div>
            </div>
          )}

          {hitFlash && (
            <div style={{
              position: 'absolute', inset: 0, background: 'rgba(255,0,0,0.25)', pointerEvents: 'none'
            }} />
          )}

          {/* Virtual joystick */}
          <div style={{
            position: 'absolute', left: 30, bottom: 30, width: 110, height: 110,
            borderRadius: '50%', background: 'rgba(255,255,255,0.12)', border: '2px solid rgba(255,255,255,0.3)'
          }}>
            <div ref={stickRef} style={{
              position: 'absolute', left: '50%', top: '50%', width: 50, height: 50, marginLeft: -25, marginTop: -25,
              borderRadius: '50%', background: 'rgba(255,255,255,0.5)', transition: 'transform 0.05s linear'
            }} />
          </div>

          {/* Web-zip button */}
          {!indoors && (
            <div data-ui
              onTouchStart={(e) => { e.stopPropagation(); zipRef.current && zipRef.current(); }}
              onMouseDown={(e) => { e.stopPropagation(); zipRef.current && zipRef.current(); }}
              style={{
                position: 'absolute', right: 212, bottom: 36, width: 56, height: 56, borderRadius: '50%',
                background: 'rgba(180,107,255,0.4)', border: '2px solid rgba(180,107,255,0.85)',
                color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 12, fontWeight: 'bold', userSelect: 'none', cursor: 'pointer'
              }}>
              ZIP{isTouch ? '' : ' (R)'}
            </div>
          )}

          {/* Jump button */}
          <div ref={jumpBtnRef} style={{
            position: 'absolute', right: 30, bottom: 130, width: 68, height: 68, borderRadius: '50%',
            background: 'rgba(94,242,255,0.35)', border: '2px solid rgba(94,242,255,0.7)',
            color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 13, fontWeight: 'bold', userSelect: 'none'
          }}>
            {swimUi ? 'UP' : 'JUMP'}
          </div>

          {/* Web button */}
          <div ref={webBtnRef} style={{
            position: 'absolute', right: 30, bottom: 30, width: 86, height: 86, borderRadius: '50%',
            background: 'rgba(255,56,96,0.4)', border: '2px solid rgba(255,56,96,0.8)',
            color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 14, fontWeight: 'bold', userSelect: 'none'
          }}>
            {indoors ? 'USE' : homeUi || 'WEB'}
          </div>

          {/* Fight button */}
          <div ref={fightBtnRef} style={{
            position: 'absolute', right: 128, bottom: 30, width: 68, height: 68, borderRadius: '50%',
            background: 'rgba(255,180,40,0.4)', border: '2px solid rgba(255,180,40,0.8)',
            color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: 13, fontWeight: 'bold', userSelect: 'none'
          }}>
            {swimUi ? 'DIVE' : 'FIGHT'}
          </div>

          {/* Focus Charge: the ring around the hero (moved every frame by updateFocus) */}
          <div ref={focusRingRef} style={{
            position: 'absolute', display: 'none', borderRadius: '50%', pointerEvents: 'none',
            border: '3px solid rgba(140,248,255,0.95)',
            boxShadow: '0 0 18px rgba(94,242,255,0.8), inset 0 0 18px rgba(94,242,255,0.5)'
          }}>
            <div ref={focusCueRef} style={{
              position: 'absolute', left: '50%', bottom: -26, transform: 'translateX(-50%)',
              color: '#bdfbff', fontSize: 13, fontWeight: 'bold', letterSpacing: 3, textShadow: '0 0 8px rgba(94,242,255,0.9), 0 1px 2px #000'
            }}>CHARGE</div>
          </div>

          {/* CAR button: get in (near a car) / get out */}
          {kissUi && !carUi && (
            <div data-ui
              onPointerDown={(e) => { e.stopPropagation(); namiRef.current && namiRef.current.kiss(); }}
              onContextMenu={(e) => e.preventDefault()}
              style={{
                position: 'absolute', right: 128, bottom: 190, width: 64, height: 64, borderRadius: '50%',
                background: 'rgba(255,111,145,0.7)', border: '2px solid rgba(255,255,255,0.85)', color: '#fff',
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                fontSize: 11, fontWeight: 'bold', lineHeight: 1.1, userSelect: 'none', WebkitUserSelect: 'none',
                WebkitTouchCallout: 'none', cursor: 'pointer', touchAction: 'none', textShadow: '0 1px 2px #000', zIndex: 5
              }}>
              <span style={{ fontSize: 22 }}>💋</span>
              KISS{isTouch ? '' : ' (K)'}
            </div>
          )}
          {carUi && (
            <div data-ui
              onPointerDown={(e) => { e.stopPropagation(); carRef.current && carRef.current.toggle(); }}
              onContextMenu={(e) => e.preventDefault()}
              style={{
                position: 'absolute', right: 128, bottom: 190, width: 64, height: 64, borderRadius: '50%',
                background: carUi === 'drive' ? 'rgba(239,68,68,0.55)' : 'rgba(34,197,94,0.6)',
                border: '2px solid rgba(255,255,255,0.85)', color: '#fff', display: 'flex', flexDirection: 'column',
                alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 'bold', lineHeight: 1.1,
                userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none', cursor: 'pointer',
                touchAction: 'none', textShadow: '0 1px 2px #000', zIndex: 5
              }}>
              <span style={{ fontSize: 22 }}>🚗</span>
              {carUi === 'drive' ? 'GET OUT' : 'GET IN'}{isTouch ? '' : ' (G)'}
            </div>
          )}

          {/* FOCUS button (hold) */}
          <div ref={focusBtnRef} data-ui
            onPointerDown={(e) => { e.stopPropagation(); focusRef.current && focusRef.current.press(true); }}
            onPointerUp={() => focusRef.current && focusRef.current.press(false)}
            onPointerCancel={() => focusRef.current && focusRef.current.press(false)}
            onPointerLeave={() => focusRef.current && focusRef.current.press(false)}
            onContextMenu={(e) => e.preventDefault()}
            style={{
              position: 'absolute', right: 212, bottom: 104, width: 62, height: 62, borderRadius: '50%',
              background: 'rgba(94,242,255,0.28)', border: '2px solid rgba(140,248,255,0.9)',
              color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 12, fontWeight: 'bold', userSelect: 'none', WebkitUserSelect: 'none', WebkitTouchCallout: 'none',
              cursor: 'pointer', touchAction: 'none', textShadow: '0 1px 2px #000'
            }}>
            FOCUS{isTouch ? '' : ' (C)'}
          </div>

          {/* Focus Meter + powers to spend it on */}
          <div data-ui style={{
            position: 'absolute', bottom: 14, left: '50%', transform: 'translateX(-50%)',
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, userSelect: 'none'
          }}>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <span style={{ color: '#bdfbff', fontSize: 10, fontWeight: 'bold', letterSpacing: 1, textShadow: '0 1px 2px #000' }}>FOCUS</span>
              {Array.from({ length: FOCUS_SEGMENTS }, (_, i) => (
                <div key={i} style={{
                  width: 34, height: 10, borderRadius: 5, overflow: 'hidden',
                  background: 'rgba(0,0,0,0.45)', border: '1.5px solid rgba(140,248,255,0.7)',
                  boxShadow: i < focusHud.meter ? '0 0 8px rgba(94,242,255,0.9)' : 'none'
                }}>
                  <div ref={i === focusHud.meter ? focusFillRef : null} style={{
                    height: '100%', width: i < focusHud.meter ? '100%' : '0%',
                    background: 'linear-gradient(90deg,#5ef2ff,#c9fdff)'
                  }} />
                </div>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              {Object.entries(REWARDS).map(([kind, r], i) => {
                const active = (kind === 'swing' && focusHud.superSwing) || (kind === 'shield' && focusHud.shield) || (kind === 'stealth' && focusHud.stealth);
                const ok = focusHud.meter >= r.cost && !(kind === 'swing' && focusHud.superSwing);
                return (
                  <div key={kind}
                    onPointerDown={(e) => { e.stopPropagation(); focusRef.current && focusRef.current.spend(kind); }}
                    style={{
                      padding: '5px 9px', borderRadius: 12, fontSize: 10, fontWeight: 'bold', color: '#fff', cursor: ok ? 'pointer' : 'default',
                      background: active ? 'rgba(94,242,255,0.6)' : ok ? 'rgba(94,242,255,0.35)' : 'rgba(0,0,0,0.4)',
                      border: `1.5px solid ${ok || active ? 'rgba(140,248,255,0.95)' : 'rgba(255,255,255,0.25)'}`,
                      opacity: ok || active ? 1 : 0.55, textShadow: '0 1px 2px #000', whiteSpace: 'nowrap', touchAction: 'none'
                    }}>
                    {r.name} {'⚡'.repeat(r.cost)}{isTouch ? '' : ` (${i + 1})`}
                  </div>
                );
              })}
            </div>
          </div>

          {elevatorFloor !== null && (
            <div ref={elevatorPanelRef} style={{
              position: 'absolute', right: 20, top: '50%', transform: 'translateY(-50%)',
              background: 'rgba(20,26,36,0.88)', border: '2px solid rgba(85,200,255,0.6)', borderRadius: 14,
              padding: '10px 12px', color: '#fff', textAlign: 'center', userSelect: 'none'
            }}>
              <div style={{ fontSize: 11, opacity: 0.8, marginBottom: 6 }}>ELEVATOR</div>
              {[2, 1, 0].map(f => (
                <div
                  key={f}
                  onPointerDown={(e) => { e.stopPropagation(); elevatorGoRef.current && elevatorGoRef.current(f); }}
                  style={{
                    width: 48, height: 48, margin: '6px auto', borderRadius: '50%',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 18, fontWeight: 'bold', cursor: 'pointer',
                    background: f === elevatorFloor ? 'rgba(85,200,255,0.85)' : 'rgba(255,255,255,0.12)',
                    border: '2px solid rgba(85,200,255,0.8)'
                  }}
                >
                  {f + 1}
                </div>
              ))}
            </div>
          )}

          {useHint && (
            <div style={{
              position: 'absolute', right: 20, bottom: 210, color: '#fff', background: 'rgba(0,0,0,0.55)',
              padding: '6px 12px', borderRadius: 14, fontSize: 13, fontWeight: 'bold', pointerEvents: 'none'
            }}>
              {isTouch ? 'USE' : 'E'}: {useHint}
            </div>
          )}

          {/* Boss health bars */}
          {(bossHud || storyHud) && (
            <div style={{
              position: 'absolute', top: 34, left: '50%', transform: 'translateX(-50%)', width: 'min(360px, 70%)',
              display: 'flex', flexDirection: 'column', gap: 4, pointerEvents: 'none'
            }}>
              {(bossHud || storyHud).map((b, i) => (
                <div key={i}>
                  <div style={{ color: '#fff', fontSize: 11, fontWeight: 'bold', textAlign: 'center', textShadow: '0 1px 3px #000', letterSpacing: 1 }}>
                    💀 {b.name}
                  </div>
                  <div style={{ height: 12, background: 'rgba(0,0,0,0.55)', borderRadius: 6, border: '2px solid rgba(255,255,255,0.45)', overflow: 'hidden' }}>
                    <div style={{ width: `${(b.hp / b.max) * 100}%`, height: '100%', background: 'linear-gradient(90deg,#ff3838,#ff9a3c)', transition: 'width 0.2s ease' }} />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Danger sense: pulsing screen edges */}
          {danger && (
            <>
              <style>{`@keyframes ssDanger { 0%,100% { opacity: 0.45 } 50% { opacity: 1 } }`}</style>
              <div style={{
                position: 'absolute', inset: 0, pointerEvents: 'none', animation: 'ssDanger 0.35s infinite',
                boxShadow: 'inset 0 0 70px 18px rgba(255,190,40,0.85)'
              }} />
              <div style={{
                position: 'absolute', top: '22%', left: '50%', transform: 'translateX(-50%)', pointerEvents: 'none',
                color: '#ffe58a', fontWeight: 'bold', fontSize: 16, letterSpacing: 2, textShadow: '0 0 8px #000'
              }}>
                ⚡ DANGER SENSE — DODGE! ⚡
              </div>
            </>
          )}

          {/* Dodge button: shown during boss fights, pulses when danger sense fires */}
          {(bossHud || storyHud) && (
            <div ref={dodgeBtnRef}
              onTouchStart={(e) => { e.stopPropagation(); dodgeRef.current && dodgeRef.current(); }}
              onMouseDown={(e) => { e.stopPropagation(); dodgeRef.current && dodgeRef.current(); }}
              style={{
                position: 'absolute', right: 128, bottom: 112, width: danger ? 78 : 64, height: danger ? 78 : 64, borderRadius: '50%',
                background: danger ? 'rgba(255,214,60,0.75)' : 'rgba(255,214,60,0.3)', border: '2px solid rgba(255,214,60,0.95)',
                color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 'bold',
                userSelect: 'none', cursor: 'pointer', transition: 'all 0.15s', textShadow: '0 1px 2px #000',
                boxShadow: danger ? '0 0 24px rgba(255,214,60,0.9)' : 'none'
              }}>
              DODGE{isTouch ? '' : ' (Q)'}
            </div>
          )}

          {/* Wardrobe button + menu */}
          <div ref={wardrobeBtnRef} onClick={() => { setWardrobeOpen(o => !o); setStoryOpen(false); setPerksOpen(false); }} style={{
            position: 'absolute', top: 46, left: 10, padding: '6px 12px', borderRadius: 18, cursor: 'pointer',
            background: 'rgba(0,0,0,0.45)', border: '2px solid rgba(255,255,255,0.35)', color: '#fff',
            fontSize: 13, fontWeight: 'bold', userSelect: 'none'
          }}>
            👕 OUTFIT
          </div>
          {wardrobeOpen && (
            <div ref={wardrobePanelRef} style={{
              position: 'absolute', top: 86, left: 10, width: 280, maxHeight: 'calc(100% - 110px)', overflowY: 'auto',
              background: 'rgba(14,20,32,0.94)', border: '2px solid rgba(255,255,255,0.25)', borderRadius: 14,
              padding: 12, color: '#fff', zIndex: 40, userSelect: 'none'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <b style={{ fontSize: 15 }}>Wardrobe</b>
                <span onClick={() => setWardrobeOpen(false)} style={{ cursor: 'pointer', fontSize: 18, padding: '0 4px' }}>✕</span>
              </div>
              {(() => {
                const cur = OUTFITS.find(o => o.id === save.outfit);
                const suit = cur && cur.kind === 'suit';
                return (
                  <div
                    onClick={() => suit && setSave(sv => ({ ...sv, mask: !sv.mask }))}
                    style={{
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px',
                      borderRadius: 10, background: 'rgba(255,255,255,0.08)', marginBottom: 10,
                      cursor: suit ? 'pointer' : 'default', opacity: suit ? 1 : 0.5
                    }}
                  >
                    <span>🎭 Mask</span>
                    <b>{suit ? (save.mask ? 'ON' : 'OFF') : 'suits only'}</b>
                  </div>
                );
              })()}
              {OUTFITS.map(o => {
                const open = isUnlocked(o);
                const progress = !o.unlock ? '' : o.unlock.type === 'voltbots' ? ` (${Math.min(defeated, o.unlock.n)}/${o.unlock.n})`
                  : o.unlock.type === 'orbs' ? ` (${Math.min(score, o.unlock.n)}/${o.unlock.n})` : '';
                return (
                  <div
                    key={o.id}
                    onClick={() => open && setSave(sv => ({ ...sv, outfit: o.id }))}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px', marginBottom: 6, borderRadius: 10,
                      cursor: open ? 'pointer' : 'default',
                      background: save.outfit === o.id ? 'rgba(94,242,255,0.25)' : 'rgba(255,255,255,0.05)',
                      border: save.outfit === o.id ? '2px solid rgba(94,242,255,0.8)' : '2px solid transparent'
                    }}
                  >
                    <span style={{ fontSize: 18, width: 22, textAlign: 'center' }}>{open ? (o.kind === 'suit' ? '🦸' : '👟') : '🔒'}</span>
                    <span style={{ flex: 1, opacity: open ? 1 : 0.6 }}>
                      <div style={{ fontSize: 13, fontWeight: 'bold' }}>{o.name}</div>
                      {!open && <div style={{ fontSize: 11, opacity: 0.85 }}>{o.unlock.text}{progress}</div>}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
          {unlockToast && (
            <div style={{
              position: 'absolute', top: '28%', left: '50%', transform: 'translateX(-50%)', zIndex: 45,
              background: 'linear-gradient(90deg,#ffb347,#ff6b9a)', color: '#1a1020', fontWeight: 'bold',
              padding: '10px 18px', borderRadius: 20, fontSize: 15, boxShadow: '0 4px 18px rgba(0,0,0,0.4)'
            }}>
              🎉 {unlockToast}
            </div>
          )}

          {/* Mission Control (adult-only, opened by long-pressing the score box) */}
          {mc && (
            <div data-ui onPointerDown={(e) => { if (e.target === e.currentTarget) setMc(null); }} style={{
              position: 'absolute', inset: 0, zIndex: 60, background: 'rgba(0,0,0,0.5)',
              display: 'flex', alignItems: 'center', justifyContent: 'center'
            }}>
              <form onSubmit={(e) => { e.preventDefault(); mcSubmit(); }} style={{
                width: 'min(300px, 88%)', background: 'rgba(14,20,32,0.97)', border: '2px solid rgba(94,242,255,0.6)',
                borderRadius: 16, padding: 16, color: '#fff', textAlign: 'center', fontSize: 14
              }}>
                <div style={{ fontWeight: 'bold', letterSpacing: 2, marginBottom: 10 }}>MISSION CONTROL</div>
                {mc.setup && <div style={{ fontSize: 12, opacity: 0.8, marginBottom: 8 }}>Choose a code for this device.</div>}
                <input ref={mcCodeRef} type="password" autoFocus autoComplete="off" autoCapitalize="off" autoCorrect="off"
                  placeholder={mc.setup ? 'New code' : 'Code'} style={mcInputStyle} />
                {mc.setup && <input ref={mcCode2Ref} type="password" autoComplete="off" autoCapitalize="off" autoCorrect="off"
                  placeholder="Type it again" style={mcInputStyle} />}
                {mc.note && <div style={{ color: '#ffb3c1', fontSize: 12, marginBottom: 8 }}>{mc.note}</div>}
                <div style={{ display: 'flex', gap: 8 }}>
                  <div onClick={() => setMc(null)} style={{ flex: 1, padding: '9px 0', borderRadius: 10, background: 'rgba(255,255,255,0.12)', cursor: 'pointer' }}>Cancel</div>
                  <button type="submit" style={{ flex: 1, padding: '9px 0', borderRadius: 10, border: 'none', background: '#22c55e', color: '#fff', fontWeight: 'bold', fontSize: 14, cursor: 'pointer' }}>OK</button>
                </div>
              </form>
            </div>
          )}


          {/* ---------- Story mode ---------- */}
          <div data-ui onClick={() => { setStoryOpen(o => !o); setWardrobeOpen(false); setPerksOpen(false); }} style={{
            position: 'absolute', top: 46, left: 118, padding: '6px 12px', borderRadius: 18, cursor: 'pointer',
            background: 'rgba(0,0,0,0.45)', border: '2px solid rgba(255,210,63,0.7)', color: '#ffd23f',
            fontSize: 13, fontWeight: 'bold', userSelect: 'none'
          }}>
            📖 STORY
          </div>
          <div data-ui onClick={() => namiRef.current && namiRef.current.button()} style={{
            position: 'absolute', top: 46, left: 220, padding: '6px 12px', borderRadius: 18, cursor: 'pointer',
            background: 'rgba(0,0,0,0.45)', border: '2px solid rgba(255,111,145,0.75)', color: '#ff8fab',
            fontSize: 13, fontWeight: 'bold', userSelect: 'none'
          }}>
            💕 NAMI
          </div>
          {/* Perks: special powers, earned by playing */}
          <div data-ui onClick={() => { setPerksOpen(o => !o); setStoryOpen(false); setWardrobeOpen(false); }} style={{
            position: 'absolute', ...(window.innerWidth < 600 ? { top: 84, left: 10 } : { top: 46, left: 312 }), padding: '6px 12px', borderRadius: 18, cursor: 'pointer',
            background: 'rgba(0,0,0,0.45)', border: '2px solid rgba(94,242,255,0.75)', color: '#8ff6ff',
            fontSize: 13, fontWeight: 'bold', userSelect: 'none'
          }}>
            ⭐ PERKS
          </div>
          {perksOpen && (
            <div data-ui style={{
              position: 'absolute', top: 86, left: 10, width: 300, maxHeight: 'calc(100% - 110px)', overflowY: 'auto',
              background: 'rgba(14,20,32,0.95)', border: '2px solid rgba(94,242,255,0.5)', borderRadius: 14,
              padding: 12, color: '#fff', zIndex: 40, userSelect: 'none'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <b style={{ fontSize: 15, color: '#8ff6ff' }}>⭐ Perks</b>
                <span onClick={() => setPerksOpen(false)} style={{ cursor: 'pointer', fontSize: 18, padding: '0 4px' }}>✕</span>
              </div>
              {PERKS.map(p => {
                const st = save.perks[p.id];
                return (
                  <div key={p.id}
                    onClick={() => st.owned && setSave(s => ({ ...s, perks: { ...s.perks, [p.id]: { ...s.perks[p.id], on: !s.perks[p.id].on } } }))}
                    style={{ padding: '9px 10px', borderRadius: 10, cursor: st.owned ? 'pointer' : 'default', background: 'rgba(255,255,255,0.07)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: 20 }}>{st.owned ? p.icon : '🔒'}</span>
                      <b style={{ flex: 1, fontSize: 14 }}>{p.name}</b>
                      {st.owned && (
                        <span style={{ padding: '3px 12px', borderRadius: 12, fontSize: 12, fontWeight: 'bold', background: st.on ? '#22c55e' : 'rgba(255,255,255,0.18)' }}>
                          {st.on ? 'ON' : 'OFF'}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 12, opacity: 0.85, marginTop: 5 }}>{p.text}</div>
                    {!st.owned && (
                      <>
                        <div style={{ fontSize: 11, opacity: 0.8, margin: '7px 0 4px' }}>{p.how}: {clockText(st.progress)} / {clockText(p.goal)}</div>
                        <div style={{ height: 9, background: 'rgba(255,255,255,0.15)', borderRadius: 5, overflow: 'hidden' }}>
                          <div style={{ width: `${(st.progress / p.goal) * 100}%`, height: '100%', background: 'linear-gradient(90deg,#38bdf8,#5ef2ff)' }} />
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {storyOpen && (
            <div data-ui style={{
              position: 'absolute', top: 86, left: 10, width: 300, maxHeight: 'calc(100% - 110px)', overflowY: 'auto',
              background: 'rgba(14,20,32,0.95)', border: '2px solid rgba(255,210,63,0.5)', borderRadius: 14,
              padding: 12, color: '#fff', zIndex: 40, userSelect: 'none'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                <b style={{ fontSize: 15, color: '#ffd23f' }}>📖 Story Mode</b>
                <span onClick={() => setStoryOpen(false)} style={{ cursor: 'pointer', fontSize: 18, padding: '0 4px' }}>✕</span>
              </div>
              <div onClick={() => setSave(s => ({ ...s, storyOn: !s.storyOn }))} style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '7px 9px', marginBottom: 8,
                borderRadius: 10, cursor: 'pointer', background: 'rgba(255,255,255,0.07)'
              }}>
                <span style={{ fontSize: 12, fontWeight: 'bold' }}>📱 Kai's calls</span>
                <span style={{
                  padding: '3px 12px', borderRadius: 12, fontSize: 12, fontWeight: 'bold',
                  background: save.storyOn ? '#22c55e' : 'rgba(255,255,255,0.18)'
                }}>{save.storyOn ? 'ON' : 'OFF'}</span>
              </div>
              <div style={{ fontSize: 11, opacity: 0.75, marginBottom: 10 }}>
                {save.storyOn
                  ? 'Kai calls you when a new mission is ready. You can replay finished missions here.'
                  : 'Free play: Kai won\'t call. Tap a mission below whenever you want to play one.'}
              </div>
              {MISSIONS.map((m, i) => {
                const prog = save.story;
                const n = i + 1;
                const res = prog.results[n];
                const done = i < prog.next;
                const playable = m.ready && i <= prog.next;
                const status = !m.ready ? 'Part 2' : done ? (res === 'won' ? '🏆 Won' : res === 'lost' ? '💥 Lost' : '✅ Done') : playable ? '▶ PLAY' : '🔒';
                return (
                  <div key={n}
                    onClick={() => { if (playable && storyRef.current && storyRef.current.startMission(i)) setStoryOpen(false); }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 8, padding: '7px 9px', marginBottom: 5, borderRadius: 10,
                      cursor: playable ? 'pointer' : 'default', opacity: m.ready ? 1 : 0.45,
                      background: playable && !done ? 'rgba(255,210,63,0.22)' : 'rgba(255,255,255,0.05)',
                      border: playable && !done ? '2px solid rgba(255,210,63,0.8)' : '2px solid transparent'
                    }}>
                    <span style={{ width: 22, textAlign: 'center', fontWeight: 'bold', color: m.henchman ? '#ff6b6b' : '#9fd3ff' }}>{n}</span>
                    <span style={{ flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: 'bold' }}>{m.title === '???' && done ? 'The Boss' : m.title}</div>
                      <div style={{ fontSize: 10, opacity: 0.7 }}>{m.henchman ? '⚔️ ' : ''}{m.type}</div>
                    </span>
                    <span style={{ fontSize: 11, fontWeight: 'bold', whiteSpace: 'nowrap' }}>{status}</span>
                  </div>
                );
              })}
              <div style={{ display: 'flex', justifyContent: 'center', marginTop: 10 }}>
                <RatingBadges size={0.7} />
              </div>
            </div>
          )}

          {/* mission objective panel */}
          {storyUi.hud && !storyOpen && !wardrobeOpen && !perksOpen && (
            <div data-ui style={{
              position: 'absolute', top: 86, left: 10, width: 230, color: '#fff', background: 'rgba(0,0,0,0.55)',
              border: '2px solid rgba(255,210,63,0.55)', borderRadius: 12, padding: '8px 10px', fontSize: 12, lineHeight: 1.35
            }}>
              <div style={{ color: '#ffd23f', fontWeight: 'bold', fontSize: 11, letterSpacing: 0.5 }}>{storyUi.hud.title}</div>
              <div style={{ marginTop: 3 }}>{storyUi.hud.objective}</div>
              {(storyUi.hud.info || storyUi.hud.timer !== undefined) && (
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 5, fontWeight: 'bold', fontSize: 14 }}>
                  <span>{storyUi.hud.info}</span>
                  {storyUi.hud.timer !== undefined && (
                    <span style={{ color: storyUi.hud.timer <= 30 ? '#ff6b6b' : '#fff' }}>
                      ⏱ {Math.floor(storyUi.hud.timer / 60)}:{String(storyUi.hud.timer % 60).padStart(2, '0')}
                    </span>
                  )}
                </div>
              )}
              {storyUi.hud.meter && (
                <div style={{ marginTop: 6 }}>
                  <div style={{ fontSize: 10, fontWeight: 'bold', marginBottom: 2 }}>{storyUi.hud.meter.label} {Math.round(storyUi.hud.meter.value * 100)}%</div>
                  <div style={{ height: 10, background: 'rgba(255,255,255,0.15)', borderRadius: 5, overflow: 'hidden' }}>
                    <div style={{ width: `${storyUi.hud.meter.value * 100}%`, height: '100%', background: 'linear-gradient(90deg,#ffd23f,#4ade80)', transition: 'width 0.2s' }} />
                  </div>
                </div>
              )}
              {storyUi.hud.warn && <div style={{ marginTop: 5, color: '#ff6b6b', fontWeight: 'bold' }}>⚠️ {storyUi.hud.warn}</div>}
              <div onClick={() => storyRef.current && storyRef.current.quitMission()} style={{
                marginTop: 6, fontSize: 10, opacity: 0.7, cursor: 'pointer', textAlign: 'right', textDecoration: 'underline'
              }}>Quit mission</div>
            </div>
          )}

          {/* incoming phone call */}
          {storyUi.call && (
            <div data-ui style={{
              position: 'absolute', top: '18%', left: '50%', transform: 'translateX(-50%)', zIndex: 45,
              width: 240, background: 'linear-gradient(180deg,#1f2a40,#121a2a)', border: '2px solid rgba(255,255,255,0.3)',
              borderRadius: 22, padding: '14px 14px 12px', color: '#fff', textAlign: 'center', boxShadow: '0 8px 30px rgba(0,0,0,0.5)',
              animation: 'ssRing 0.5s ease-in-out infinite'
            }}>
              <style>{`@keyframes ssRing { 0%,100% { transform: translateX(-50%) rotate(0deg) } 25% { transform: translateX(-50%) rotate(-2deg) } 75% { transform: translateX(-50%) rotate(2deg) } }`}</style>
              <div style={{ fontSize: 34 }}>📱</div>
              <div style={{ fontSize: 18, fontWeight: 'bold' }}>{storyUi.call.from} is calling...</div>
              <div style={{ fontSize: 11, opacity: 0.7, marginBottom: 10 }}>{storyUi.call.sub}</div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
                <div onClick={() => storyRef.current && storyRef.current.answerCall()} style={{
                  flex: 1, padding: '10px 0', borderRadius: 14, background: '#22c55e', fontWeight: 'bold', cursor: 'pointer'
                }}>ANSWER</div>
                <div onClick={() => storyRef.current && storyRef.current.declineCall()} style={{
                  flex: 1, padding: '10px 0', borderRadius: 14, background: '#ef4444', fontWeight: 'bold', cursor: 'pointer'
                }}>LATER</div>
              </div>
            </div>
          )}

          {/* Nami phoning (nami.js) */}
          {namiUi.call && !storyUi.call && !storyUi.cut && (
            <div data-ui style={{
              position: 'absolute', top: '18%', left: '50%', transform: 'translateX(-50%)', zIndex: 45,
              width: 240, background: 'linear-gradient(180deg,#5a1f3d,#2a1020)', border: '2px solid rgba(255,111,145,0.7)',
              borderRadius: 22, padding: '14px 14px 12px', color: '#fff', textAlign: 'center', boxShadow: '0 8px 30px rgba(0,0,0,0.5)',
              animation: 'ssRing 0.5s ease-in-out infinite'
            }}>
              <style>{`@keyframes ssRing { 0%,100% { transform: translateX(-50%) rotate(0deg) } 25% { transform: translateX(-50%) rotate(-2deg) } 75% { transform: translateX(-50%) rotate(2deg) } }`}</style>
              <div style={{ fontSize: 34 }}>📱💕</div>
              <div style={{ fontSize: 18, fontWeight: 'bold' }}>{namiUi.call.from} is calling...</div>
              <div style={{ fontSize: 11, opacity: 0.8, marginBottom: 10 }}>{namiUi.call.sub}</div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
                <div onClick={() => namiRef.current && namiRef.current.answer()} style={{
                  flex: 1, padding: '10px 0', borderRadius: 14, background: '#22c55e', fontWeight: 'bold', cursor: 'pointer'
                }}>ANSWER</div>
                <div onClick={() => namiRef.current && namiRef.current.decline()} style={{
                  flex: 1, padding: '10px 0', borderRadius: 14, background: '#ef4444', fontWeight: 'bold', cursor: 'pointer'
                }}>LATER</div>
              </div>
            </div>
          )}
          {/* what Nami says */}
          {namiUi.chat && !storyUi.cut && (
            <div style={{
              position: 'absolute', top: 88, left: '50%', transform: 'translateX(-50%)', zIndex: 43, pointerEvents: 'none',
              maxWidth: 'min(86%, 380px)', background: 'rgba(42,16,32,0.88)', border: '2px solid rgba(255,111,145,0.75)',
              borderRadius: 16, padding: '7px 14px', color: '#fff', textAlign: 'center', fontSize: 14, boxShadow: '0 4px 16px rgba(0,0,0,0.4)'
            }}>
              <span style={{ color: '#ff8fab', fontWeight: 'bold', marginRight: 6 }}>NAMI</span>{namiUi.chat}
            </div>
          )}

          {/* mission failed */}
          {storyUi.result && (
            <div data-ui style={{
              position: 'absolute', top: '30%', left: '50%', transform: 'translateX(-50%)', zIndex: 45, width: 270,
              background: 'rgba(20,12,18,0.94)', border: '2px solid #ff6b6b', borderRadius: 16, padding: 16, color: '#fff', textAlign: 'center'
            }}>
              <div style={{ fontSize: 20, fontWeight: 'bold', color: '#ff6b6b', letterSpacing: 1 }}>{storyUi.result.title}</div>
              <div style={{ fontSize: 13, margin: '8px 0 12px', opacity: 0.9 }}>{storyUi.result.sub}</div>
              <div style={{ display: 'flex', gap: 10 }}>
                <div onClick={() => storyRef.current && storyRef.current.retry()} style={{
                  flex: 1, padding: '10px 0', borderRadius: 12, background: '#ffd23f', color: '#1a1020', fontWeight: 'bold', cursor: 'pointer'
                }}>RETRY</div>
                <div onClick={() => storyRef.current && storyRef.current.closeResult()} style={{
                  flex: 1, padding: '10px 0', borderRadius: 12, background: 'rgba(255,255,255,0.15)', fontWeight: 'bold', cursor: 'pointer'
                }}>QUIT</div>
              </div>
            </div>
          )}

          {/* mission complete / to be continued */}
          {storyUi.banner && (
            <div style={{
              position: 'absolute', top: '24%', left: '50%', transform: 'translateX(-50%)', zIndex: 44, pointerEvents: 'none',
              textAlign: 'center', width: 'min(90%, 420px)'
            }}>
              <div style={{
                display: 'inline-block', background: 'linear-gradient(90deg,#ffd23f,#ff9a3c)', color: '#1a1020', fontWeight: 900,
                fontSize: 20, padding: '10px 20px', borderRadius: 14, letterSpacing: 1, boxShadow: '0 6px 24px rgba(0,0,0,0.5)'
              }}>{storyUi.banner.title}</div>
              {storyUi.banner.sub && (
                <div style={{ marginTop: 8, color: '#fff', fontWeight: 'bold', fontSize: 14, textShadow: '0 2px 6px #000' }}>{storyUi.banner.sub}</div>
              )}
            </div>
          )}
          </div>

          {/* movie scene: letterbox bars + subtitles; tap to continue */}
          {storyUi.cut && (
            <div data-ui
              onClick={() => storyRef.current && storyRef.current.advance()}
              style={{ position: 'absolute', inset: 0, zIndex: 60, cursor: 'pointer', userSelect: 'none' }}>
              <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '11%', background: '#000' }} />
              <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '24%', background: 'linear-gradient(180deg, rgba(0,0,0,0) 0%, #000 35%)' }} />
              <div
                onClick={(e) => { e.stopPropagation(); storyRef.current && storyRef.current.skip(); }}
                style={{
                  position: 'absolute', top: 8, right: 12, color: '#fff', fontSize: 12, fontWeight: 'bold', padding: '5px 12px',
                  border: '1px solid rgba(255,255,255,0.5)', borderRadius: 14, cursor: 'pointer'
                }}>SKIP ⏭</div>
              <div style={{ position: 'absolute', left: '6%', right: '6%', bottom: '5%', color: '#fff', textAlign: 'center' }}>
                {storyUi.cut.who && (
                  <div style={{ color: storyUi.cut.who.includes('KAI') ? '#7dd3fc' : storyUi.cut.who === '???' ? '#c4b5fd' : '#ff6b6b', fontWeight: 'bold', fontSize: 13, letterSpacing: 1, marginBottom: 3 }}>
                    {storyUi.cut.who}
                  </div>
                )}
                <div style={{ fontSize: 17, fontWeight: storyUi.cut.who ? 'normal' : 'bold', lineHeight: 1.35, textShadow: '0 2px 4px #000', fontStyle: storyUi.cut.who ? 'normal' : 'italic' }}>
                  {storyUi.cut.text}
                </div>
                <div style={{ fontSize: 10, opacity: 0.55, marginTop: 6 }}>{isTouch ? 'Tap' : 'Click / Space'} to continue</div>
              </div>
            </div>
          )}

          {fatalError && (
            <div style={{
              position: 'absolute', left: 10, right: 10, top: 60, zIndex: 50,
              background: 'rgba(120,0,20,0.92)', color: '#fff', borderRadius: 10, padding: '10px 12px',
              fontSize: 11, lineHeight: 1.4, whiteSpace: 'pre-wrap', wordBreak: 'break-word', userSelect: 'text'
            }}>
              <b>Something went wrong:</b>{'\n'}{fatalError}
            </div>
          )}

          {!storyUi.cut && (
            <RatingBadges size={0.36} reasons={false} style={{ position: 'absolute', left: 6, bottom: 4, opacity: 0.8, zIndex: 2 }} />
          )}

          {message && (
            <div style={{
              position: 'absolute', top: '40%', left: '50%', transform: 'translate(-50%,-50%)',
              color: '#fff', background: 'rgba(0,0,0,0.5)', padding: '8px 20px', borderRadius: 20, fontSize: 14
            }}>
              {message}
            </div>
          )}
        </>
      )}

      {!started && (
        <div style={{
          position: 'absolute', inset: 0, background: 'rgba(5,8,20,0.95)', color: '#fff',
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: 20
        }}>
          <h1 style={{ fontSize: 32, marginBottom: 4, color: '#ffd23f', letterSpacing: 2 }}>SKYLINE SWINGER</h1>
          <p style={{ maxWidth: 340, opacity: 0.85, lineHeight: 1.6, fontSize: 14 }}>
            An original web-slinging hero soars through Meridian City. Drag left to move, drag right to look,
            hold WEB to swing between rooftops, tap JUMP mid-swing for a boosted release, collect glowing orbs,
            and FIGHT off patrolling Voltbots, armored Heavies, and sniping drone Flyers before they wear down
            your health.
          </p>
          <button
            onClick={startGame}
            style={{
              marginTop: 20, padding: '14px 36px', fontSize: 16, border: 'none', borderRadius: 30,
              background: '#ff3860', color: '#fff', cursor: 'pointer', fontWeight: 'bold'
            }}
          >
            Start Swinging
          </button>
          <RatingBadges size={1} style={{ marginTop: 22 }} />
          <details style={{ marginTop: 14, fontSize: 11, opacity: 0.75, maxWidth: 420, textAlign: 'center' }}>
            <summary style={{ cursor: 'pointer' }}>Credits</summary>
            <div style={{ marginTop: 6, lineHeight: 1.5 }}>
              City people: Microsoft Rocketbox avatars (© 2020 Microsoft, MIT licence).<br />
              Beach people: made with MakeHuman / MPFB (CC0). Swimwear (CC BY) by mindfront,
              elvs and punkduck, from the MakeHuman community asset packs.<br />
              Hero, characters and animations: Quaternius (CC0). Cars: Kenney (CC0).
            </div>
          </details>
        </div>
      )}
    </div>
  );
}
