// Sunshine City sky: golden-afternoon gradient, big fluffy clouds, a low sun
// over the sea, sun glare, and a reflection map of that sky for shiny things.
// The clouds are painted once on the graphics chip at start-up and then only
// looked up, so the sky stays cheap to draw every frame.

export const SUN_DIR = [0.42, 0.55, -0.72]; // towards the sun (the sea is at -z)
export const WATER = 0x1f86a6;              // colour you see far away under the sea
export const HAZE = 0xe9d2b8;               // horizon + fog colour

const NOISE = /* glsl */`
  float hash(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
      mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) {
    float a = 0.5, s = 0.0;
    for (int i = 0; i < 6; i++) { s += a * noise(p); p = p * 2.07 + 11.3; a *= 0.5; }
    return s;
  }`;

function bakeClouds(THREE, renderer, sunDir) {
  const rt = new THREE.WebGLRenderTarget(2048, 512, { depthBuffer: false });
  rt.texture.wrapS = THREE.RepeatWrapping;
  const mat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    uniforms: { sunDir: { value: sunDir } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `
      varying vec2 vUv; uniform vec3 sunDir;
      ${NOISE}
      float lumps(vec3 q) {
        float s = 0.0, a = 0.5;
        for (int i = 0; i < 5; i++) { s += a * (1.0 - abs(noise(q) * 2.0 - 1.0)); q = q * 2.03 + 7.7; a *= 0.48; }
        return s;
      }
      float dens(vec3 d) {
        vec3 p = vec3(d.x, d.y * 2.0, d.z) * 2.6 + 4.7;
        float big = noise(p * 1.15 + 20.0);             // where the clouds are
        // round cauliflower lumps: upside-down folds of noise, big to small
        float puff = lumps(p * 2.1);
        float v = big * 0.85 + puff * 0.42;
        v -= smoothstep(0.6, 1.0, d.y) * 0.10;          // clearer overhead
        return smoothstep(0.70, 0.80, v) * (0.55 + 0.45 * smoothstep(0.78, 1.0, v));
      }
      void main() {
        float phi = vUv.x * 6.2831853, th = (1.0 - vUv.y) * 1.5707963;
        vec3 d = vec3(-cos(phi) * sin(th), cos(th), sin(phi) * sin(th));
        float a = dens(d) * smoothstep(0.02, 0.12, d.y);
        // light: how much cloud lies between here and the sun / the open sky above
        vec3 toSun = normalize(sunDir - d * dot(sunDir, d) + vec3(0.0, 0.35, 0.0));
        float block = dens(normalize(d + toSun * 0.03)) * 0.5 + dens(normalize(d + toSun * 0.075)) * 0.5;
        vec3 q = vec3(d.x, d.y * 2.0, d.z) * 9.0;
        float relief = lumps(q) - lumps(q + toSun * 0.35); // sunny side / shady side of each lump
        float light = clamp(0.92 - 0.42 * block + relief * 0.9, 0.0, 1.0);
        gl_FragColor = vec4(light, light, light, smoothstep(0.0, 0.55, a));
      }`,
  });
  const scene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  scene.add(quad);
  renderer.setRenderTarget(rt);
  renderer.render(scene, new THREE.Camera());
  renderer.setRenderTarget(null);
  quad.geometry.dispose(); mat.dispose();
  return rt.texture;
}

function glareTexture(THREE) {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.globalCompositeOperation = 'lighter';
  const halo = g.createRadialGradient(256, 256, 0, 256, 256, 256);
  halo.addColorStop(0, 'rgba(255,236,196,0.75)');
  halo.addColorStop(0.12, 'rgba(255,214,150,0.32)');
  halo.addColorStop(0.45, 'rgba(255,186,110,0.08)');
  halo.addColorStop(1, 'rgba(255,170,90,0)');
  g.fillStyle = halo; g.fillRect(0, 0, 512, 512);
  // thin light streaks
  const rays = [[0.2, 250, 5], [0.95, 170, 4], [1.62, 235, 5], [2.4, 160, 4], [2.85, 200, 3]];
  for (const [ang, len, wide] of rays) {
    g.save(); g.translate(256, 256); g.rotate(ang);
    const l = g.createLinearGradient(-len, 0, len, 0);
    l.addColorStop(0, 'rgba(255,220,160,0)'); l.addColorStop(0.5, 'rgba(255,235,200,0.5)'); l.addColorStop(1, 'rgba(255,220,160,0)');
    g.fillStyle = l;
    g.beginPath(); g.moveTo(-len, 0); g.lineTo(0, -wide); g.lineTo(len, 0); g.lineTo(0, wide); g.fill();
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createSky(THREE, scene, renderer) {
  const sunDir = new THREE.Vector3(...SUN_DIR).normalize();
  const uniforms = {
    sunDir: { value: sunDir },
    clouds: { value: bakeClouds(THREE, renderer, sunDir) },
    drift: { value: 0 },
    haze: { value: new THREE.Color(HAZE) },
    under: { value: 0 }, waterCol: { value: new THREE.Color().setHex(WATER, THREE.LinearSRGBColorSpace) }, // 1 while the camera is under the sea
    ground: { value: 0 }, // 1 while making the reflection map (street colour below the horizon)
  };
  const mat = new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vDir; varying vec2 vUv; void main() { vDir = position; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      varying vec3 vDir; varying vec2 vUv;
      uniform vec3 sunDir, haze, waterCol; uniform float under; uniform sampler2D clouds; uniform float drift, ground;
      void main() {
        vec3 d = normalize(vDir);
        float h = max(d.y, 0.0), s = max(dot(d, sunDir), 0.0);
        vec3 col = mix(vec3(0.17, 0.46, 0.92), vec3(0.035, 0.16, 0.58), smoothstep(0.1, 0.75, h));
        col = mix(haze, col, smoothstep(0.0, 0.26, h));
        col += vec3(1.0, 0.50, 0.16) * pow(s, 5.0) * 0.30 * (1.0 - h * 0.6);
        col += vec3(1.0, 0.78, 0.45) * pow(s, 60.0) * 0.7;
        float disc = smoothstep(0.9988, 0.9994, s);
        col += vec3(14.0, 11.0, 7.0) * mix(disc, pow(s, 700.0) * 1.6, ground);
        if (d.y > 0.0) {
          vec4 c = texture2D(clouds, vec2(vUv.x + drift, (vUv.y - 0.5) * 2.0));
          vec3 lit = mix(vec3(0.62, 0.62, 0.74), vec3(1.7, 1.52, 1.30), smoothstep(0.22, 0.75, c.r));
          lit += vec3(1.0, 0.7, 0.4) * pow(s, 8.0) * 0.5;
          lit = mix(haze, lit, smoothstep(0.02, 0.22, h)); // far clouds sink into the haze
          col = mix(col, lit, c.a * 0.95);
        }
        if (ground > 0.5) col = mix(col, vec3(0.46, 0.40, 0.35), smoothstep(0.0, -0.08, d.y));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        if (under > 0.5) gl_FragColor.rgb = waterCol; // exactly the fog colour (fog isn't tone mapped)
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(480, 48, 32), mat);
  dome.frustumCulled = false;
  dome.renderOrder = -10;

  // what windows, cars and the sea reflect
  let envTex = null;
  try {
    const envScene = new THREE.Scene();
    envScene.add(dome);
    uniforms.ground.value = 1;
    const pmrem = new THREE.PMREMGenerator(renderer);
    envTex = pmrem.fromScene(envScene, 0, 1, 1000).texture;
    pmrem.dispose();
  } catch (e) { /* no reflections on very old devices */ }
  uniforms.ground.value = 0;
  scene.add(dome);

  const glare = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glareTexture(THREE), transparent: true, depthTest: false, depthWrite: false, fog: false,
    blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0,
  }));
  glare.scale.set(330, 330, 1);
  glare.renderOrder = 50;
  scene.add(glare);

  const view = new THREE.Vector3(), inv = new THREE.Vector3(1 / sunDir.x, 1 / sunDir.y, 1 / sunDir.z);
  // is any building between the camera and the sun?
  function sunBlocked(p, lists) {
    for (const list of lists) for (const b of list) {
      const g = b.geometry.parameters, c = b.position;
      let t0 = 0, t1 = 1e9;
      for (const [o, ctr, half, i] of [[p.x, c.x, g.width / 2, inv.x], [p.y, c.y, g.height / 2, inv.y], [p.z, c.z, g.depth / 2, inv.z]]) {
        const a = (ctr - half - o) * i, z = (ctr + half - o) * i;
        t0 = Math.max(t0, Math.min(a, z)); t1 = Math.min(t1, Math.max(a, z));
      }
      if (t1 > t0) return true;
    }
    return false;
  }
  let tick = 0, target = 0;
  function update(dt, camera, solids, indoors) {
    uniforms.drift.value = (uniforms.drift.value + dt * 0.0005) % 1;
    dome.position.set(camera.position.x, 0, camera.position.z);
    glare.position.copy(camera.position).addScaledVector(sunDir, 400);
    camera.getWorldDirection(view);
    const facing = view.dot(sunDir);
    if (tick++ % 5 === 0) target = indoors || facing < 0.2 || sunBlocked(camera.position, solids) ? 0 : 1;
    const want = target * Math.min(1, Math.max(0, (facing - 0.3) * 1.6));
    glare.material.opacity += (want - glare.material.opacity) * Math.min(1, dt * 9);
    glare.visible = glare.material.opacity > 0.01;
  }

  // The sun's shadow box follows the hero in whole shadow-pixel steps, so
  // shadow edges don't shimmer while he moves.
  const right = new THREE.Vector3(0, 1, 0).cross(sunDir).normalize();
  const up = sunDir.clone().cross(right);
  const at = new THREE.Vector3();
  function aimSun(sun, p) {
    const cam = sun.shadow.camera, texel = (cam.right - cam.left) / sun.shadow.mapSize.width;
    const a = Math.round(p.dot(right) / texel) * texel, b = Math.round(p.dot(up) / texel) * texel;
    at.set(0, 0, 0).addScaledVector(right, a).addScaledVector(up, b).addScaledVector(sunDir, p.dot(sunDir));
    sun.target.position.copy(at);
    sun.position.copy(at).addScaledVector(sunDir, 190);
    sun.target.updateMatrixWorld();
  }
  return { sunDir, envTex, update, aimSun, uniforms, glare };
}

// Film-style contrast with richer colour, done inside each material's own
// shader so it costs no extra drawing pass.
export function useRichColours(THREE, renderer, saturation = 1.2) {
  const chunk = THREE.ShaderChunk;
  chunk.tonemapping_pars_fragment = chunk.tonemapping_pars_fragment.replace(
    /vec3 CustomToneMapping\( vec3 color \) \{[^}]*\}/,
    `vec3 CustomToneMapping( vec3 color ) {
      color = ACESFilmicToneMapping( color );
      float l = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
      return clamp( mix( vec3( l ), color, ${saturation.toFixed(2)} ), 0.0, 1.0 );
    }`
  );
  renderer.toneMapping = THREE.CustomToneMapping;
}
