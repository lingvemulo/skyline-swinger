// Nami, the hero's girlfriend (Max's idea). She hangs out under her pink
// umbrella at the beach; walk up to her and she comes along with you, running
// after you on the street, waving and cheering when you beat Voltbots. When
// she's at home she phones you now and then to come and visit (💕 on the map).
//
// createNami(THREE, scene, api)
// api: { hero, heroModel() -> the realistic hero model (for the kiss), makeRealPerson, peopleReady, pushOutOfBuildings(pos, r, feetY),
//        playTone(opts), showMsg(text, ms), onUi({ call, chat }),
//        heroState() -> { inside, driving, onGround, story, storyRinging, cutscene } }

const HOME = { x: 14, z: -296 };          // on the sand, just off the road down to the beach
const LOOK = {
  sex: 'female', skin: '#e0b48f', hair: 'long', hairColour: '#1a1410', scale: 1.22, slim: 0.6, idle: 'Idle_Loop',
  outfit: { mode: 'clothes', top: '#ff6f91', sleeve: 'skin', legs: '#3f5f8f', shoes: '#f2f2f2' },
};
const CALLS = [
  ["Hi! It's Nami! 💕 I miss you!", 'Come and see me at the beach! Follow the 💕 on the map 🏖️'],
  ["Hey you! Are you saving the city again? You're the best! 😊", "Come to the beach when you're done, I'll be under my pink umbrella 💕"],
  ['Guess what? I got us ice creams! 🍦', 'Hurry to the beach before they melt! 💕'],
  ["I saw you on the news! You're so brave! 🦸", 'Come and visit me at the beach! 💕'],
];
const CHATTER = ['This is so fun! 😄', 'You\'re the best hero in the whole city! 💕', 'Where are we going next?', 'I love this city! 🏙️'];
const CHEERS = ['YAY! You did it! 🎉', 'Woohoo! Go go go! 💕', 'That was AMAZING! ⭐', 'Nobody beats my hero! 💪'];

export function createNami(THREE, scene, api) {
  const hero = api.hero;
  let person = null;           // the realistic body (made once people have loaded)
  let mode = 'home';           // 'home' | 'follow'
  let call = null;             // ringing: { t, beep }
  let callT = -45;             // first call ~45 s into the game
  let chat = null;             // { lines, i, t }
  let chatterT = 0, cheerT = 0, waveT = 0, farT = 0, heartT = 0;
  let kiss = null;              // { t, lean } while Carl and Nami kiss
  let kissCd = 0;
  let canJoin = true;          // false just after she said bye, until you've walked away from her
  const pos = new THREE.Vector3(HOME.x, 0, HOME.z);

  // her pink umbrella + towel, so the spot is easy to find
  const spot = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 3, 6), new THREE.MeshStandardMaterial({ color: 0xffffff }));
  pole.position.set(0, 1.5, 0);
  const top = new THREE.Mesh(new THREE.ConeGeometry(2.2, 0.8, 14, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xff6f91, roughness: 0.7, side: THREE.DoubleSide }));
  top.position.set(0, 3, 0); top.castShadow = true;
  const towel = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.03, 2.2), new THREE.MeshStandardMaterial({ color: 0xffc2d4 }));
  towel.position.set(1.3, 0.03, 0.5);
  spot.add(pole, top, towel);
  spot.position.set(HOME.x - 1.6, 0, HOME.z - 1.2);
  scene.add(spot);

  // little floating hearts
  const heartTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'); g.font = '52px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('💕', 32, 36);
    return new THREE.CanvasTexture(c);
  })();
  const hearts = [];
  function puffHeart() {
    if (!person) return;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: heartTex, transparent: true, depthWrite: false }));
    s.position.copy(person.group.position).add(new THREE.Vector3((Math.random() - 0.5) * 0.6, 2.7, (Math.random() - 0.5) * 0.6));
    s.scale.setScalar(0.6);
    scene.add(s);
    hearts.push({ s, t: 0 });
  }

  const ui = { call: null, chat: null };
  const setUi = (p) => { Object.assign(ui, p); api.onUi({ ...ui }); };
  function say(lines, hold = 3.2) {
    chat = { lines: Array.isArray(lines) ? lines : [lines], i: 0, t: 0, hold };
    setUi({ chat: chat.lines[0] });
  }
  const pick = (a) => a[Math.floor(Math.random() * a.length)];

  function ensurePerson() {
    if (person || !api.peopleReady()) return;
    person = api.makeRealPerson(LOOK);
    if (!person) return;
    person.group.position.copy(pos);
    person.group.rotation.order = 'YXZ'; // so leaning forward (x) happens after turning (y)
    person.group.rotation.y = 0; // facing the city
    scene.add(person.group);
  }

  function ring() {
    call = { t: 0, beep: 0 };
    setUi({ call: { from: 'NAMI', sub: 'Your girlfriend 💕' } });
  }
  function endCall() { call = null; setUi({ call: null }); }

  function startFollowing() {
    mode = 'follow';
    farT = 0; chatterT = 0;
    say(['Hi!! 💕 I missed you!', "Let's hang out! I'll come with you 😊"]);
    api.playTone({ freq: 660, freqEnd: 880, duration: 0.15, type: 'triangle', gain: 0.1 });
    api.playTone({ freq: 880, freqEnd: 1170, duration: 0.2, type: 'triangle', gain: 0.1, delay: 0.15 });
    for (let i = 0; i < 4; i++) setTimeout(puffHeart, i * 150);
  }
  function goHome(quiet) {
    if (mode !== 'follow') return;
    mode = 'home';
    canJoin = false;
    callT = -90;
    if (!quiet) say('Bye! 💕 See you at the beach! 🏖️');
    // she heads home while you're not looking
    setTimeout(() => { pos.set(HOME.x, 0, HOME.z); if (person) { person.group.position.copy(pos); person.group.rotation.y = 0; } }, quiet ? 0 : 2500);
  }

  // a spot on the street just behind the hero
  const _behind = new THREE.Vector3();
  function behindHero(dist) {
    const v = new THREE.Vector3(Math.sin(hero.rotation.y), 0, Math.cos(hero.rotation.y));
    _behind.set(hero.position.x - v.x * dist, 0, hero.position.z - v.z * dist);
    api.pushOutOfBuildings(_behind, 0.5, 0);
    return _behind;
  }

  // ----- kiss: face each other, lean in, mwah + hearts, lean back -----
  const KISS_T = 2.4, KISS_LEAN = 0.12, KISS_TOES = 0.55; // foot tilt for tiptoes (radians)
  const KISS_LIPS = 0.27;   // head-bone to head-bone distance when their lips touch (faces ~0.13-0.15 deep)
  const _hp = new THREE.Vector3(), _np = new THREE.Vector3(), _ax = new THREE.Vector3(), _fw = new THREE.Vector3();
  const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion();
  // tip a bone forward/down (angle > 0) or back/up (angle < 0) about the body's own sideways axis
  function nod(bone, yaw, angle) {
    if (!bone || !angle) return;
    _fw.set(Math.sin(yaw), 0, Math.cos(yaw));
    _ax.set(0, 1, 0).cross(_fw).normalize();
    _q1.setFromAxisAngle(_ax, angle);
    bone.getWorldQuaternion(_q2).premultiply(_q1);
    bone.parent.getWorldQuaternion(_q3).invert();
    bone.quaternion.copy(_q3.multiply(_q2));
    bone.updateMatrixWorld(true);
  }
  function canKissNow(st) {
    if (mode !== 'follow' || kiss || kissCd > 0 || !person || !person.group.visible) return false;
    if (st.driving || !st.onGround || hero.position.y > 3.5) return false;
    return Math.hypot(hero.position.x - pos.x, hero.position.z - pos.z) < 3.2;
  }
  function startKiss() {
    if (!canKissNow(api.heroState())) return false;
    // Carl turns to her, she steps up close
    const ang = Math.atan2(pos.x - hero.position.x, pos.z - hero.position.z);
    kiss = { t: 0, mwah: false, ang, gap: 0.85, bend: 0.1, tip: null };
    hero.rotation.set(0, ang, 0);
    pos.set(hero.position.x + Math.sin(ang) * kiss.gap, 0, hero.position.z + Math.cos(ang) * kiss.gap);
    person.group.rotation.y = ang + Math.PI;
    say('😊💕', 2);
    return true;
  }
  // runs after both bodies have been animated this frame: lean in, she goes up on
  // tiptoe and looks up, he looks down, and she steps in until their lips meet
  function updateKiss(dt) {
    kiss.t += dt;
    const k = kiss.t, g = person.group;
    const lean = k < 0.25 ? 0 : k < 0.75 ? (k - 0.25) / 0.5 : k < 1.75 ? 1 : k < 2.15 ? 1 - (k - 1.75) / 0.4 : 0;
    const e = lean * lean * (3 - 2 * lean);
    hero.rotation.x = e * KISS_LEAN;
    g.rotation.x = e * KISS_LEAN;
    const heroModel = api.heroModel && api.heroModel();
    const hHead = heroModel && heroModel.getObjectByName('Head');
    const nHead = person.model.getObjectByName('Head');
    // real tiptoes: feet tip down onto the balls of her feet and she rises
    // only by as much as that lifts her ankles (toes stay on the ground)
    const footL = person.model.getObjectByName('foot_l'), footR = person.model.getObjectByName('foot_r');
    if (kiss.tip === null) {
      const ball = person.model.getObjectByName('ball_l');
      let len = 0.15;
      if (footL && ball) len = footL.getWorldPosition(_hp).distanceTo(ball.getWorldPosition(_np));
      kiss.tip = Math.min(0.09, len * Math.sin(KISS_TOES) * 0.9);
    }
    hero.updateMatrixWorld(true);
    g.position.set(pos.x, kiss.tip * e, pos.z);
    g.updateMatrixWorld(true);
    if (hHead && nHead && e > 0) {
      nod(footL, kiss.ang + Math.PI, e * KISS_TOES);
      nod(footR, kiss.ang + Math.PI, e * KISS_TOES);
      // toes bend back so they lie flat on the ground
      nod(person.model.getObjectByName('ball_l'), kiss.ang + Math.PI, -e * KISS_TOES);
      nod(person.model.getObjectByName('ball_r'), kiss.ang + Math.PI, -e * KISS_TOES);
      // Carl bends down to her (as much as he needs to), she looks up at him
      nod(heroModel.getObjectByName('spine_03'), kiss.ang, e * kiss.bend);
      nod(heroModel.getObjectByName('neck_01'), kiss.ang, e * 0.2);
      nod(hHead, kiss.ang, e * 0.14);
      nod(person.model.getObjectByName('neck_01'), kiss.ang + Math.PI, -e * 0.12);
      nod(nHead, kiss.ang + Math.PI, -e * 0.22);
      hHead.getWorldPosition(_hp);
      nHead.getWorldPosition(_np);
      // his head (a bit higher, he's looking down at her) vs hers
      const dy = _hp.y - _np.y - 0.05;
      kiss.bend = Math.max(0, Math.min(0.5, kiss.bend + dy * 0.6 * e));
      // step in / out so the faces just touch
      const flat = Math.hypot(_hp.x - _np.x, _hp.z - _np.z);
      kiss.gap = Math.max(0.35, Math.min(0.9, kiss.gap - (flat - KISS_LIPS) * 0.5 * e));
      pos.set(hero.position.x + Math.sin(kiss.ang) * kiss.gap, 0, hero.position.z + Math.cos(kiss.ang) * kiss.gap);
      g.position.set(pos.x, kiss.tip * e, pos.z);
    }
    if (!kiss.mwah && k > 0.95) {
      kiss.mwah = true;
      api.playTone({ freq: 1400, freqEnd: 700, duration: 0.12, type: 'sine', gain: 0.12 });
      api.playTone({ freq: 880, freqEnd: 1320, duration: 0.3, type: 'triangle', gain: 0.08, delay: 0.25 });
      for (let i = 0; i < 7; i++) setTimeout(puffHeart, i * 110);
    }
    if (k >= KISS_T) {
      hero.rotation.x = 0;
      g.rotation.x = 0;
      g.position.y = 0;
      kiss = null;
      kissCd = 2;
      say(pick(['Hehe! 😊💕', "You're the best! 💕", 'Love you, hero! 💕', '*blushes* 😊']), 2.6);
    }
  }

  function update(dt, t) {
    ensurePerson();
    kissCd = Math.max(0, kissCd - dt);
    // other people may have bumped her (App.jsx separateBodies): carry on from there
    if (person && mode === 'follow' && !kiss) { pos.x = person.group.position.x; pos.z = person.group.position.z; }
    const st = api.heroState();
    const hidden = st.inside || st.story || st.cutscene;

    // ----- chat bubble -----
    if (chat) {
      chat.t += dt;
      if (chat.t > chat.hold) {
        chat.i++; chat.t = 0;
        if (chat.i >= chat.lines.length) { chat = null; setUi({ chat: null }); }
        else setUi({ chat: chat.lines[chat.i] });
      }
    }
    // ----- hearts -----
    for (let i = hearts.length - 1; i >= 0; i--) {
      const h = hearts[i]; h.t += dt;
      h.s.position.y += dt * 0.9;
      h.s.material.opacity = Math.max(0, 1 - h.t / 1.4);
      if (h.t > 1.4) { scene.remove(h.s); h.s.material.dispose(); hearts.splice(i, 1); }
    }

    // ----- phone calls (only while she's at home) -----
    if (call) {
      call.t += dt; call.beep -= dt;
      if (call.beep <= 0) {
        call.beep = 1.4;
        api.playTone({ freq: 990, duration: 0.1, type: 'sine', gain: 0.09 });
        api.playTone({ freq: 1320, duration: 0.14, type: 'sine', gain: 0.09, delay: 0.13 });
      }
      if (call.t > 15 || st.story || st.cutscene || st.storyRinging || mode === 'follow') {
        const missed = call.t > 15;
        endCall();
        callT = -60;
        if (missed) api.showMsg('Missed call from Nami 💕', 2200);
      }
    } else if (mode === 'home' && !st.story && !st.cutscene && !st.storyRinging) {
      callT += dt;
      const farAway = Math.hypot(hero.position.x - HOME.x, hero.position.z - HOME.z) > 80;
      if (callT > 120 && farAway) { callT = 0; ring(); }
    }

    if (!person) return;
    const g = person.group;
    if (Math.hypot(hero.position.x - pos.x, hero.position.z - pos.z) > 12) canJoin = true;
    g.visible = !hidden && (mode === 'follow' || Math.hypot(hero.position.x - pos.x, hero.position.z - pos.z) < 220);
    if (!g.visible) {
      return;
    }

    const dx = hero.position.x - pos.x, dz = hero.position.z - pos.z;
    const flat = Math.hypot(dx, dz);
    const heroOnStreet = hero.position.y < 3.5;
    let clip = 'Idle_Loop', speed = 0;
    person.wave += ((waveT > 0 ? 1 : 0) - person.wave) * Math.min(1, dt * 6);
    person.armsUp += ((cheerT > 0 ? 1 : 0) - person.armsUp) * Math.min(1, dt * 6);
    waveT = Math.max(0, waveT - dt);
    cheerT = Math.max(0, cheerT - dt);

    if (kiss) {
      if (hidden) { hero.rotation.x = 0; g.rotation.x = 0; kiss = null; }
      else {
        person.play('Idle_Loop');
        person.update(dt);
        updateKiss(dt);
        return;
      }
    }
    if (mode === 'home') {
      // waves when you come close, comes along when you walk right up to her
      if (flat < 25) {
        g.rotation.y = Math.atan2(dx, dz);
        if (flat > 4 && canJoin) waveT = 0.3;
        if (flat < 4 && canJoin && heroOnStreet && !st.driving) startFollowing();
      }
    } else {
      // ----- following -----
      const target = behindHero(2.6);
      // left far behind (you swung or drove off): she doesn't chase you
      // across the city, she goes back to the beach (Max found the
      // catching-up creepy). Walk back up to her there to hang out again.
      if (flat > 45) farT += dt; else farT = Math.max(0, farT - dt * 2);
      if (farT > 3) {
        farT = 0;
        goHome(true);
        api.showMsg('Nami went back to the beach 🏖️💕', 2600);
        person.play('Idle_Loop');
        person.update(dt);
        return;
      } else if (!st.driving) {
        const tx = target.x - pos.x, tz = target.z - pos.z, d = Math.hypot(tx, tz);
        if (d > 0.6) {
          speed = d > 8 ? 9 : d > 3 ? 5 : 2.2;
          const step = Math.min(d, speed * dt);
          pos.x += tx / d * step; pos.z += tz / d * step;
          api.pushOutOfBuildings(pos, 0.45, 0);
          g.rotation.y = Math.atan2(tx, tz);
          clip = speed > 6 ? 'Sprint_Loop' : speed > 3 ? 'Jog_Fwd_Loop' : 'Walk_Loop';
        } else {
          g.rotation.y = Math.atan2(dx, dz);
        }
        // you're up on a roof or swinging: she waves up at you
        if (!heroOnStreet && flat < 30 && d < 2) waveT = 0.3;
      }
      chatterT += dt;
      if (chatterT > 45 && !chat) { chatterT = 0; say(pick(CHATTER), 3); }
      heartT -= dt;
      if (heartT <= 0 && speed === 0) { heartT = 4 + Math.random() * 4; puffHeart(); }
    }
    if (cheerT > 0) clip = 'Idle_Loop';
    pos.y = 0;
    g.position.copy(pos);
    person.play(clip, { speed: clip === 'Sprint_Loop' ? 1.1 : 1 });
    person.update(dt);
  }

  return {
    update,
    get following() { return mode === 'follow'; },
    get kissing() { return !!kiss; },
    canKiss() { return canKissNow(api.heroState()); },
    kiss: startKiss,
    get person() { return person; },
    get markers() { return mode === 'home' ? [{ x: HOME.x, z: HOME.z, icon: '💕' }] : []; },
    answer() {
      if (!call) return;
      endCall();
      say(pick(CALLS), 3.6);
    },
    decline() {
      if (!call) return;
      endCall();
      callT = -60;
      say('Okay! Call you later! 💕', 2.4);
    },
    // Carl got muddy / showered (App.jsx updateDirt)
    remark(kind) {
      if (mode !== 'follow' || !person || !person.group.visible) return;
      if (kind === 'muddy') say(pick(["Eww, you're all muddy! 😆 Go and have a shower at the beach! 🚿", 'Haha, you look like a mud monster! 😂']), 3);
      else if (kind === 'clean') say(pick(["Ooh, all clean and shiny! 😊✨", 'Much better! 😄💕']), 2.6);
    },
    // a Voltbot was beaten somewhere
    enemyDefeated(at) {
      if (mode !== 'follow' || !person || !person.group.visible) return;
      if (at.distanceTo(person.group.position) > 40) return;
      cheerT = 1.6;
      puffHeart(); setTimeout(puffHeart, 200);
      if (!chat || Math.random() < 0.5) say(pick(CHEERS), 2.4);
    },
    // the 💕 NAMI button
    button() {
      if (mode === 'follow') goHome(false);
      else say('Nami is at the beach 🏖️ Follow the 💕 on the map and walk up to her!', 3.4);
    },
    goHome, startFollowing, ring, // for the ?debug test hook
  };
}
