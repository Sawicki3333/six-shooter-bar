'use strict';
// Scena 3D: bar, stół z planszą, postacie (ludzie i zwierzaki), pionki, kostka, gesty, szlug, scenki bicia.
const Bar = (() => {
  const { Node, Renderer, mat, hex, box, sphere, lathe, tube, cyl, torus, plane, quad, raySphere, bake } = GL3;
  const TOP = 0.782, BOARD_W = 1.15, CS = BOARD_W / 16.2, D_SEAT = 1.0;
  const SEATS = [
    { p: [0, 0, D_SEAT], ry: Math.PI, dir: [0, 1] }, { p: [-D_SEAT, 0, 0], ry: -Math.PI / 2, dir: [-1, 0] },
    { p: [0, 0, -D_SEAT], ry: 0, dir: [0, -1] }, { p: [D_SEAT, 0, 0], ry: Math.PI / 2, dir: [1, 0] }];
  // uwaga: postać patrzy w swoje +z; dla miejsca o kierunku dir (od środka) patrzy na -dir
  SEATS.forEach(s => { s.ry = Math.atan2(-s.dir[0], -s.dir[1]); });
  const CORNER_SEAT = [1, 2, 3, 0];
  const BANANA_PATH = () => { const path = [], radii = [], n = 20;
    for (let i = 0; i <= n; i++) { const u = i / n, y = -.07 + u * .86, w = 2 * u - 1; path.push([0, y, .17 * w * w - .07]); radii.push(.015 + .12 * Math.pow(Math.sin(Math.PI * u), .55)); }
    return { path, radii }; };
  let gfxHigh = true; const blobs = [];
  function applyGfx() { if (!R) return; R.gfx = gfxHigh;
    R.env.lights[3] = gfxHigh ? { pos: [0, 2.5, -4.3], col: [1.1, .25, .85], range: 3.6 } : { pos: [0, -50, 0], col: [0, 0, 0], range: .01 };
    R.env.lights[4] = gfxHigh ? { pos: [4.3, 2.0, 1.7], col: [.3, .95, .2], range: 2.8 } : { pos: [0, -50, 0], col: [0, 0, 0], range: .01 };
    blobs.forEach(b => b.visible = gfxHigh); if (glowNodes) glowNodes.forEach(g => g.visible = gfxHigh); }
  function setGfx(on) { gfxHigh = !!on; applyGfx(); }
  let glowNodes = null, blobTex = null, glowSpecs = null;
  function blob(parent, p, sx, sz, a) { blobTex = blobTex || canvasTex(64, 64, (g, w, h) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(.55, 'rgba(0,0,0,.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); });
    const n = mesh(GEO.flat, M('#ffffff', { map: blobTex, transparent: true, alpha: a || .55, spec: 0, unlit: true }), p, null, [sx, 1, sz]); n.visible = gfxHigh; parent.add(n); blobs.push(n); return n; }
  let cinema = false, cineCam = null, cineP = null;
  let tableNodes = null, edgeNote = null, liveScene = null, tableRig = null;
  const NOTE_COLOR = 2;
  // blat z wycięciem (półokrągłe miejsce na brzuch) przy miejscach dużych postaci
  function buildTableTop(notch) {
    const T = tableNodes; if (!T) return; const key = [...notch].sort().join(','); if (T.key === key) return; T.key = key;
    T.list.forEach(n => T.tbl.remove(n)); T.list = [];
    const add = (cx, cz, sx, sz) => { const a = mesh(GEO.box, T.topM, [cx, TOP - .03, cz], null, [sx, .06, sz]), b = mesh(GEO.box, T.trimM, [cx, TOP - .03, cz], null, [sx + .02, .015, sz + .02]); T.tbl.add(a); T.tbl.add(b); T.list.push(a, b); };
    add(0, 0, 1.26, 1.26);
    SEATS.forEach((st, i) => { const alongX = st.dir[0] === 0, half = alongX ? .83 : .63, c = .73;
      const segs = notch.has(i) ? [[-half, -.25], [.25, half]] : [[-half, half]];
      segs.forEach(([a, b]) => { const m = (a + b) / 2, w = b - a; if (alongX) add(m, st.dir[1] * c, w, .2); else add(st.dir[0] * c, m, .2, w); }); });
  }
  const FINGERS_X = [-0.027, -0.009, 0.009, 0.027];
  const SPECIES = { human: 1, cow: 1.05, bull: 1.18, penguin: .72, fox: .86, mosquito: .62, raven: .82, crow: .8, cat: .78, banana: .9, frog: .7, dog: 1.08, pig: .98, genie: 1.05 };
  const BUILD = { normal: 1, big: 1.13, small: .9, giant: 1.3, tall: 1.22 };
  const LEG = { thigh: .42, shin: .42, foot: .03 };
  const STAND_H = LEG.thigh + LEG.shin + LEG.foot;
  const EYE_Y = 1.23; // wysokość oczu w widoku z pierwszej osoby (taka sama dla każdej postaci)

  let R, scene, labelsEl, cb, H;
  let boardMat, pawns = {}, chars = {}, dice, previewCh = null;
  let S = null, myId = null, rot = -1, phase = null;
  let camYaw = 0, camPitch = -0.4, lookSentAt = 0, lookDirty = false, camJerk = 0, camJerkDir = 1;
  let movable = [], movableColor = null, numBadges = [], locked = false, hoverPawn = null;
  let kickM = null, kickTex = null, kickBlur = null, uidC = 0, diceRing = null, diceLabel = null, diceShownAt = 0, zoom = 1, fovPunch = 0;
  let inScene = 0, neonDice = null, mode = 'menu', camTrans = null, specYaw = Math.PI * .8, keys = {}, posSentAt = 0, posDirty = false;
  const tweens = [], parts = [];
  let fpsT = 0, fpsN = 0, fps = 60, lastT = 0, slow = 0;

  // ------------------------------------------------------------ narzędzia
  function tween(dur, fn, ease) { return new Promise(res => tweens.push({ t0: performance.now(), dur, fn, res, ease: ease || (k => k) })); }
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const easeOut = k => 1 - Math.pow(1 - k, 3), easeInOut = k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  const lerp = (a, b, k) => a + (b - a) * k, L3 = (a, b, k) => a.map((v, i) => lerp(v, b[i], k));
  function canvasTex(w, h, draw, opts) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = R.texture(c, opts); if (t && typeof t === 'object') t.__src = c; return t; }
  function scaleUV(g, su, sv) { for (let i = 0; i < g.uv.length; i += 2) { g.uv[i] *= su; g.uv[i + 1] *= sv; } return g; }
  function M(color, o) { return mat(Object.assign({ color: typeof color === 'string' ? hex(color) : color }, o)); }
  const matCache = {};
  function MC(color, o) { const k = color + JSON.stringify(o || {}); return matCache[k] || (matCache[k] = M(color, o)); }
  function mesh(geo, m, p, r, s) { const n = new Node(geo, m); if (p) n.p = p; if (r) n.r = r; if (s) n.s = s; return n; }
  function grp(p, r) { const n = new Node(); if (p) n.p = p; if (r) n.r = r; return n; }
  function svgToTexture(svg, size, tex) {
    return new Promise(res => { const img = new Image(); img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = size;
      c.getContext('2d').drawImage(img, 0, 0, size, size); if (tex) { R.updateTexture(tex, c); res(tex); } else res(R.texture(c)); };
      img.onerror = () => res(tex || null); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); }); }
  function xf(node, p) { const w = node.world; return [w[0] * p[0] + w[4] * p[1] + w[8] * p[2] + w[12], w[1] * p[0] + w[5] * p[1] + w[9] * p[2] + w[13], w[2] * p[0] + w[6] * p[1] + w[10] * p[2] + w[14]]; }
  function seatToWorld(seat, l) { const c = Math.cos(seat.ry), s = Math.sin(seat.ry); return [seat.p[0] + c * l[0] + s * l[2], l[1], seat.p[2] - s * l[0] + c * l[2]]; }
  function seatToLocal(seat, w) { const dx = w[0] - seat.p[0], dz = w[2] - seat.p[2], c = Math.cos(-seat.ry), s = Math.sin(-seat.ry); return [c * dx + s * dz, w[1], -s * dx + c * dz]; }

  // ------------------------------------------------------------ geometrie
  const GEO = {};
  function buildGeo() {
    GEO.pawn = lathe([[0, 0], [0.42, 0], [0.45, 0.04], [0.43, 0.08], [0.33, 0.12], [0.26, 0.17], [0.2, 0.3], [0.15, 0.48], [0.14, 0.55], [0.24, 0.58], [0.25, 0.61], [0.14, 0.63], [0, 0.64]], 18);
    GEO.ball = sphere(1, 20, 14); GEO.ballLo = sphere(1, 12, 9);
    { const t = new Node(); const m0 = mat({}); t.add(new Node(GEO.pawn, m0)); const hd = new Node(GEO.ball, m0); hd.p = [0, .74, 0]; hd.s = [.17, .17, .17]; t.add(hd); GEO.pawnFull = bake(t, R).children[0].geo; }
    GEO.box = box(1, 1, 1); GEO.cyl = cyl(1, 1, 1, 12); GEO.cylLo = cyl(1, 1, 1, 7); GEO.cone = cyl(0.0001, 1, 1, 12);
    GEO.ring = torus(1, 0.12, 6, 24); GEO.disc = cyl(1, 1, 0.01, 20);
    GEO.halfBall = sphere(1, 14, 7, 0, Math.PI / 2); GEO.capHair = sphere(1, 16, 8, 0, Math.PI * 0.52);
    GEO.face = sphere(1, 12, 10, Math.PI / 2 - 0.95, 1.9, Math.PI / 2 - 1.05, 2.1);
    GEO.quad = quad(1, 1); GEO.flat = plane(1, 1);
    GEO.torso = lathe([[0, -.02], [.15, -.02], [.18, .02], [.175, .16], [.19, .32], [.205, .41], [.19, .47], [.13, .52], [0, .54]], 18);
    GEO.glass = lathe([[0, 0], [.03, 0], [.034, .085], [.03, .085], [.027, .006], [0, .006]], 14);
  }

  // ------------------------------------------------------------ pokój baru
  function buildRoom() {
    const real = scene, stat = new Node(); liveScene = real; scene = stat; buildRoomInner(); scene = real;
    scene.add(bake(stat, R));
  }
  function buildRoomInner() {
    const tx = (w, h, f, o) => canvasTex(w, h, f, Object.assign({ repeat: true }, o));
    const woodFloor = tx(256, 256, (g, w, h) => { for (let i = 0; i < 8; i++) { g.fillStyle = ['#3a2416', '#43291a', '#352013', '#3e2617'][i % 4]; g.fillRect(0, i * 32, w, 31); }
      for (let k = 0; k < 700; k++) { g.fillStyle = `rgba(0,0,0,${Math.random() * .15})`; g.fillRect(Math.random() * w, Math.random() * h, 20 + Math.random() * 60, 1); }
      g.fillStyle = '#1c100a'; for (let i = 0; i < 8; i++) { g.fillRect(0, i * 32 + 31, w, 1); g.fillRect(((i * 97) % 256), i * 32, 1, 31); } });
    const brick = tx(256, 256, (g, w, h) => { g.fillStyle = '#24130e'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < 8; y++) for (let x = -1; x < 5; x++) { const off = y % 2 ? 32 : 0, v = 55 + Math.random() * 35; g.fillStyle = `rgb(${v + 35},${v * .52},${v * .38})`; g.fillRect(x * 64 + off + 2, y * 32 + 2, 60, 28);
        g.fillStyle = 'rgba(0,0,0,.15)'; g.fillRect(x * 64 + off + 2, y * 32 + 24, 60, 6); } });
    const panel = tx(256, 128, (g, w, h) => { g.fillStyle = '#3b2213'; g.fillRect(0, 0, w, h); for (let i = 0; i < 4; i++) { g.fillStyle = '#4a2b18'; g.fillRect(i * 64 + 6, 10, 52, h - 20); g.strokeStyle = '#24130a'; g.lineWidth = 3; g.strokeRect(i * 64 + 6, 10, 52, h - 20); } });
    const tableTop = canvasTex(512, 512, (g, w, h) => { const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#6b3f22'); gr.addColorStop(1, '#4a2a16'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      for (let k = 0; k < 900; k++) { g.strokeStyle = `rgba(${Math.random() < .5 ? '0,0,0' : '255,220,180'},${Math.random() * .08})`; g.beginPath(); const y = Math.random() * h; g.moveTo(0, y); g.bezierCurveTo(w * .3, y + Math.random() * 8 - 4, w * .6, y + Math.random() * 8 - 4, w, y + Math.random() * 6 - 3); g.stroke(); }
      for (let k = 0; k < 6; k++) { g.strokeStyle = 'rgba(30,15,5,.25)'; g.lineWidth = 3; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 18 + Math.random() * 10, 0, Math.PI * 2); g.stroke(); } });
    const rug = canvasTex(512, 512, (g, w, h) => { g.fillStyle = '#5b1414'; g.fillRect(0, 0, w, h); g.strokeStyle = '#d4a017'; g.lineWidth = 10; g.strokeRect(24, 24, w - 48, h - 48); g.lineWidth = 4; g.strokeRect(48, 48, w - 96, h - 96);
      g.fillStyle = '#7a1d1d'; for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { g.save(); g.translate(96 + i * 64, 96 + j * 64); g.rotate(Math.PI / 4); g.fillRect(-14, -14, 28, 28); g.restore(); }
      for (let k = 0; k < 3000; k++) { g.fillStyle = `rgba(0,0,0,${Math.random() * .12})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); } });
    const frameArt = (seed) => canvasTex(128, 160, (g, w, h) => { const cols = ['#1e3a8a', '#7c2d12', '#065f46', '#6b21a8', '#9a3412']; g.fillStyle = cols[seed % 5]; g.fillRect(0, 0, w, h);
      for (let k = 0; k < 7; k++) { g.fillStyle = cols[(seed + k) % 5]; g.globalAlpha = .7; g.beginPath(); g.arc(20 + ((seed * 37 + k * 53) % 90), 20 + ((seed * 71 + k * 29) % 120), 10 + k * 3, 0, 7); g.fill(); } g.globalAlpha = 1; });
    const night = canvasTex(256, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#0b1026'); gr.addColorStop(1, '#1d1b3a'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      for (let b = 0; b < 9; b++) { const bx = b * 30, bh = 80 + Math.random() * 120; g.fillStyle = '#05060f'; g.fillRect(bx, h - bh, 26, bh); for (let k = 0; k < 20; k++) { g.fillStyle = Math.random() < .5 ? '#fcd34d' : '#1f2937'; g.fillRect(bx + 3 + (k % 3) * 8, h - bh + 8 + Math.floor(k / 3) * 12, 4, 6); } }
      g.fillStyle = '#fff'; g.beginPath(); g.arc(200, 40, 14, 0, 7); g.fill(); });
    // podłoga, ściany, sufit
    scene.add(mesh(scaleUV(plane(12, 12), 6, 6), M('#ffffff', { map: woodFloor, spec: .08 })));
    scene.add(mesh(plane(2.6, 2.6), M('#ffffff', { map: rug, spec: 0 }), [0, .004, 0]));
    const brickG = scaleUV(quad(10, 2.3), 5, 1.15), panelG = scaleUV(quad(10, 1.1), 5, 1);
    const brickM = M('#ffffff', { map: brick, spec: 0 }), panelM = M('#ffffff', { map: panel, spec: .1 });
    [[0, -5, 0], [0, 5, Math.PI], [-5, 0, Math.PI / 2], [5, 0, -Math.PI / 2]].forEach(([x, z, ry]) => {
      const dx = Math.sin(ry) * 0, w = grp([x, 0, z], [0, ry, 0]); scene.add(w);
      w.add(mesh(brickG, brickM, [0, 2.25, 0])); w.add(mesh(panelG, panelM, [0, .55, .01])); w.add(mesh(GEO.box, MC('#2a1609', { spec: .2 }), [0, 1.11, .03], null, [10, .06, .06]));
      w.add(mesh(GEO.box, MC('#1c0f07'), [0, .04, .02], null, [10, .08, .04])); });
    scene.add(mesh(plane(12, 12), MC('#120a06', { spec: 0 }), [0, 3.4, 0]));
    for (let k = -2; k <= 2; k++) scene.add(mesh(GEO.box, MC('#2a170b', { spec: .1 }), [k * 2, 3.3, 0], null, [.18, .2, 10]));
    // lada barowa
    const bar = grp([0, 0, -4.3]); scene.add(bar);
    bar.add(mesh(GEO.box, MC('#3b2112', { spec: .2 }), [0, .55, .3], null, [5, 1.1, .7]));
    bar.add(mesh(GEO.box, MC('#1a0f08', { spec: .9 }), [0, 1.12, .3], null, [5.2, .06, .8]));
    bar.add(mesh(GEO.box, MC('#c08a4a', { spec: 1 }), [0, .15, .66], null, [5, .03, .03]));
    for (let k = -2; k <= 2; k++) { bar.add(mesh(GEO.cylLo, MC('#d1d5db', { spec: 1.5 }), [k * .35, 1.3, .1], null, [.025, .3, .025])); bar.add(mesh(GEO.box, MC('#111111'), [k * .35, 1.45, .15], null, [.03, .08, .1])); }
    const bcols = ['#14532d', '#7c2d12', '#1e3a8a', '#713f12', '#831843', '#f5f5f4', '#065f46'];
    for (let sy = 0; sy < 3; sy++) { bar.add(mesh(GEO.box, MC('#2b180c'), [0, 1.55 + sy * .45, -.55], null, [4.6, .04, .3]));
      for (let k = 0; k < 14; k++) { const x = -2.1 + k * .32 + ((k * 13 + sy * 7) % 5) * .01, col = bcols[(k * 3 + sy * 5) % bcols.length], hh = .18 + ((k * 7 + sy) % 4) * .04;
        const bm = MC(col, { spec: .9, emis: hex(col).map(v => v * .18) });
        bar.add(mesh(GEO.cylLo, bm, [x, 1.57 + sy * .45 + hh / 2, -.55], null, [.035, hh, .035]));
        bar.add(mesh(GEO.cylLo, bm, [x, 1.57 + sy * .45 + hh + .04, -.55], null, [.012, .08, .012])); } }
    for (let k = -2; k <= 2; k++) { bar.add(mesh(GEO.cylLo, MC('#111111'), [k * .9, .38, 1.05], null, [.03, .76, .03])); bar.add(mesh(GEO.cylLo, MC('#7f1d1d', { spec: .4 }), [k * .9, .78, 1.05], null, [.18, .06, .18])); }
    // neon
    const glowText = (g, txt, x, y, col, core) => { g.shadowColor = col; for (const b of [40, 22, 10]) { g.shadowBlur = b; g.fillStyle = col; g.fillText(txt, x, y); } g.shadowBlur = 0; g.fillStyle = core; g.fillText(txt, x, y); };
    const neon = canvasTex(1024, 320, (g, w, h) => { g.textAlign = 'left'; g.textBaseline = 'middle';
      g.font = 'italic 900 118px system-ui,Segoe UI,Arial,sans-serif'; glowText(g, 'SIX SHOOTER', 250, 112, '#ff4fd8', '#ffe4fa');
      g.font = '900 86px system-ui,Segoe UI,Arial,sans-serif'; glowText(g, 'B A R', 420, 238, '#ffb020', '#fff3d1');
      g.strokeStyle = '#ffb020'; g.lineWidth = 6; g.shadowColor = '#ffb020'; g.shadowBlur = 18; g.beginPath(); g.moveTo(250, 238); g.lineTo(390, 238); g.moveTo(690, 238); g.lineTo(830, 238); g.stroke(); });
    const glowTex = col => canvasTex(128, 64, (g, w, h) => { const gr = g.createRadialGradient(64, 32, 0, 64, 32, 64); gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.setTransform(1, 0, 0, .5, 0, 16); g.fillStyle = gr; g.fillRect(0, -32, w, h * 2); });
    glowSpecs = [[[0, 2.75, -4.985], [0, 0, 0], [4.6, 1.9], 'rgba(255,79,216,.5)'], [[4.985, 2.05, 1.7], [0, -Math.PI / 2, 0], [2.8, 1.3], 'rgba(83,252,24,.42)'], [[-4.985, 2.0, -2.0], [0, Math.PI / 2, 0], [2.6, 1.4], 'rgba(80,110,255,.4)']].map(([p, r, sz, c]) => ({ p, r, sz, c, tex: glowTex(c) }));
    scene.add(mesh(GEO.quad, M('#ffffff', { map: neon, unlit: true, transparent: true, fog: false }), [0, 2.78, -4.97], null, [3.4, 1.06, 1]));
    const diceTex = (on) => canvasTex(256, 256, (g) => { const col = on ? '#4ff3ff' : '#164b52'; g.shadowColor = col; g.shadowBlur = on ? 26 : 0; g.strokeStyle = col; g.lineWidth = 12;
      g.beginPath(); g.roundRect ? g.roundRect(40, 40, 176, 176, 34) : g.rect(40, 40, 176, 176); g.stroke(); g.fillStyle = on ? '#e9feff' : '#1d5960';
      [[88, 84], [168, 84], [88, 128], [168, 128], [88, 172], [168, 172]].forEach(([x, y]) => { g.beginPath(); g.arc(x, y, 15, 0, 7); g.fill(); }); });
    neonDice = { on: diceTex(true), off: diceTex(false) };
    neonDice.mat = M('#ffffff', { map: neonDice.on, unlit: true, transparent: true, fog: false });
    neonDice.node = mesh(GEO.quad, neonDice.mat, [-1.27, 2.86, -4.965], [0, 0, -.18], [.78, .78, 1]);
    // logo Studnet (zachodnia ściana)
    const stud = canvasTex(1024, 440, (g, w, h) => {
      g.fillStyle = 'rgba(10,15,30,.94)'; g.strokeStyle = '#3557e6'; g.lineWidth = 8; g.shadowColor = '#3b6bff'; g.shadowBlur = 30;
      g.beginPath(); g.roundRect ? g.roundRect(14, 14, w - 28, h - 28, 40) : g.rect(14, 14, w - 28, h - 28); g.fill(); g.stroke(); g.shadowBlur = 0;
      g.fillStyle = 'rgba(120,150,255,.12)'; for (let x = 40; x < w - 30; x += 22) for (let y = 40; y < h - 30; y += 22) g.fillRect(x, y, 2, 2);
      g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.font = '900 188px system-ui,Segoe UI,Arial,sans-serif';
      const tw = g.measureText('Studnet').width, x0 = (w - tw - 50) / 2, base = 268;
      glowText(g, 'Studnet', x0, base, '#9fb4ff', '#ffffff');
      g.fillStyle = '#3b82f6'; g.shadowColor = '#3b82f6'; g.shadowBlur = 24; g.beginPath(); g.arc(x0 + tw + 28, base - 18, 20, 0, 7); g.fill();
      const ax = x0 + g.measureText('St').width, bx = x0 + g.measureText('Stud').width;
      g.strokeStyle = '#f87171'; g.lineWidth = 14; g.lineCap = 'round'; g.shadowColor = '#f87171'; g.shadowBlur = 20;
      g.beginPath(); g.moveTo(ax + 6, 112); g.quadraticCurveTo((ax + bx) / 2, 60, bx - 6, 112); g.stroke();
      g.fillStyle = '#f87171'; [[ax + 6, 112, -1], [bx - 6, 112, 1]].forEach(([x, y, d]) => { g.beginPath(); g.moveTo(x - 4 * d, y + 18); g.lineTo(x + 22 * d, y - 2); g.lineTo(x - 18 * d, y - 12); g.closePath(); g.fill(); });
      g.shadowBlur = 0; g.font = '700 54px system-ui,Segoe UI,Arial,sans-serif'; const s1 = 'Studia są lepsze ', s2 = 'razem.', w1 = g.measureText(s1).width, w2 = g.measureText(s2).width, sx = (w - w1 - w2) / 2;
      g.fillStyle = '#c7d2fe'; g.fillText(s1, sx, 362); g.fillStyle = '#8fa8ff'; g.fillText(s2, sx + w1, 362); });
    const kick = canvasTex(1024, 360, (g, w, h) => {
      g.fillStyle = 'rgba(8,10,8,.92)'; g.strokeStyle = '#53fc18'; g.lineWidth = 8; g.shadowColor = '#53fc18'; g.shadowBlur = 28;
      g.beginPath(); g.roundRect ? g.roundRect(14, 14, w - 28, h - 28, 34) : g.rect(14, 14, w - 28, h - 28); g.fill(); g.stroke(); g.shadowBlur = 0;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#ff2d55'; g.shadowColor = '#ff2d55'; g.shadowBlur = 16; g.beginPath(); g.roundRect ? g.roundRect(w / 2 - 80, 40, 160, 50, 12) : g.rect(w / 2 - 80, 40, 160, 50); g.fill();
      g.shadowBlur = 0; g.fillStyle = '#fff'; g.font = '900 34px system-ui,Segoe UI,Arial,sans-serif'; g.fillText('● LIVE', w / 2, 66);
      g.font = 'italic 900 150px system-ui,Segoe UI,Arial,sans-serif'; glowText(g, 'emkatomy', w / 2, 180, '#53fc18', '#eaffde');
      g.font = '700 54px system-ui,Segoe UI,Arial,sans-serif'; glowText(g, 'kick.com/emkatomy', w / 2, 292, '#53fc18', '#d9ffc9'); });
    const dzik = canvasTex(1024, 300, (g, w, h) => { g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = 'italic 900 170px system-ui,Segoe UI,Arial,sans-serif'; glowText(g, 'WK DZIK', w / 2, 125, '#e5e7eb', '#ffffff');
      g.strokeStyle = '#ffffff'; g.lineWidth = 6; g.shadowColor = '#ffffff'; g.shadowBlur = 20; g.beginPath(); g.moveTo(170, 225); g.lineTo(380, 225); g.moveTo(644, 225); g.lineTo(854, 225); g.stroke();
      g.shadowBlur = 0; g.font = '700 50px system-ui,Segoe UI,Arial,sans-serif'; glowText(g, 'wkdzik.pl', w / 2, 228, '#d1d5db', '#ffffff'); });
    const canTex = canvasTex(1024, 512, (g, w, h) => { g.fillStyle = '#0b0b0b'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#1a1a1a'; for (let i = 0; i < 40; i++) g.fillRect(i * 26, 0, 10, h);
      for (const x0 of [0, w / 2]) { g.save(); g.translate(x0 + w / 4, h / 2); g.rotate(-Math.PI / 2); g.textAlign = 'center'; g.textBaseline = 'middle';
        g.font = 'italic 900 150px system-ui,Segoe UI,Arial,sans-serif'; g.fillStyle = '#ffffff'; g.fillText('DZIK', 0, -30);
        g.font = '900 54px system-ui,Segoe UI,Arial,sans-serif'; g.fillStyle = '#d4d4d4'; g.fillText('WK DZIK', 0, 75);
        g.font = '800 40px system-ui,Segoe UI,Arial,sans-serif'; g.fillStyle = '#9ca3af'; g.fillText('ENERGY DRINK', 0, 125); g.restore(); } }, { repeat: true });
    const can = grp([1.25, 1.15, -3.95]); scene.add(can);
    const red = MC('#d9161e', { spec: 2.2 }), alu = MC('#d1d5db', { spec: 2.6 });
    can.add(mesh(GEO.cyl, red, [0, .29, 0], null, [.14, .5, .14]));
    can.add(mesh(cyl(.118, .14, .06, 24, false), red, [0, .57, 0]));
    can.add(mesh(cyl(.14, .12, .04, 24, false), alu, [0, .02, 0]));
    can.add(mesh(GEO.cyl, alu, [0, .605, 0], null, [.12, .012, .12]));
    can.add(mesh(GEO.ring, alu, [0, .61, 0], null, [.12, .25, .12]));
    can.add(mesh(GEO.box, alu, [.035, .615, 0], [0, .3, 0], [.06, .006, .03]));
    can.add(mesh(GEO.cyl, MC('#ffffff', { spec: 1, transparent: true, alpha: .25 }), [.0, .3, 0], null, [.141, .5, .141]).s ? mesh(GEO.box, MC('#ffffff', { unlit: true, transparent: true, alpha: .18 }), [-.09, .3, .105], [0, -.7, 0], [.02, .46, .005]) : null);
    can.add(mesh(cyl(.02, .35, .85, 16, false), MC('#ffffff', { unlit: true, transparent: true, alpha: .05, fog: false, order: -1 }), [0, .78, 0]));
    // Instagram: instagram.com/mlodypov (prawa ściana), zdjęcie z konta w ramce
    const igTex = canvasTex(1024, 300, (g, w, h) => { g.clearRect(0, 0, w, h);
      const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#feda75'); gr.addColorStop(.3, '#fa7e1e'); gr.addColorStop(.55, '#d62976'); gr.addColorStop(.8, '#962fbf'); gr.addColorStop(1, '#4f5bd5');
      g.font = '800 70px system-ui,Segoe UI,Arial,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.shadowColor = '#d62976'; g.shadowBlur = 34; g.fillStyle = gr; g.fillText('instagram.com/mlodypov', w / 2, h / 2); g.shadowBlur = 14; g.fillText('instagram.com/mlodypov', w / 2, h / 2);
      g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,.85)'; g.fillText('instagram.com/mlodypov', w / 2, h / 2); g.globalCompositeOperation = 'source-atop'; g.fillStyle = gr; g.globalAlpha = .55; g.fillRect(0, 0, w, h); });
    const igSign = grp([4.95, 1.42, .26], [0, -Math.PI / 2, 0]); scene.add(igSign);
    igSign.add(mesh(GEO.quad, M('#ffffff', { map: igTex, unlit: true, transparent: true, fog: false }), [0, 0, 0], null, [1.12, .32, 1]));
    const igFr = grp([4.95, 2.02, .22], [0, -Math.PI / 2, 0]); scene.add(igFr);
    const igRing = canvasTex(256, 256, (g, w, h) => { const gr = g.createLinearGradient(0, h, w, 0); gr.addColorStop(0, '#feda75'); gr.addColorStop(.35, '#fa7e1e'); gr.addColorStop(.6, '#d62976'); gr.addColorStop(1, '#4f5bd5');
      g.fillStyle = gr; g.beginPath(); g.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2); g.fill(); g.fillStyle = '#111'; g.beginPath(); g.arc(w / 2, h / 2, w / 2 - 14, 0, Math.PI * 2); g.fill(); });
    igFr.add(mesh(GEO.quad, M('#ffffff', { map: igRing, unlit: true, transparent: true, fog: false }), [0, 0, -.004], null, [.62, .62, 1]));
    const igPhotoM = M('#ffffff', { unlit: true, transparent: true, fog: false, alpha: 0 }); igFr.add(mesh(GEO.quad, igPhotoM, [0, 0, .002], null, [.52, .52, 1]));
    const igImg = new Image(); igImg.onload = () => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.beginPath(); g.arc(128, 128, 128, 0, Math.PI * 2); g.clip();
      const sc = Math.max(256 / igImg.width, 256 / igImg.height); g.drawImage(igImg, 128 - igImg.width * sc / 2, 128 - igImg.height * sc / 2, igImg.width * sc, igImg.height * sc); igPhotoM.map = R.texture(c); igPhotoM.alpha = 1; }; igImg.src = 'mlodypov.jpg';
    // mały biały napis na krawędzi stołu, widoczny dla jednego gracza
    const noteTex = canvasTex(512, 48, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#ffffff'; g.font = 'italic 700 34px system-ui,Segoe UI,Arial,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('Jestem z Poznania szukam pracy xd', w / 2, h / 2); });
    const kickSign = grp([4.95, 2.05, 1.7], [0, -Math.PI / 2, 0]); scene.add(kickSign);
    kickM = M('#ffffff', { map: kick, unlit: true, transparent: true, fog: false }); kickTex = kick;
    // tryb streamera: rozmyta tylko litera „i” w słowie „kick”
    kickBlur = canvasTex(1024, 360, (g, w, h) => { const c2 = kick.__src; g.drawImage(c2, 0, 0);
      g.font = '700 54px system-ui,Segoe UI,Arial,sans-serif'; const full = 'kick.com/emkatomy', tw = g.measureText(full).width, x0 = w / 2 - tw / 2;
      const xa = x0 + g.measureText('k').width - 3, xb = x0 + g.measureText('ki').width + 3, y0 = 292 - 40, y1 = 292 + 34;
      const tmp = document.createElement('canvas'); tmp.width = w; tmp.height = h; const t = tmp.getContext('2d'); t.filter = 'blur(7px)'; t.drawImage(c2, 0, 0);
      g.fillStyle = 'rgba(8,10,8,1)'; g.fillRect(xa, y0, xb - xa, y1 - y0); g.drawImage(tmp, xa - 6, y0, xb - xa + 12, y1 - y0, xa - 6, y0, xb - xa + 12, y1 - y0); });
    kickSign.add(mesh(GEO.quad, kickM, [0, 0, 0], null, [2.0, .7, 1]));
    const studSign = grp([-4.95, 2.0, -2.0], [0, Math.PI / 2, 0]); scene.add(studSign);
    studSign.add(mesh(GEO.quad, M('#ffffff', { map: stud, unlit: true, transparent: true, fog: false }), [0, 0, 0], null, [2.1, .9, 1]));
    // okno z nocnym miastem (wschód), tarcza do rzutek i obrazy (zachód), szafa grająca (płd-wsch)
    const win = grp([4.97, 1.9, -1.2], [0, -Math.PI / 2, 0]); scene.add(win);
    win.add(mesh(GEO.quad, M('#ffffff', { map: night, unlit: true }), [0, 0, 0], null, [1.4, 1.1, 1]));
    [[0, .57, 1.5, .08], [0, -.57, 1.5, .08], [-.72, 0, .08, 1.2], [.72, 0, .08, 1.2], [0, 0, .05, 1.1]].forEach(([x, y, w, h]) => win.add(mesh(GEO.box, MC('#2a170b'), [x, y, .02], null, [w, h, .05])));
    const dart = canvasTex(256, 256, (g) => { const cs = ['#111', '#f5f5dc', '#b91c1c', '#065f46']; for (let r = 6; r > 0; r--) { g.fillStyle = cs[r % 4]; g.beginPath(); g.arc(128, 128, r * 20, 0, 7); g.fill(); } g.fillStyle = '#b91c1c'; g.beginPath(); g.arc(128, 128, 8, 0, 7); g.fill(); });
    scene.add(mesh(GEO.disc, M('#ffffff', { map: dart }), [-4.96, 1.75, 1.6], [0, 0, Math.PI / 2], [.32, 2, .32]));
    [].forEach(([x, y, z, sd]) => { const fr = grp([x, y, z], [0, x < 0 ? Math.PI / 2 : -Math.PI / 2, 0]); scene.add(fr);
      fr.add(mesh(GEO.box, MC('#b08938', { spec: 1 }), [0, 0, 0], null, [.62, .78, .04])); fr.add(mesh(GEO.quad, M('#ffffff', { map: frameArt(sd) }), [0, 0, .025], null, [.5, .66, 1])); });
    const juke = grp([3.9, 0, 4.4], [0, Math.PI + .5, 0]); scene.add(juke);
    juke.add(mesh(GEO.box, MC('#4a1d1d', { spec: .6 }), [0, .6, 0], null, [.8, 1.2, .5]));
    juke.add(mesh(GEO.cyl, MC('#4a1d1d', { spec: .6 }), [0, 1.2, 0], [Math.PI / 2, 0, 0], [.4, .5, .4]));
    juke.add(mesh(GEO.box, MC('#ff9f43', { unlit: true }), [0, .75, .26], null, [.55, .5, .01]));
    juke.add(mesh(GEO.box, MC('#ff4fd8', { unlit: true }), [0, 1.2, .26], null, [.6, .05, .01]));
    // beczki
    [[-4.2, -3.6], [-4.3, -2.6], [4.2, 3.0]].forEach(([x, z]) => { scene.add(mesh(GEO.cyl, MC('#5b341c', { spec: .1 }), [x, .45, z], null, [.32, .9, .32]));
      scene.add(mesh(GEO.cyl, MC('#222222', { spec: .5 }), [x, .25, z], null, [.33, .04, .33])); scene.add(mesh(GEO.cyl, MC('#222222', { spec: .5 }), [x, .65, z], null, [.33, .04, .33])); });
    // kinkiety
    [[-4.93, 2.2, 0], [4.93, 2.2, .6]].forEach(([x, y, z]) => { scene.add(mesh(GEO.ballLo, MC('#ffd08a', { unlit: true }), [x, y, z], null, [.09, .12, .09])); scene.add(mesh(GEO.box, MC('#b08938', { spec: 1 }), [x + (x < 0 ? -.02 : .02), y - .12, z], null, [.04, .12, .12])); });
    // stół
    const tPiv = grp(); liveScene.add(tPiv); const tTilt = grp(); tPiv.add(tTilt); const tbl = grp(); tTilt.add(tbl); const tblLive = tbl;
    tableRig = { piv: tPiv, tilt: tTilt, tbl, legs: [], items: [] };
    edgeNote = mesh(GEO.flat, M('#ffffff', { map: noteTex, transparent: true, unlit: true, spec: 0 }), [0, TOP + .003, .7], null, [.3, 1, .03]); tblLive.add(edgeNote); edgeNote.visible = false;
    tableNodes = { tbl: tblLive, topM: M('#ffffff', { map: tableTop, spec: .45 }), trimM: MC('#c08a4a', { spec: 1.2 }), list: [], key: null }; buildTableTop(new Set());
    tbl.add(mesh(GEO.box, MC('#3a2010', { spec: .2 }), [0, TOP - .075, 0], null, [1.22, .04, 1.22]));
    [[-.7, -.7], [.7, -.7], [-.7, .7], [.7, .7]].forEach(([x, z]) => { const lg = grp([x, (TOP - .09) / 2, z]); lg.add(mesh(GEO.cylLo, MC('#2a170b'), [0, 0, 0], null, [.045, TOP - .09, .045])); tbl.add(lg); tableRig.legs.push({ n: lg, p: lg.p.slice(), c: [x, z] }); });
    SEATS.forEach(st => { const w = seatToWorld(st, [.36, 0, .34]);
      const ash = grp([w[0], TOP, w[2]]); tbl.add(ash); tableRig.items.push({ n: ash, p: ash.p.slice() });
      ash.add(mesh(GEO.cyl, MC('#1f2a2e', { spec: 1.2, transparent: true, alpha: .9 }), [0, .012, 0], null, [.05, .024, .05]));
      ash.add(mesh(GEO.cyl, MC('#0b0b0b'), [0, .02, 0], null, [.038, .012, .038]));
      const m = seatToWorld(st, [-.36, 0, .36]); const mug = grp([m[0], TOP, m[2]]); tbl.add(mug); tableRig.items.push({ n: mug, p: mug.p.slice() });
      mug.add(mesh(GEO.cyl, MC('#d98a06', { spec: .8 }), [0, .065, 0], null, [.034, .12, .034]));
      mug.add(mesh(GEO.cyl, MC('#fffbeb'), [0, .135, 0], null, [.037, .025, .037]));
      mug.add(mesh(GEO.cyl, MC('#e0f2fe', { transparent: true, alpha: .22, spec: 2, order: -1 }), [0, .075, 0], null, [.042, .15, .042]));
      mug.add(mesh(GEO.ring, MC('#e0f2fe', { transparent: true, alpha: .35, spec: 2, order: -1 }), [.04 * Math.cos(st.ry), .08, -.04 * Math.sin(st.ry)], [Math.PI / 2, st.ry, 0], [.035, .13, .035])); });
    boardMat = M('#ffffff', { spec: .25 });
    tbl.add(mesh(plane(BOARD_W, BOARD_W), boardMat, [0, TOP + .001, 0]));
    scene.add(mesh(GEO.flat, MC('#000000', { transparent: true, alpha: .35 }), [0, .006, 0], null, [1.9, 1, 1.9]));
    // lampa
    scene.add(mesh(GEO.cylLo, MC('#111111'), [0, 3.37, 0], null, [.006, .08, .006]));
    scene.add(mesh(cyl(.07, .32, .22, 18, false), MC('#1f3b2a', { spec: .6 }), [0, 3.27, 0]));
    scene.add(mesh(GEO.ball, MC('#fff3d6', { unlit: true, fog: false }), [0, 3.2, 0], null, [.06, .06, .06]));
    scene.add(mesh(cyl(.32, 1.2, 2.35, 24, false), MC('#ffe7b0', { unlit: true, transparent: true, alpha: .04, fog: false, order: -1 }), [0, 1.99, 0]));
    R.env.lights[0] = { pos: [0, 3.05, 0], col: [1.75, 1.38, .95], range: 8.6 };
    R.env.lights[1] = { pos: [-4.6, 2.2, 0], col: [.9, .55, .25], range: 3.6 };
    R.env.lights[2] = { pos: [4.6, 2.2, .6], col: [.9, .55, .25], range: 3.6 };
    applyGfx();
  }

  // ------------------------------------------------------------ cząsteczki (dym, strumień, kurz)
  let smokeTex, dropTex;
  function makeParticleTex() {
    smokeTex = canvasTex(64, 64, (g) => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(230,230,230,.9)'); gr.addColorStop(.5, 'rgba(200,200,200,.35)'); gr.addColorStop(1, 'rgba(200,200,200,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); });
    dropTex = canvasTex(32, 32, (g) => { const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,240,120,1)'); gr.addColorStop(.6, 'rgba(250,204,21,.8)'); gr.addColorStop(1, 'rgba(250,204,21,0)'); g.fillStyle = gr; g.fillRect(0, 0, 32, 32); });
  }
  function emit(type, pos, vel, life, size) {
    if (parts.length > 160) return;
    const col = type === 'ash' ? [.45, .43, .4] : type === 'shard' ? [.85, .95, 1] : type === 'flour' ? [1, .99, .96] : [1, 1, 1];
    const m = mat({ color: col, map: type === 'drop' ? dropTex : smokeTex, transparent: true, unlit: type === 'drop' || type === 'shard' || type === 'flour', spec: 0, alpha: type === 'smoke' ? .5 : 1, fog: type !== 'smoke' && type !== 'flour' });
    const n = mesh(GEO.quad, m, pos.slice()); scene.add(n);
    parts.push({ n, v: vel.slice(), life, max: life, size, type });
  }
  let hitN = 0, hitE = 0;
  function segDist(a, b, c) { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = d[0] * d[0] + d[1] * d[1] + d[2] * d[2] || 1e-9;
    const t = Math.max(0, Math.min(1, ((c[0] - a[0]) * d[0] + (c[1] - a[1]) * d[1] + (c[2] - a[2]) * d[2]) / l)); return Math.hypot(a[0] + d[0] * t - c[0], a[1] + d[1] * t - c[1], a[2] + d[2] * t - c[2]); }
  function updateParticles(dt) {
    for (let i = parts.length - 1; i >= 0; i--) { const p = parts[i]; p.life -= dt;
      if (p.life <= 0) { scene.remove(p.n); parts.splice(i, 1); continue; }
      const k = 1 - p.life / p.max;
      if (p.type === 'flour') { const d = Math.pow(.25, dt); p.v[0] *= d; p.v[2] *= d; p.v[1] = p.v[1] * d - .12 * dt;
        p.n.p = [p.n.p[0] + p.v[0] * dt, p.n.p[1] + p.v[1] * dt, p.n.p[2] + p.v[2] * dt]; const s = p.size * (1 + k * 5);
        p.n.s = [s, s, s]; p.n.r = [R.cam.pitch, R.cam.yaw, 0]; p.n.mat.alpha = .85 * (1 - k) * Math.min(1, k * 8 + .3); continue; }
      const fall = p.type !== 'smoke';
      if (fall) { p.v[1] -= (p.type === 'ash' ? 2 : 9.8) * dt; } else { p.v[0] *= .98; p.v[2] *= .98; p.v[1] = Math.max(p.v[1], .05); }
      const p0 = p.n.p; p.n.p = [p0[0] + p.v[0] * dt, p0[1] + p.v[1] * dt, p0[2] + p.v[2] * dt];
      if (p.hit && segDist(p0, p.n.p, p.hit) < p.hr) { hitN++; const hp = p.n.p.slice(); scene.remove(p.n); parts.splice(i, 1);
        if (Math.random() < .5) emit('drop', hp, [(Math.random() - .5) * .8, Math.random() * .5, (Math.random() - .5) * .8], .4, p.size * .6); continue; }
      const s = fall ? p.size : p.size * (1 + k * 3);
      p.n.s = [s, s, s]; p.n.r = [R.cam.pitch, R.cam.yaw, 0];
      p.n.mat.alpha = p.type === 'smoke' ? .45 * (1 - k) : p.type === 'drop' ? 1 : 1 - k * k;
      const overTable = Math.abs(p.n.p[0]) < .83 && Math.abs(p.n.p[2]) < .83;
      if (fall && p.v[1] < 0 && p.n.p[1] < (overTable ? TOP + .003 : .01)) { if (p.type === 'shard') { p.v = [p.v[0] * .3, -p.v[1] * .25, p.v[2] * .3]; p.n.p[1] = overTable ? TOP + .004 : .012; if (Math.abs(p.v[1]) < .3) { p.v = [0, 0, 0]; p.type = 'still'; } } else if (p.type !== 'still') p.life = 0; }
      if (p.type === 'still') { p.v = [0, 0, 0]; } }
  }

  // ------------------------------------------------------------ pionki
  function hat3d(h) {
    const g = grp([0, 0.83, 0]); const gold = MC('#fbbf24', { spec: .9 });
    switch (h) {
      case 'crown': g.add(mesh(cyl(.17, .15, .1, 10, false), gold, [0, .06, 0])); for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; g.add(mesh(GEO.cone, gold, [Math.sin(a) * .15, .15, Math.cos(a) * .15], null, [.05, .1, .05])); } break;
      case 'cap': g.add(mesh(GEO.halfBall, MC('#1d4ed8'), [0, 0, 0], null, [.18, .16, .18])); g.add(mesh(GEO.box, MC('#1e3a8a'), [0, .01, .16], null, [.22, .02, .16])); break;
      case 'tophat': g.add(mesh(GEO.cyl, MC('#111827', { spec: .4 }), [0, .02, 0], null, [.26, .02, .26])); g.add(mesh(GEO.cyl, MC('#1f2937', { spec: .4 }), [0, .16, 0], null, [.15, .28, .15])); g.add(mesh(GEO.cyl, MC('#dc2626'), [0, .06, 0], null, [.155, .05, .155])); break;
      case 'party': g.add(mesh(GEO.cone, MC('#a855f7'), [0, .17, 0], null, [.14, .34, .14])); g.add(mesh(GEO.ballLo, MC('#fde047'), [0, .35, 0], null, [.05, .05, .05])); break;
      case 'cowboy': g.add(mesh(GEO.cyl, MC('#92400e'), [0, .02, 0], null, [.32, .02, .26])); g.add(mesh(GEO.cyl, MC('#b45309'), [0, .1, 0], null, [.15, .16, .15])); break;
      case 'viking': g.add(mesh(GEO.halfBall, MC('#9ca3af', { spec: .8 }), [0, 0, 0], null, [.19, .18, .19])); [-1, 1].forEach(sx => g.add(mesh(GEO.cone, MC('#f5f5f4'), [sx * .2, .14, 0], [0, 0, -sx * .7], [.045, .2, .045]))); break;
      case 'santa': g.add(mesh(GEO.cone, MC('#dc2626'), [.03, .17, 0], [0, 0, -.35], [.16, .32, .16])); g.add(mesh(GEO.ring, MC('#ffffff'), [0, .02, 0], null, [.16, .5, .16])); g.add(mesh(GEO.ballLo, MC('#ffffff'), [.15, .3, 0], null, [.05, .05, .05])); break;
      case 'halo': g.add(mesh(GEO.ring, MC('#fde047', { unlit: true }), [0, .2, 0], null, [.17, .6, .17])); break;
      case 'chef': g.add(mesh(GEO.cyl, MC('#ffffff'), [0, .08, 0], null, [.15, .16, .15])); g.add(mesh(GEO.ballLo, MC('#ffffff'), [0, .2, 0], null, [.2, .12, .2])); break;
      case 'beanie': g.add(mesh(GEO.halfBall, MC('#16a34a'), [0, -.01, 0], null, [.185, .19, .185])); g.add(mesh(GEO.cyl, MC('#166534'), [0, .01, 0], null, [.19, .05, .19])); g.add(mesh(GEO.ballLo, MC('#fef3c7'), [0, .2, 0], null, [.06, .06, .06])); break;
    }
    return g;
  }
  function buildPawn(c, look) {
    const col = hex(H.CHEX[c]), metal = look.pat === 'metal', neon = look.pat === 'neon';
    const m = mat({ color: col, spec: metal ? 1.4 : .5, emis: neon ? col.map(v => v * .45) : [0, 0, 0] });
    const g = grp(), body = grp(); g.add(body);
    blob(g, [0, .0015, 0], .075, .075, .5);
    body.add(mesh(GEO.pawnFull, m));
    if (look.pat === 'paski') [.2, .36].forEach(y => body.add(mesh(GEO.cylLo, MC('#ffffff'), [0, y, 0], null, [y < .3 ? .24 : .17, .04, y < .3 ? .24 : .17])));
    if (look.pat === 'kropki') for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; body.add(mesh(GEO.ballLo, MC('#ffffff'), [Math.sin(a) * .22, .2, Math.cos(a) * .22], null, [.035, .035, .035])); }
    if (look.hat && look.hat !== 'none') body.add(hat3d(look.hat));
    const ring = mesh(GEO.ring, MC('#ffd34d', { unlit: true, transparent: true, alpha: .9, fog: false }), [0, .02, 0], null, [.55, 1, .55]); ring.visible = false; g.add(ring);
    g.add(mesh(GEO.flat, MC('#000000', { transparent: true, alpha: .35, spec: 0 }), [0, .003, 0], null, [.8, 1, .8]));
    g.body = body; g.ring = ring; g.s = [.072, .072, .072];
    return g;
  }
  function boardToWorld(u, v) { const [x, y] = H.rotPt(u, v, rot); return [(x - 7.5) * CS, TOP, (y - 7.5) * CS]; }

  // ------------------------------------------------------------ kostka
  // style kostek: [tło1, tło2, ramka, oczka, szóstka, poświata]
  const DICE_STYLES = { klasyk: ['#ffffff', '#dfe5f3', '#c9d1e4', '#1e293b', '#e11d48', null], neon: ['#0b0b14', '#14142a', '#4ff3ff', '#4ff3ff', '#ff4fd8', '#4ff3ff'],
    zloto: ['#fde68a', '#b45309', '#fbbf24', '#3b2106', '#3b2106', null], drewno: ['#a16207', '#713f12', '#422006', '#fef3c7', '#fef3c7', null],
    krew: ['#b91c1c', '#7f1d1d', '#450a0a', '#ffffff', '#fde047', null], kosmos: ['#1e1b4b', '#581c87', '#a78bfa', '#ffffff', '#fde047', '#c4b5fd'] };
  const diceTexCache = {}, diceImgs = {};
  function diceAtlas(style, img) {
    const key = img ? 'img:' + img.src.length + img.src.slice(-40) : style; if (diceTexCache[key]) return diceTexCache[key];
    const S_ = DICE_STYLES[style] || DICE_STYLES.klasyk;
    return diceTexCache[key] = canvasTex(384, 256, (g) => { for (let v = 1; v <= 6; v++) { const cx = ((v - 1) % 3) * 128, cy = Math.floor((v - 1) / 3) * 128;
      if (img) { g.drawImage(img, cx, cy, 128, 128); g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(cx, cy, 128, 128); }
      else { const gr = g.createLinearGradient(cx, cy, cx + 128, cy + 128); gr.addColorStop(0, S_[0]); gr.addColorStop(1, S_[1]); g.fillStyle = gr; g.fillRect(cx, cy, 128, 128);
        if (style === 'kosmos') for (let k = 0; k < 18; k++) { g.fillStyle = 'rgba(255,255,255,.7)'; g.fillRect(cx + Math.random() * 128, cy + Math.random() * 128, 2, 2); }
        if (style === 'drewno') for (let k = 0; k < 9; k++) { g.strokeStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.moveTo(cx, cy + k * 15 + 5); g.bezierCurveTo(cx + 40, cy + k * 15, cx + 80, cy + k * 15 + 10, cx + 128, cy + k * 15 + 4); g.stroke(); } }
      g.strokeStyle = img ? '#ffffff' : S_[2]; g.lineWidth = 6; g.strokeRect(cx + 3, cy + 3, 122, 122);
      H.PIPS[v].forEach(([x, y]) => { const col = img ? '#ffffff' : (v === 6 ? S_[4] : S_[3]);
        if (S_[5] && !img) { g.shadowColor = S_[5]; g.shadowBlur = 14; } if (img) { g.fillStyle = 'rgba(0,0,0,.55)'; g.beginPath(); g.arc(cx + x * 1.28, cy + y * 1.28, 15, 0, Math.PI * 2); g.fill(); }
        g.fillStyle = col; g.beginPath(); g.arc(cx + x * 1.28, cy + y * 1.28, 12, 0, Math.PI * 2); g.fill(); g.shadowBlur = 0; }); } }); }
  let streamerHide = false;
  function diceFor(pid) { const p = S && S.players.find(x => x.id === pid); const st = p && p.look ? p.look.dice : 'klasyk';
    if (st === 'img') { const im = diceImgs[pid]; if (im && im.complete && (!streamerHide || pid === myId)) return diceAtlas('img', im); return diceAtlas('klasyk'); }
    return diceAtlas(st || 'klasyk'); }
  function setDiceImg(pid, src) { const im = new Image(); im.onload = () => { diceImgs[pid] = im; }; im.src = src; }
  function buildDice() {
    const atlas = diceAtlas('klasyk');
    const FACEV = [2, 5, 1, 6, 3, 4];
    const geo = box(1, 1, 1, f => { const v = FACEV[f] - 1, cx = (v % 3) / 3, cy = Math.floor(v / 3) / 2; return [cx, cy, cx + 1 / 3, cy + .5]; });
    const d = mesh(geo, M('#ffffff', { map: atlas, spec: .6, emis: [.12, .12, .14] })); d.s = [.068, .068, .068]; d.visible = false;
    diceRing = mesh(GEO.ring, MC('#ffd34d', { unlit: true, transparent: true, alpha: .9, fog: false }), [0, TOP + .004, 0], null, [.09, .5, .09]); diceRing.visible = false; scene.add(diceRing);
    const sh = mesh(GEO.flat, MC('#000000', { transparent: true, alpha: .3 }), [0, TOP + .002, 0], null, [.06, 1, .06]); sh.visible = false;
    scene.add(d, sh); d.shadow = sh; return d;
  }
  const DICE_ORI = { 1: [0, 0], 6: [Math.PI, 0], 2: [0, Math.PI / 2], 5: [0, -Math.PI / 2], 3: [-Math.PI / 2, 0], 4: [Math.PI / 2, 0] };

  // ------------------------------------------------------------ postacie
  function spotsTex(base, spot) { return canvasTex(128, 128, (g) => { g.fillStyle = base; g.fillRect(0, 0, 128, 128); g.fillStyle = spot;
    [[30, 30, 22], [90, 50, 18], [50, 95, 26], [110, 110, 14], [10, 80, 12]].forEach(([x, y, r]) => { g.beginPath(); g.ellipse(x, y, r, r * .75, .5, 0, 7); g.fill(); }); }, { repeat: true }); }
  function stripesTex(a, b) { return canvasTex(64, 64, (g) => { g.fillStyle = a; g.fillRect(0, 0, 64, 64); g.fillStyle = b; for (let i = 0; i < 4; i++) g.fillRect(0, i * 16, 64, 7); }, { repeat: true }); }
  let texCache = {};
  function speciesKit(L, color) {
    const sp = L.species || 'human';
    const k = { sp, mouth: true, eyes3d: false };
    if (sp === 'human') {
      const tone = L.extra === 'gienek' ? '#f6e3d6' : (H.TONES[L.tone] || H.TONES[1]); const skin = MC(tone, { spec: .12 }); const oc = L.oc >= 0 ? H.OUTFIT_COLORS[L.oc] : H.CHEX[color];
      const plain = MC(oc, { spec: .1 }); k.skin = skin; k.hand = skin; k.leg = MC('#1f2937', { spec: .05 }); k.foot = MC('#111111');
      switch (L.outfit) {
        case 'suit': k.top = MC('#1f2430', { spec: .25 }); k.up = k.lo = k.top; break;
        case 'leather': k.top = L.extra === 'svmir' ? MC(oc, { spec: 1.5 }) : MC('#141414', { spec: 1.2 }); k.up = k.lo = k.top; break;
        case 'hoodie': k.top = plain; k.up = k.lo = plain; break;
        case 'flannel': { const key = 'fl' + oc; texCache[key] = texCache[key] || canvasTex(64, 64, (g) => { g.fillStyle = oc; g.fillRect(0, 0, 64, 64); g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(0, 24, 64, 14); g.fillRect(24, 0, 14, 64); g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(0, 50, 64, 4); g.fillRect(50, 0, 4, 64); }, { repeat: true });
          k.top = M('#ffffff', { map: texCache[key], spec: .05 }); k.up = k.lo = k.top; break; }
        case 'tank': k.top = plain; k.up = skin; k.lo = skin; break;
        default: k.top = plain; k.up = plain; k.lo = skin;
      }
      k.neck = MC(tone); return k;
    }
    const C = (c, o) => MC(c, Object.assign({ spec: .15 }, o));
    switch (sp) {
      case 'cow': { texCache.cow = texCache.cow || spotsTex('#f5f5f4', '#1c1917'); const t = M('#ffffff', { map: texCache.cow, spec: .1 }); Object.assign(k, { skin: t, top: t, up: t, lo: t, leg: t, hand: C('#3f3f46'), foot: C('#27272a'), neck: t, mouth: false }); break; }
      case 'bull': { const t = C('#4a2c1a'); Object.assign(k, { skin: t, top: C('#f8fafc', { spec: .15 }), up: t, lo: t, tank: true, leg: t, hand: C('#1c1917'), foot: C('#1c1917'), neck: t, mouth: false }); break; }
      case 'penguin': { const t = C('#111827', { spec: .6 }); Object.assign(k, { skin: t, top: t, up: t, lo: t, leg: C('#f97316'), hand: t, foot: C('#f97316'), neck: t, mouth: false }); break; }
      case 'fox': { const t = C('#ea7a26'); Object.assign(k, { skin: t, top: t, up: t, lo: C('#1c1917'), leg: t, hand: C('#1c1917'), foot: C('#1c1917'), neck: t, mouth: false }); break; }
      case 'mosquito': { const t = C('#57534e', { spec: .4 }); Object.assign(k, { skin: t, top: t, up: t, lo: t, leg: t, hand: t, foot: t, neck: t, mouth: false, eyes3d: true, thin: true }); break; }
      case 'raven': { const t = C('#0b0b10', { spec: 1.1 }); Object.assign(k, { skin: t, top: t, up: t, lo: t, leg: C('#3f3f46'), hand: t, foot: C('#3f3f46'), neck: t, mouth: false }); break; }
      case 'cat': { const t = C('#9ca3af'); Object.assign(k, { skin: t, top: t, up: t, lo: t, leg: t, hand: C('#f5f5f4'), foot: C('#f5f5f4'), neck: t, mouth: false }); break; }
      case 'banana': { const t = C('#facc15', { spec: .5 }), d = C('#1c1917'); Object.assign(k, { skin: t, top: t, up: d, lo: d, leg: d, hand: C('#ffffff'), foot: C('#7c2d12'), neck: t, mouth: true, thin: true }); break; }
      case 'frog': { const t = C('#4ade80', { spec: .6 }), sh = C('#f8fafc', { spec: .1 }); Object.assign(k, { skin: t, top: sh, up: sh, lo: t, leg: t, hand: t, foot: C('#22c55e'), neck: t, mouth: true }); break; }
      case 'genie': { const t = C('#3b82f6', { spec: .6 }), v = C('#6d28d9', { spec: .5 }); Object.assign(k, { skin: t, top: v, up: t, lo: t, leg: t, hand: t, foot: t, neck: t, mouth: true, genie: true }); break; }
      case 'pig': { const t = C('#f4a7b9', { spec: .35 });
        texCache.pigShirt = texCache.pigShirt || canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#f5f5f0'; g.fillRect(0, 0, w, h);
          [['rgba(120,90,40,.35)', 30, 80, 14], ['rgba(110,160,40,.4)', 90, 40, 10], ['rgba(150,60,40,.3)', 70, 100, 9], ['rgba(120,90,40,.3)', 20, 30, 7]].forEach(([c, x, y, r]) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, r, r * .7, .5, 0, Math.PI * 2); g.fill(); }); }, { repeat: true });
        const shirt = M('#ffffff', { map: texCache.pigShirt, spec: .1 });
        Object.assign(k, { skin: t, top: shirt, up: shirt, lo: t, leg: C('#3f3f46'), hand: C('#e88aa0'), foot: C('#4b2e2e'), neck: t, mouth: true, pigShirt: true }); break; }
      case 'dog': { const t = C('#d6b07a'); Object.assign(k, { skin: t, top: t, up: t, lo: t, leg: t, hand: C('#c9a26a'), foot: C('#c9a26a'), neck: t, mouth: false }); break; }
      case 'crow': { const b = C('#0f0f14', { spec: .9 }), g = C('#9ca3af'); Object.assign(k, { skin: b, top: g, up: b, lo: b, leg: C('#3f3f46'), hand: b, foot: C('#3f3f46'), neck: b, mouth: false }); break; }
    }
    return k;
  }
  function buildBoard(g) { // deska stoi na tylnym końcu
    g.add(mesh(GEO.box, MC('#7c3aed', { spec: .4 }), [0, .4, 0], null, [.2, .78, .015]));
    g.add(mesh(GEO.box, MC('#111111'), [0, .4, .009], null, [.19, .74, .003]));
    [[.06, .67], [-.06, .67], [.06, .13], [-.06, .13]].forEach(([x, y]) => g.add(mesh(GEO.cylLo, MC('#facc15'), [x, y, -.03], [Math.PI / 2, 0, 0], [.025, .025, .025])));
  }
  function seatHeight(sc) { return sc >= 1 ? .46 : .46 + (1 - sc) * .38; }
  function buildChar(p, color, isMe, preview, spec) {
    const L = Object.assign({ tone: 1, hair: 'short', hc: 0, beard: 'none', glasses: false, outfit: 'tshirt', oc: -1, species: 'human', build: 'normal' }, p.look || {});
    const K = speciesKit(L, color);
    const sc = (SPECIES[L.species] || 1) * (L.species === 'human' ? (BUILD[L.build] || 1) : 1);
    const seatY = seatHeight(sc);
    const wide = L.species === 'human' && L.build === 'giant' ? 1.5 : L.species === 'pig' ? 1.4 : 1;
    const anchor = grp(); if (!preview) blob(anchor, [0, .006, 0], .62, .62, .5); const ch = { wide, uid: ++uidC, anchor, pid: p.id, color, L, isMe, sc, seatY, K, spec: !!spec, wobble: 0, walk: 0 };
    // krzesło / wysoki stołek
    if (!preview && !spec && L.species === 'genie') { // latający dywan zamiast krzesła
      texCache.rug2 = texCache.rug2 || canvasTex(256, 192, (g, w, h) => { g.fillStyle = '#9f1239'; g.fillRect(0, 0, w, h); g.strokeStyle = '#fbbf24'; g.lineWidth = 10; g.strokeRect(10, 10, w - 20, h - 20); g.lineWidth = 4; g.strokeRect(28, 28, w - 56, h - 56);
        g.fillStyle = '#1e3a8a'; g.beginPath(); g.moveTo(w / 2, 48); g.lineTo(w - 70, h / 2); g.lineTo(w / 2, h - 48); g.lineTo(70, h / 2); g.closePath(); g.fill(); g.fillStyle = '#fbbf24'; g.beginPath(); g.arc(w / 2, h / 2, 16, 0, 6.28); g.fill(); });
      const cp = grp([0, seatY - .02, -.06]); anchor.add(cp); ch.carpet = cp; ch.carpetY = seatY - .02;
      cp.add(mesh(GEO.box, M('#ffffff', { map: texCache.rug2, spec: .2 }), [0, 0, 0], null, [.62, .018, .5]));
      [-1, 1].forEach(sx => { for (let i = -2; i <= 2; i++) cp.add(mesh(GEO.cylLo, MC('#fbbf24'), [sx * .32, -.002, i * .1], [0, 0, Math.PI / 2], [.006, .05, .006])); }); }
    else if (!preview && !spec) { const wood = MC('#4a2a16', { spec: .15 }), stat = new Node();
      if (seatY > .52) { stat.add(mesh(GEO.cyl, MC('#7f1d1d', { spec: .4 }), [0, seatY - .03, -.02], null, [.2, .06, .2])); stat.add(mesh(GEO.cylLo, MC('#18181b', { spec: .8 }), [0, (seatY - .06) / 2, -.02], null, [.03, seatY - .06, .03]));
        stat.add(mesh(GEO.ring, MC('#18181b', { spec: .8 }), [0, seatY * .45, -.02], null, [.16, .5, .16])); stat.add(mesh(GEO.cyl, MC('#18181b'), [0, .015, -.02], null, [.2, .03, .2])); }
      else { stat.add(mesh(GEO.box, wood, [0, seatY - .025, -.05], null, [.44, .05, .42])); stat.add(mesh(GEO.box, wood, [0, seatY + .32, -.27], [-.08, 0, 0], [.44, .55, .05]));
        [[-.19, -.24], [.19, -.24], [-.19, .14], [.19, .14]].forEach(([x, z]) => stat.add(mesh(GEO.cylLo, wood, [x, (seatY - .05) / 2, z], null, [.022, seatY - .05, .022]))); }
      anchor.add(bake(stat, R)); }
    if (L.extra === 'skater' && !preview) { const sk = grp([.36, .02, -.12], [-.25, .25, -.22]); anchor.add(sk); ch.skate = sk; buildBoard(sk); }
    // ciało (początek = środek siedziska, skala gatunku)
    const body = grp([0, seatY, 0]); body.s = [sc, sc, sc]; anchor.add(body); ch.body = body;
    const thin = (K.thin ? .55 : 1) * wide, thick = wide > 1 ? 1.35 : 1;
    if (wide > 1 && !preview && !spec) anchor.children[0].s = [1.45, 1, 1.1];
    // nogi
    ch.legs = [-1, 1].map(side => { const hip = grp([side * .09 * (wide > 1 ? 1.3 : 1), .03, 0]); body.add(hip);
      hip.add(mesh(GEO.ballLo, K.leg, [0, 0, 0], null, [.075 * thin, .075, .075 * thin]));
      hip.add(mesh(GEO.cylLo, K.leg, [0, -LEG.thigh / 2, 0], null, [.07 * thin, LEG.thigh, .07 * thin]));
      const knee = grp([0, -LEG.thigh, 0]); hip.add(knee);
      knee.add(mesh(GEO.ballLo, K.leg, [0, 0, 0], null, [.066 * thin, .066, .066 * thin]));
      knee.add(mesh(GEO.cylLo, K.leg, [0, -LEG.shin / 2, 0], null, [.058 * thin, LEG.shin, .058 * thin]));
      knee.add(mesh(GEO.halfBall, K.foot, [0, -LEG.shin - .03, .045], null, [.065, .07, .12]));
      return { hip, knee }; });
    // tułów
    const torso = grp(); body.add(torso); ch.torso = torso;
    if (K.sp === 'banana') { // jeden gładki, wygięty banan (końce do przodu)
      const bp = BANANA_PATH(); GEO.banana = GEO.banana || tube(bp.path, bp.radii, 18);
      const bulk = grp(); torso.add(bulk); ch.bulk = bulk; // z pierwszej osoby banan jest chowany — kamera siedzi w jego środku
      bulk.add(mesh(GEO.banana, K.top, [0, 0, 0], null, [1, 1, 1]));
      const top = bp.path[bp.path.length - 1], bot = bp.path[0];
      bulk.add(mesh(GEO.cylLo, MC('#5b3a17'), [0, top[1] + .03, top[2] + .012], [.45, 0, 0], [.018, .07, .018]));
      bulk.add(mesh(GEO.ballLo, MC('#3f2a14'), [0, bot[1] - .004, bot[2] + .004], null, [.02, .02, .02])); }
    else if (K.sp === 'frog') { torso.add(mesh(GEO.ball, K.top, [0, .24, 0], null, [.24, .26, .2])); torso.add(mesh(GEO.ball, K.top, [0, .22, .07], null, [.17, .2, .14]));
      texCache.ksz = texCache.ksz || canvasTex(512, 96, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#db2777'; g.font = 'italic 900 60px system-ui,Segoe UI,Arial,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('KSIĘŻNICZKI', w / 2, h / 2 + 3); });
      torso.add(mesh(GEO.quad, M('#ffffff', { map: texCache.ksz, transparent: true, spec: .1 }), [0, .3, .206], [-.2, 0, 0], [.34, .064, 1])); }
    else if (K.sp === 'penguin') { torso.add(mesh(GEO.ball, K.top, [0, .26, 0], null, [.24, .32, .18])); torso.add(mesh(GEO.ball, MC('#f8fafc'), [0, .24, .07], null, [.17, .25, .13]));
      texCache.pl = texCache.pl || canvasTex(256, 96, (g, w, h) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h / 2); g.fillStyle = '#dc143c'; g.fillRect(0, h / 2, w, h / 2);
        g.font = '900 58px system-ui,Segoe UI,Arial,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 8; g.strokeStyle = '#111'; g.strokeText('POLSKI', w / 2, h / 2 + 3); g.fillStyle = '#fff'; g.fillText('POLSKI', w / 2, h / 2 + 3); });
      torso.add(mesh(GEO.quad, M('#ffffff', { map: texCache.pl, spec: .1 }), [0, .43, .19], [-.45, 0, 0], [.24, .085, 1])); }
    else if (K.sp === 'mosquito') { torso.add(mesh(GEO.ball, K.top, [0, .3, 0], null, [.11, .2, .1]));
      texCache.mq = texCache.mq || stripesTex('#44403c', '#e7e5e4'); torso.add(mesh(GEO.ball, M('#ffffff', { map: texCache.mq }), [0, .12, -.18], [-.9, 0, 0], [.1, .24, .1]));
      [-1, 1].forEach(sx => torso.add(mesh(GEO.quad, MC('#bae6fd', { transparent: true, alpha: .35, spec: .5 }), [sx * .16, .38, -.12], [.3, sx * .9, sx * .5], [.3, .14, 1]))); }
    else { torso.add(mesh(GEO.torso, K.top, [0, 0, 0], null, [thin, 1, .62 * (wide > 1 ? 1.3 : 1)]));
      if (wide > 1 && L.species === 'human') { // kark i plecy wyżej niż głowa
        const bulk = grp(); torso.add(bulk); ch.bulk = bulk; // z pierwszej osoby chowane, bo zasłaniają widok
        bulk.add(mesh(GEO.ball, K.top, [0, .6, -.1], null, [.26, .2, .17]));
        [-1, 1].forEach(sx => bulk.add(mesh(GEO.ball, K.top, [sx * .2, .54, -.04], null, [.17, .14, .15])));
        torso.add(mesh(GEO.ball, K.top, [0, .17, .1], null, [.19, .19, .17])); } }
    const oc = L.oc >= 0 ? H.OUTFIT_COLORS[L.oc] : H.CHEX[color];
    if (K.sp === 'human') {
      if (L.outfit === 'suit') { torso.add(mesh(GEO.box, MC('#f8fafc'), [0, .33, .111], null, [.1, .3, .01])); torso.add(mesh(GEO.box, MC(oc), [0, .31, .118], null, [.04, .26, .01])); [-1, 1].forEach(sx => torso.add(mesh(GEO.box, MC('#2b3242'), [sx * .065, .37, .114], [0, 0, sx * .35], [.04, .22, .01]))); }
      if (L.outfit === 'hoodie') { torso.add(mesh(GEO.ring, MC(oc), [0, .5, -.04], [.35, 0, 0], [.14, .9, .12])); torso.add(mesh(GEO.box, MC('#000000'), [0, .15, .111], null, [.2, .1, .006])); [-1, 1].forEach(sx => torso.add(mesh(GEO.cylLo, MC('#e5e7eb'), [sx * .035, .37, .115], null, [.006, .12, .006]))); }
      if (L.outfit === 'leather' && L.extra !== 'svmir') { torso.add(mesh(GEO.box, MC('#9ca3af', { spec: 1.5 }), [0, .27, .112], null, [.008, .42, .004])); [-1, 1].forEach(sx => torso.add(mesh(GEO.box, MC('#222222', { spec: 1 }), [sx * .08, .41, .113], [0, 0, sx * .5], [.05, .14, .006]))); }
      if ((L.outfit === 'tshirt' || L.outfit === 'tank') && L.extra !== 'gienek') torso.add(mesh(GEO.disc, MC('#ffffff'), [0, .34, .112], [Math.PI / 2, 0, 0], [.05, 1, .05]));
      if (K.tank) { [-1, 1].forEach(sx => { torso.add(mesh(GEO.ball, K.skin, [sx * .155, .43, 0], null, [.075, .1, .115])); torso.add(mesh(GEO.ball, K.skin, [sx * .07, .48, .02], [0, 0, sx * .5], [.05, .03, .1])); }); torso.add(mesh(GEO.ball, K.skin, [0, .46, .06], null, [.075, .07, .06])); }
      if (L.extra === 'wedkarz') { const vest = MC('#4d5a2a', { spec: .1 }); [-1, 1].forEach(sx => { torso.add(mesh(GEO.box, vest, [sx * .095, .3, .118], null, [.09, .3, .012])); torso.add(mesh(GEO.box, MC('#3a441f'), [sx * .095, .23, .126], null, [.07, .06, .01])); torso.add(mesh(GEO.box, MC('#3a441f'), [sx * .095, .36, .126], null, [.07, .05, .01])); }); }
      if (L.extra === 'gienek') { texCache.jer = texCache.jer || canvasTex(128, 128, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#ffffff'; g.font = '900 78px Arial Black,Arial,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.strokeStyle = '#111'; g.lineWidth = 6; g.strokeText('13', w / 2, h / 2 + 4); g.fillText('13', w / 2, h / 2 + 4); });
        torso.add(mesh(GEO.quad, M('#ffffff', { map: texCache.jer, transparent: true, spec: .1 }), [0, .29, .121], [-.05, 0, 0], [.13, .13, 1])); torso.add(mesh(GEO.quad, M('#ffffff', { map: texCache.jer, transparent: true, spec: .1 }), [0, .3, -.121], [0, Math.PI, 0], [.15, .15, 1]));
        [-1, 1].forEach(sx => torso.add(mesh(GEO.box, MC('#ffffff'), [sx * .1, .44, .1], [0, 0, sx * .45], [.03, .12, .01]))); }
      if (L.outfit === 'tank' || K.tank) torso.add(mesh(GEO.box, K.skin, [0, .47, .06], null, [.18, .06, .1]));
    }
    if (K.pigShirt) {
      texCache.balPrint2 = texCache.balPrint2 || canvasTex(512, 128, (g, w, h) => { g.clearRect(0, 0, w, h); g.font = '900 62px Arial,Helvetica,sans-serif'; g.textBaseline = 'middle';
        const full = g.measureText('BALENCIAGA').width, x0 = (w - full) / 2, xa = x0 + g.measureText('BAL').width, xb = x0 + g.measureText('BALEN').width, y = h / 2 + 4;
        g.fillStyle = '#111111'; g.fillText('BAL', x0, y); g.fillText('CIAGA', xb, y);
        const cx = (xa + xb) / 2, rx = (xb - xa) / 2 + 2; g.fillStyle = '#7fb032'; g.beginPath(); g.ellipse(cx, y - 2, rx, 30, 0, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.ellipse(cx + rx * .35, y + 30, 7, 14, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = '#a8d65a'; g.beginPath(); g.ellipse(cx - rx * .3, y - 12, rx * .35, 8, -.2, 0, Math.PI * 2); g.fill(); });
      torso.add(mesh(GEO.quad, M('#ffffff', { map: texCache.balPrint2, transparent: true, spec: .1, unlit: true }), [0, .38, .205], [-.62, 0, 0], [.28, .07, 1]));
      torso.add(mesh(GEO.ball, K.top, [0, .2, .04], null, [.27, .26, .22]));
      const tail = grp([0, .06, -.13]); torso.add(tail); tail.add(mesh(GEO.ring, K.skin, [0, 0, -.02], [Math.PI / 2, 0, 0], [.025, 1.5, .025])); }
    if (K.sp === 'cat' || K.sp === 'dog') { torso.add(mesh(GEO.ball, MC(K.sp === 'cat' ? '#f5f5f4' : '#e6c592'), [0, .3, .09], null, [.13, .18, .05])); const tail = grp([0, .03, -.12], [K.sp === 'cat' ? -1.9 : -2.2, 0, 0]); body.add(tail);
      tail.add(mesh(GEO.cylLo, K.top, [0, .14, 0], null, [.025, .28, .025])); if (K.sp === 'dog') tail.r = [-2.4, 0, 0]; }
    if (K.sp === 'fox') { torso.add(mesh(GEO.ball, MC('#fff7ed'), [0, .3, .09], null, [.13, .18, .05])); const tail = grp([0, .02, -.12], [-.6, 0, 0]); body.add(tail);
      tail.add(mesh(GEO.ball, K.top, [0, -.18, 0], null, [.09, .22, .09])); tail.add(mesh(GEO.ball, MC('#fff7ed'), [0, -.37, 0], null, [.06, .08, .06])); }
    if (K.sp === 'raven' || K.sp === 'crow') { torso.add(mesh(GEO.box, K.sp === 'crow' ? MC('#0f0f14') : K.top, [0, .02, -.17], [.5, 0, 0], [.26, .05, .22])); }
    if (K.sp === 'cow') torso.add(mesh(GEO.cylLo, MC('#fbbf24', { spec: 1.2 }), [0, .43, .12], null, [.035, .05, .035]));
    // ręce (skrzydła / kopytka u zwierzaków)
    const tn = K.thin ? .55 : thick;
    const GL = { bike: ['#111111', '#ffffff', 'BIKE'], zupreme: ['#1f2937', '#ef4444', 'ZUPREME'], abibas: ['#f8fafc', '#1d4ed8', 'ABIBAS'] }[L.gloves];
    let gloveM = null, gloveTag = null;
    if (GL) { gloveM = MC(GL[0], { spec: .5 }); const key = 'gl' + L.gloves; texCache[key] = texCache[key] || canvasTex(256, 96, (g, w, h) => { g.fillStyle = GL[0]; g.fillRect(0, 0, w, h);
        g.font = 'italic 900 ' + (GL[2].length > 5 ? 52 : 70) + 'px system-ui,Segoe UI,Arial,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = GL[1]; g.fillText(GL[2], w / 2, h / 2 + 3); });
      gloveTag = M('#ffffff', { map: texCache[key], spec: .3 }); }
    const handM = gloveM || K.hand;
    const arm = (side) => { const sh = grp([side * .22 * thin, .48, 0]); body.add(sh);
      sh.add(mesh(GEO.ballLo, K.up, [0, 0, 0], null, [.06 * tn * (wide > 1 ? 1.3 : 1), .06 * (wide > 1 ? 1.3 : 1), .06 * tn * (wide > 1 ? 1.3 : 1)]));
      sh.add(mesh(GEO.cylLo, K.up, [0, -.13, 0], null, [.048 * tn, .26, .048 * tn]));
      const el = grp([0, -.26, 0]); sh.add(el);
      el.add(mesh(GEO.ballLo, K.lo, [0, 0, 0], null, [.046 * tn, .046, .046 * tn]));
      el.add(mesh(GEO.cylLo, K.lo, [0, -.12, 0], null, [.042 * tn, .24, .042 * tn]));
      const wr = grp([0, -.245, 0]); el.add(wr); if (wide > 1) wr.s = [1.45, 1.45, 1.45];
      wr.add(mesh(GEO.ballLo, handM, [0, -.045, 0], null, [.04, .05, .02]));
      if (gloveM) { wr.add(mesh(GEO.cylLo, gloveM, [0, -.005, 0], null, [.036, .03, .028])); [1, -1].forEach(sz => wr.add(mesh(GEO.quad, gloveTag, [0, -.045, sz * .021], [0, sz > 0 ? 0 : Math.PI, Math.PI / 2], [.06, .022, 1]))); }
      const fingers = FINGERS_X.map((fx, i) => { const f = grp([-fx * side, -.08, 0]); wr.add(f); f.add(mesh(GEO.box, handM, [0, -.024, 0], null, [.016, i === 1 || i === 2 ? .052 : .044, .018])); return f; });
      const th = grp([-side * .04, -.03, .005]); wr.add(th); th.add(mesh(GEO.box, handM, [0, -.022, 0], null, [.018, .044, .018]));
      return { sh, el, wr, fingers, th, side }; };
    ch.armR = arm(-1); ch.armL = arm(1);
    if (L.extra === 'svmir') { const el = ch.armL.el, gold = MC('#d4af37', { spec: 2.5 }), r = .05 * tn;
      el.add(mesh(GEO.cyl, gold, [0, -.2, 0], null, [r, .03, r]));
      const fc = grp([r, -.2, 0], [0, 0, -Math.PI / 2]); el.add(fc);
      fc.add(mesh(GEO.cyl, gold, [0, .004, 0], null, [.028, .008, .028]));
      const face = mesh(GEO.cyl, MC('#1e3a8a', { spec: 3, emis: [.05, .08, .2] }), [0, .009, 0], null, [.022, .004, .022]); fc.add(face); ch.watch = face; }
    if (K.genie) { ch.legs.forEach(l => { l.hip.visible = false; });
      const path = [], radii = []; for (let i = 0; i <= 12; i++) { const u = i / 12; path.push([0, .05 - u * .16, -.02 + Math.sin(u * 2.4) * .2]); radii.push(.17 * (1 - u) + .015); }
      body.add(mesh(tube(path, radii, 16), K.skin, [0, 0, 0]));
      [-1, 1].forEach(sx => { const a = sx > 0 ? ch.armL : ch.armR; a.el.add(mesh(GEO.cyl, MC('#fbbf24', { spec: 2.2 }), [0, -.205, 0], null, [.05, .035, .05])); }); }
    // głowa
    const neck = grp([0, .53, 0]); body.add(neck); ch.neck = neck;
    if (K.sp === 'banana') { } else if (K.sp === 'pig') neck.add(mesh(GEO.ball, K.skin, [0, .01, .01], null, [.11, .07, .1])); else if (K.sp !== 'mosquito') neck.add(mesh(GEO.cylLo, K.neck, [0, .03, 0], null, [.05, .08, .05]));
    else { neck.add(mesh(GEO.cylLo, K.neck, [0, .09, 0], null, [.016, .22, .016])); neck.add(mesh(GEO.ballLo, K.neck, [0, -.01, 0], null, [.03, .025, .03])); }
    const head = grp([0, K.sp === 'mosquito' ? .19 : K.sp === 'pig' ? .0 : .07, 0]); neck.add(head); ch.head = head;
    const hc = grp([0, .13, 0]); head.add(hc); ch.hc = hc;
    buildHead(ch, hc, K, L);
    if (isMe && !preview) head.visible = false;
    ch.look = { y: 0, p: 0, ty: 0, tp: 0 }; ch.jerk = { yaw: 0, pitch: 0 }; ch.gestId = 0; ch.mood = null;
    if (spec || preview) { ch.standing = true; legsTo(ch, 'stand', 1); body.p = [0, STAND_H * sc, 0]; } else sitPose(ch);
    restArms(ch);
    if (!preview) { const lab = document.createElement('div'); lab.className = 'lab3d'; lab.innerHTML = '<div class="bub"></div><div class="nm"></div><div class="st"></div>'; labelsEl.appendChild(lab); ch.label = lab; if (isMe) lab.style.display = 'none'; }
    setFace(ch, 'idle');
    return ch;
  }
  function buildHead(ch, hc, K, L) {
    const sp = K.sp; const faceM = mat({ color: [1, 1, 1], transparent: true, spec: 0, order: 1 }); ch.faceM = faceM;
    const addFace = (s, p) => hc.add(mesh(GEO.face, faceM, p || [0, 0, 0], null, s));
    if (sp === 'human') {
      hc.add(mesh(GEO.ball, K.skin, [0, 0, 0], null, [.12, .135, .12]));
      [-1, 1].forEach(sx => hc.add(mesh(GEO.ballLo, K.skin, [sx * .12, 0, -.005], null, [.025, .035, .02])));
      hc.add(mesh(GEO.ballLo, K.skin, [0, -.012, .118], null, [.016, .02, .016]));
      if (L.extra === 'svmir') { // kolorowa kominiarka z wycięciem na oczy
        // biała kominiarka z czarnymi detalami (paski przy otworze i ściągacz)
        texCache.bal2 = texCache.bal2 || canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#a9a6d8'; g.fillRect(0, 0, w, h);
          g.fillStyle = 'rgba(60,50,120,.1)'; for (let x = 0; x < w; x += 4) g.fillRect(x, 0, 1, h); g.fillStyle = 'rgba(255,255,255,.06)'; for (let y = 0; y < h; y += 6) g.fillRect(0, y, w, 1); }, { repeat: true });
        const lil = M('#ffffff', { map: texCache.bal2, spec: .1 });
        hc.add(mesh(GEO.ball, lil, [0, .004, -.002], null, [.128, .143, .128]));
        hc.add(mesh(GEO.face, K.skin, [0, .015, 0], null, [.1295, .045, .1295]));
        hc.add(mesh(GEO.cylLo, lil, [0, -.15, 0], null, [.052, .1, .052]));
        [-1, 1].forEach(sx => hc.add(mesh(GEO.ballLo, lil, [sx * .121, 0, -.005], null, [.03, .04, .026])));
        const gold = MC('#d4af37', { spec: 2.5 });
        for (let k = 0; k < 7; k++) { const a = -1.1 + k * .37; hc.add(mesh(GEO.ballLo, gold, [Math.sin(a) * .127, Math.cos(a) * .142 + .004, -.012], null, [.009, .009, .009])); }
        addFace([.132, .147, .132]); return; }
      if (L.extra === 'skater') { const hp = MC('#111111', { spec: .8 }), red = MC('#dc2626', { spec: .6 });
        hc.add(mesh(GEO.box, hp, [0, .148, 0], null, [.25, .02, .035])); [-1, 1].forEach(sx => { hc.add(mesh(GEO.box, hp, [sx * .132, .08, 0], null, [.02, .13, .03]));
          hc.add(mesh(GEO.cyl, hp, [sx * .132, 0, 0], [0, 0, Math.PI / 2], [.05, .045, .05])); hc.add(mesh(GEO.cyl, red, [sx * .157, 0, 0], [0, 0, Math.PI / 2], [.035, .006, .035])); }); }
      if (L.extra === 'wedkarz') { const ol = MC('#6b7a3a', { spec: .1 }); hc.add(mesh(GEO.cyl, ol, [0, .105, -.005], null, [.115, .06, .115])); hc.add(mesh(GEO.cyl, ol, [0, .08, -.005], [-.08, 0, 0], [.175, .008, .175]));
        hc.add(mesh(GEO.cyl, MC('#3f4a1f'), [0, .09, -.005], null, [.117, .012, .117])); hc.add(mesh(GEO.box, MC('#f59e0b', { spec: 1 }), [.08, .11, .07], [0, .4, .3], [.02, .008, .03])); }
      if (L.extra === 'anglik') hc.add(mesh(GEO.capHair, MC('#2b2522', { spec: .05 }), [0, .045, -.02], [.5, 0, 0], [.1215, .11, .1225]));
      addFace([.1225, .1375, .1225]);
      const hm = MC(H.HCOL[L.hc] || H.HCOL[0], { spec: .25 }); buildHair(hc, L.hair, hm);
      if (L.beard === 'full') { hc.add(mesh(GEO.halfBall, hm, [0, -.055, .03], [Math.PI, 0, 0], [.1, .085, .095])); hc.add(mesh(GEO.box, MC('#7c2d12'), [0, -.045, .118], null, [.035, .008, .01])); }
      if (L.glasses) [-1, 1].forEach(sx => hc.add(mesh(GEO.ring, MC('#111111'), [sx * .045, .015, .118], [Math.PI / 2, 0, 0], [.032, 1.2, .028])));
      return;
    }
    if (sp === 'cow' || sp === 'bull') {
      hc.add(mesh(GEO.ball, K.skin, [0, 0, 0], null, [.13, .13, .13]));
      hc.add(mesh(GEO.ball, MC(sp === 'cow' ? '#f9a8d4' : '#a16207'), [0, -.05, .1], null, [.09, .065, .07]));
      [-1, 1].forEach(sx => { hc.add(mesh(GEO.ballLo, MC('#1c1917'), [sx * .03, -.045, .165], null, [.012, .016, .01]));
        hc.add(mesh(GEO.ball, K.skin, [sx * .15, .03, -.01], [0, 0, sx * .6], [.06, .025, .035]));
        hc.add(mesh(GEO.cone, MC(sp === 'cow' ? '#fef3c7' : '#f5f5f4'), [sx * (sp === 'bull' ? .14 : .09), .12, 0], [0, 0, -sx * (sp === 'bull' ? 1.1 : .5)], sp === 'bull' ? [.035, .16, .035] : [.025, .08, .025])); });
      if (sp === 'bull') hc.add(mesh(GEO.ring, MC('#fbbf24', { spec: 1.8 }), [0, -.105, .162], [Math.PI / 2 - .25, 0, 0], [.022, .35, .022]));
      addFace([.132, .132, .132], [0, .02, 0]); return;
    }
    if (sp === 'cat') {
      hc.add(mesh(GEO.ball, K.skin, [0, 0, 0], null, [.13, .12, .12]));
      hc.add(mesh(GEO.ball, MC('#f5f5f4'), [0, -.045, .09], null, [.07, .045, .05]));
      hc.add(mesh(GEO.ballLo, MC('#f472b6'), [0, -.022, .135], null, [.014, .01, .01]));
      [-1, 1].forEach(sx => { hc.add(mesh(GEO.cone, K.skin, [sx * .08, .12, 0], [0, 0, -sx * .3], [.05, .09, .03])); hc.add(mesh(GEO.cone, MC('#f9a8d4'), [sx * .082, .12, .012], [0, 0, -sx * .3], [.025, .05, .01]));
        for (let w = -1; w <= 1; w++) hc.add(mesh(GEO.cylLo, MC('#f5f5f4'), [sx * .1, -.04 + w * .012, .1], [0, 0, Math.PI / 2 + w * .15 * sx], [.002, .11, .002])); });
      // okulary przeciwsłoneczne
      const gl = grp([0, .018, .118]); hc.add(gl); ch.shades = gl;
      [-1, 1].forEach(sx => gl.add(mesh(GEO.box, MC('#0a0a0a', { spec: 2 }), [sx * .045, 0, 0], null, [.07, .035, .012])));
      gl.add(mesh(GEO.box, MC('#0a0a0a', { spec: 2 }), [0, .012, .002], null, [.17, .01, .01]));
      addFace([.132, .122, .122]); return;
    }
    if (sp === 'banana') { // twarz nisko na samym bananie
      const bp = BANANA_PATH(), k = 11, c = bp.path[k], r = bp.radii[k] + .006, a = bp.path[k - 1], b = bp.path[k + 1], tilt = Math.atan2(b[2] - a[2], b[1] - a[1]);
      ch.torso.add(mesh(GEO.face, faceM, c, [-tilt, 0, 0], [r * 1.06, r * 1.3, r * 1.06])); return;
    }
    if (sp === 'frog') {
      hc.add(mesh(GEO.ball, K.skin, [0, 0, 0], null, [.15, .1, .13]));
      [-1, 1].forEach(sx => { hc.add(mesh(GEO.ball, K.skin, [sx * .07, .08, .04], null, [.05, .05, .05])); hc.add(mesh(GEO.ball, MC('#ffffff'), [sx * .07, .09, .07], null, [.038, .038, .03])); hc.add(mesh(GEO.ballLo, MC('#111111'), [sx * .07, .09, .098], null, [.018, .02, .01])); });
      hc.add(mesh(GEO.ball, MC('#f9a8d4'), [-.08, -.03, .1], null, [.025, .015, .01])); hc.add(mesh(GEO.ball, MC('#f9a8d4'), [.08, -.03, .1], null, [.025, .015, .01]));
      hc.add(mesh(GEO.box, MC('#14532d'), [0, -.035, .125], [0, 0, 0], [.12, .008, .01]));
      ch.faceM = null; return;
    }
    if (sp === 'genie') { // dżin: turban z klejnotem, złoty kolczyk
      hc.add(mesh(GEO.ball, K.skin, [0, 0, 0], null, [.12, .135, .12]));
      [-1, 1].forEach(sx => hc.add(mesh(GEO.ballLo, K.skin, [sx * .12, 0, -.005], null, [.025, .04, .02])));
      hc.add(mesh(GEO.ballLo, K.skin, [0, -.012, .118], null, [.018, .022, .018]));
      const tb = MC('#f5f5f4', { spec: .3 }); hc.add(mesh(GEO.ball, tb, [0, .112, -.014], null, [.126, .07, .122])); hc.add(mesh(GEO.ring, tb, [0, .085, -.006], [-.15, 0, 0], [.118, .28, .118]));
      hc.add(mesh(GEO.ballLo, MC('#dc2626', { spec: 2.5, emis: [.15, 0, 0] }), [0, .1, .126], null, [.016, .02, .01])); hc.add(mesh(GEO.cone, tb, [0, .175, -.03], null, [.025, .05, .025]));
      hc.add(mesh(GEO.ring, MC('#fbbf24', { spec: 2.5 }), [.125, -.05, .005], [0, 0, Math.PI / 2], [.016, .12, .016]));
      addFace([.1225, .1375, .1225]); return;
    }
    if (sp === 'pig') { // Patryk
      hc.add(mesh(GEO.ball, K.skin, [0, -.01, 0], null, [.15, .135, .135])); hc.add(mesh(GEO.ball, K.skin, [0, -.075, .03], null, [.13, .07, .11]));
      hc.add(mesh(GEO.cyl, MC('#f08aa3', { spec: .4 }), [0, -.03, .125], [Math.PI / 2, 0, 0], [.05, .05, .038]));
      [-1, 1].forEach(sx => { hc.add(mesh(GEO.ballLo, MC('#7a2e40'), [sx * .016, -.03, .151], null, [.008, .011, .004]));
        hc.add(mesh(GEO.cone, K.skin, [sx * .085, .1, .02], [.5, 0, -sx * .4], [.045, .07, .02])); });
      addFace([.153, .138, .138], [0, .005, 0]); return;
    }
    if (sp === 'dog') { // dog niemiecki: płowy, czarna maska, długi pysk, opadające uszy, czerwona obroża
      const mask = MC('#2a1f16', { spec: .3 });
      hc.add(mesh(GEO.ball, K.skin, [0, .01, -.01], null, [.115, .13, .125]));
      hc.add(mesh(GEO.ball, mask, [0, -.035, .1], null, [.068, .062, .11]));
      hc.add(mesh(GEO.ball, mask, [0, .005, .07], null, [.075, .05, .07]));
      hc.add(mesh(GEO.ballLo, MC('#0c0a09', { spec: 1.2 }), [0, -.005, .205], null, [.03, .02, .018]));
      [-1, 1].forEach(sx => { hc.add(mesh(GEO.ball, MC('#3f2d1d'), [sx * .108, .03, -.005], [0, 0, sx * .28], [.028, .085, .055])); });
      ch.neck.add(mesh(GEO.ring, MC('#dc2626', { spec: .6 }), [0, .03, 0], null, [.058, 1.6, .058]));
      ch.neck.add(mesh(GEO.ballLo, MC('#facc15', { spec: 2 }), [0, .005, .062], null, [.012, .016, .008]));
      addFace([.122, .132, .132], [0, .03, .005]); return;
    }
    if (sp === 'penguin') {
      hc.add(mesh(GEO.ball, K.skin, [0, 0, 0], null, [.13, .13, .13]));
      [-1, 1].forEach(sx => hc.add(mesh(GEO.ball, MC('#f8fafc'), [sx * .045, .01, .085], null, [.05, .06, .05])));
      hc.add(mesh(GEO.cone, MC('#f97316'), [0, -.02, .15], [Math.PI / 2, 0, 0], [.03, .07, .025]));
      addFace([.134, .134, .134]); return;
    }
    if (sp === 'fox') {
      hc.add(mesh(GEO.ball, K.skin, [0, 0, 0], null, [.13, .125, .12]));
      hc.add(mesh(GEO.cone, K.skin, [0, -.03, .14], [Math.PI / 2, 0, 0], [.065, .13, .055]));
      hc.add(mesh(GEO.ball, MC('#fff7ed'), [0, -.06, .1], null, [.07, .04, .07]));
      hc.add(mesh(GEO.ballLo, MC('#111111'), [0, -.03, .21], null, [.018, .016, .016]));
      [-1, 1].forEach(sx => { hc.add(mesh(GEO.cone, K.skin, [sx * .08, .13, -.01], [0, 0, -sx * .25], [.045, .1, .025])); hc.add(mesh(GEO.cone, MC('#1c1917'), [sx * .087, .17, -.01], [0, 0, -sx * .25], [.02, .04, .012])); });
      addFace([.132, .127, .122], [0, .015, 0]); return;
    }
    if (sp === 'mosquito') {
      hc.add(mesh(GEO.ball, K.skin, [0, 0, 0], null, [.09, .085, .09]));
      ch.bugEyes = []; [-1, 1].forEach(sx => { const be = mesh(GEO.ball, MC('#dc2626', { spec: 1.6 }), [sx * .055, .02, .045], null, [.05, .055, .05]); hc.add(be); ch.bugEyes.push(be); hc.add(mesh(GEO.ballLo, MC('#ffffff', { unlit: true }), [sx * .07, .045, .085], null, [.012, .012, .012]));
        hc.add(mesh(GEO.cylLo, K.skin, [sx * .03, .1, .02], [-.4, 0, -sx * .4], [.005, .12, .005])); });
      hc.add(mesh(GEO.cylLo, MC('#292524', { spec: .5 }), [0, -.08, .13], [1.25, 0, 0], [.007, .22, .007]));
      ch.faceM = null; return;
    }
    if (sp === 'raven' || sp === 'crow') {
      hc.add(mesh(GEO.ball, MC('#0b0b10', { spec: 1 }), [0, 0, 0], null, [.12, .12, .125]));
      hc.add(mesh(GEO.cone, MC('#18181b', { spec: 1 }), [0, -.015, .16], [Math.PI / 2, 0, 0], [.045, sp === 'raven' ? .14 : .11, .035]));
      hc.add(mesh(GEO.box, MC('#0b0b10'), [0, .1, -.04], [-.4, 0, 0], [.02, .06, .06]));
      addFace([.124, .124, .129]); return;
    }
  }
  function buildHair(hc, h, m) {
    switch (h) {
      case 'short': hc.add(mesh(GEO.capHair, m, [0, .005, -.005], [-.25, 0, 0], [.128, .14, .13])); break;
      case 'afro': hc.add(mesh(GEO.ball, m, [0, .075, -.075], null, [.18, .16, .15])); for (let k = 0; k < 7; k++) { const a = -1.3 + k * .43; hc.add(mesh(GEO.ballLo, m, [Math.sin(a) * .14, .1 + Math.cos(a) * .03, Math.cos(a) * .05 - .02], null, [.06, .06, .06])); } break;
      case 'long': hc.add(mesh(GEO.capHair, m, [0, .005, -.005], [-.2, 0, 0], [.13, .145, .132])); hc.add(mesh(GEO.box, m, [0, -.09, -.06], null, [.25, .3, .1])); [-1, 1].forEach(sx => hc.add(mesh(GEO.box, m, [sx * .115, -.06, .01], null, [.03, .22, .1]))); break;
      case 'braids': hc.add(mesh(GEO.capHair, m, [0, .005, -.005], [-.2, 0, 0], [.128, .143, .13])); [-1, 1].forEach(sx => { for (let k = 0; k < 5; k++) hc.add(mesh(GEO.ballLo, m, [sx * .115, -.03 - k * .045, -.02], null, [.03, .03, .03])); }); break;
      case 'bun': hc.add(mesh(GEO.capHair, m, [0, .005, -.005], [-.25, 0, 0], [.128, .14, .13])); hc.add(mesh(GEO.ballLo, m, [0, .14, -.04], null, [.06, .06, .06])); break;
      case 'mohawk': hc.add(mesh(GEO.box, m, [0, .12, -.02], [-.2, 0, 0], [.03, .1, .2])); break;
      case 'curly': hc.add(mesh(GEO.capHair, m, [0, .005, -.005], [-.25, 0, 0], [.128, .14, .13])); for (let k = 0; k < 9; k++) { const a = k / 9 * Math.PI * 2; hc.add(mesh(GEO.ballLo, m, [Math.sin(a) * .1, .09, Math.cos(a) * .1 - .01], null, [.045, .045, .045])); } break;
    }
  }
  const faceCache = {};
  async function setFace(ch, mood) {
    if (mood === 'idle' && ch.L && ch.L.face && ch.L.face !== 'idle') mood = ch.L.face;
    else if (ch.K && ch.K.sp === 'banana' && mood === 'idle') mood = 'happy';
    if (!ch.faceM || ch.mood === mood) { ch.mood = mood; return; } ch.mood = mood;
    const key = JSON.stringify(ch.L) + mood;
    if (!faceCache[key]) faceCache[key] = svgToTexture(H.faceSVG(ch.L, mood, { mouth: ch.K.mouth }), 256);
    const t = await faceCache[key]; if (ch.mood === mood && ch.faceM) ch.faceM.map = t;
  }

  // ------------------------------------------------------------ pozy
  const POSE = { sit: [[-Math.PI / 2, 0, 0], [Math.PI / 2, 0, 0]], stand: [[0, 0, 0], [0, 0, 0]], squat: [[-1.3, 0, 0], [1.8, 0, 0]] };
  const SQUAT_H = LEG.thigh * Math.sin(1.3 - Math.PI / 2 + Math.PI / 2) * 0 + LEG.thigh * Math.cos(1.3) + LEG.shin * Math.cos(0.5) + LEG.foot;
  function sitPose(ch) { ch.legs.forEach(l => { l.hip.r = POSE.sit[0].slice(); l.knee.r = POSE.sit[1].slice(); }); }
  function legsTo(ch, name, k) { const [h, n] = POSE[name]; ch.legs.forEach(l => { l.hip.r = L3(l.hip.r, h, k); l.knee.r = L3(l.knee.r, n, k); }); }
  function restFor(ch, side) {
    if (ch.spec || ch.standing) return { sh: [.05, 0, side * -.12], el: [-.25, 0, 0], wr: [0, 0, 0], f: [.4, .4, .4, .4], th: [.3, 0, side * .4] };
    ch.restIk = ch.restIk || {};
    if (!ch.restIk[side]) { const sc = ch.sc; const P = ikArm(ch, side, [side * .17, (TOP + .06 - ch.seatY) / sc, .28 / sc], [0, -.06 * (ch.wide > 1 ? 1.45 : 1), 0], [-.12, 0, 0], { sh: [-.8, 0, 0], el: [-.9] });
      ch.restIk[side] = { sh: P.sh, el: P.el, wr: [-.12, 0, 0], f: [.35, .35, .35, .35], th: [.3, 0, side * .5] }; }
    { const P = ch.restIk[side]; return { sh: P.sh.slice(), el: P.el.slice(), wr: P.wr.slice(), f: P.f.slice(), th: P.th.slice() }; }
    const dy = ch.seatY + .48 * ch.sc - TOP - .02; const a = Math.acos(Math.max(-1, Math.min(1, dy / (.26 * ch.sc)))); return { sh: [-a, 0, side * -.14], el: [-Math.PI / 2 + a, 0, 0], wr: [-.12, 0, 0], f: [.35, .35, .35, .35], th: [.3, 0, side * .5] }; }
  function hangArms(ch) { for (const a of [ch.armR, ch.armL]) { const P = { sh: [.05, 0, a.side * -.12], el: [-.2, 0, 0], wr: [0, 0, 0], f: [.4, .4, .4, .4], th: [.3, 0, a.side * .4] }; applyArm(a, P, P, 1); } }
  function restArms(ch) { for (const a of [ch.armR, ch.armL]) applyArm(a, restFor(ch, a.side), restFor(ch, a.side), 1); }
  function snapshotArm(a) { return { sh: a.sh.r.slice(), el: a.el.r.slice(), wr: a.wr.r.slice(), f: a.fingers.map(f => f.r[0]), th: (a.thL || a.th.r).slice() }; }
  function applyArm(a, A, B, k) { a.sh.r = L3(A.sh, B.sh, k); a.el.r = L3(A.el, B.el, k); a.wr.r = L3(A.wr, B.wr, k); { const t = L3(A.th, B.th, k); a.thL = t; a.th.r = [t[0], -t[1], -t[2]]; } a.fingers.forEach((f, i) => f.r = [lerp(A.f[i], B.f[i], k), 0, 0]); }
  const mirror = (P, side) => side < 0 ? P : { sh: [P.sh[0], -P.sh[1], -P.sh[2]], el: P.el, wr: [P.wr[0], -P.wr[1], -P.wr[2]], f: P.f, th: [P.th[0], -P.th[1], -P.th[2]] };

  // gesty (prawa ręka)
  const GEST = {
    thumb: { sh: [-2.3, 0, -.15], el: [-.85, 0, 0], wr: [0, -Math.PI / 2, 0], f: [1.75, 1.75, 1.75, 1.75], th: [-.15, 0, .35] },
    middle: { sh: [-2.3, 0, -.1], el: [-.85, 0, 0], wr: [0, Math.PI, 0], f: [1.7, 0, 1.7, 1.7], th: [1.2, 0, .4] },
    point: { sh: [-1.5, -.25, 0], el: [-.12, 0, 0], wr: [0, 0, 0], f: [0, 1.7, 1.7, 1.7], th: [1.1, 0, .4] },
    wave: { sh: [-2.5, 0, -.35], el: [-.55, 0, 0], wr: [0, 0, 0], f: [0, 0, 0, 0], th: [0, 0, -.9] },
    peace: { sh: [-2.3, 0, -.1], el: [-.85, 0, 0], wr: [0, 0, 0], f: [-.12, .12, 1.7, 1.7], th: [1.2, 0, .4] },
    fist: { sh: [-2.35, 0, -.2], el: [-1.0, 0, 0], wr: [0, 0, 0], f: [1.7, 1.7, 1.7, 1.7], th: [1.1, 0, .4] },
  };
  async function playGesture(ch, g) {
    let def = GEST[g];
    if (g === 'loser') def = Object.assign(ikArm(ch, -1, [.03, .8, .16], [0, -.07, 0], [0, 0, 0], { sh: [-2.2, 0, 0], el: [-1.6] }), { f: [1.7, 1.7, 1.7, 0], th: [0, 0, -1.3] });
    if (!def || ch.busy) return; const a = ch.armR; const id = ++ch.gestId; ch.armBusyUntil = performance.now() + 2500;
    const tgt = JSON.parse(JSON.stringify(def)); tgt.wr = def.wr.slice();
    if (ch.isMe && g !== 'point' && g !== 'loser') { tgt.sh = [-1.15, .35, -.15]; tgt.el = [-1.0, 0, 0]; tgt.wr = [.35, (g === 'middle' ? Math.PI : 0) + (g === 'thumb' ? -Math.PI / 2 : 0) - .5, 0]; }
    const from = snapshotArm(a), rest = restFor(ch, -1);
    await tween(280, k => { if (ch.gestId === id) applyArm(a, from, tgt, easeOut(k)); });
    await tween(1700, k => { if (ch.gestId !== id) return; const t = k * 1.7;
      if (g === 'wave') a.sh.r[2] = tgt.sh[2] + Math.sin(t * 14) * .35;
      else if (g === 'fist') a.el.r[0] = tgt.el[0] + Math.sin(t * 22) * .12;
      else if (g === 'point') a.sh.r[1] = tgt.sh[1] + Math.sin(t * 3) * .05;
      else a.sh.r[0] = tgt.sh[0] + Math.sin(t * 6) * .04; });
    if (ch.gestId !== id) return;
    const from2 = snapshotArm(a);
    await tween(350, k => { if (ch.gestId === id) applyArm(a, from2, rest, easeInOut(k)); });
  }

  // ------------------------------------------------------------ szlug (zapalniczka, palce, strzepywanie, gaszenie)
  // lewa ręka (side=1): palec wskazujący = fingers[3], środkowy = fingers[2]
  const CIG_F = [1.55, 1.55, .12, .12];
  // --- prosta kinematyka odwrotna ręki (pozycje w układzie ciała, bez skali)
  function rotv(r, v) { let [x, y, z] = v; let c = Math.cos(r[2]), s = Math.sin(r[2]); [x, y] = [c * x - s * y, s * x + c * y];
    c = Math.cos(r[0]); s = Math.sin(r[0]); [y, z] = [c * y - s * z, s * y + c * z]; c = Math.cos(r[1]); s = Math.sin(r[1]); [x, z] = [c * x + s * z, -s * x + c * z]; return [x, y, z]; }
  const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  function fkHand(P, tip) { return rotv(P.sh, add3([0, -.26, 0], rotv(P.el, add3([0, -.245, 0], rotv(P.wr, tip))))); }
  function shoulderOf(ch, side) { return [side * .22 * (ch.K.thin ? .55 : 1) * (ch.wide || 1), .48, 0]; }
  function ikArm(ch, side, targetBody, tip, wr, base, aim) {
    const sp = shoulderOf(ch, side), tgt = [targetBody[0] - sp[0], targetBody[1] - sp[1], targetBody[2] - sp[2]];
    let x = base ? [base.sh[0], base.sh[1], base.sh[2], base.el[0]] : [-1, 0, 0, -1.4];
    if (aim) x.push(wr[0], wr[2]);
    const cost = v => { const P = { sh: [v[0], v[1], v[2]], el: [v[3], 0, 0], wr: aim ? [v[4], 0, v[5]] : wr }; const h = fkHand(P, tip); const e = rotv(P.sh, [0, -.26, 0]);
      let ac = 0; if (aim) { const d = rotv(P.sh, rotv(P.el, rotv(P.wr, aim.axis))); ac = (1 - (d[0] * aim.dir[0] + d[1] * aim.dir[1] + d[2] * aim.dir[2])) * (aim.w || 1.5); }
      const nat = Math.max(0, Math.abs(v[2]) - .9) * 2 + Math.max(0, Math.abs(v[1]) - 1.2) * 2 + (aim ? Math.max(0, Math.abs(v[4]) - 1) + Math.max(0, Math.abs(v[5]) - 1) : 0);
      return Math.hypot(h[0] - tgt[0], h[1] - tgt[1], h[2] - tgt[2]) * 14 + ac + nat + Math.max(0, -e[0] * side - .02) * 3 + Math.max(0, e[1] + .05) * 1.5 + Math.max(0, v[3]) * 5 + Math.max(0, -v[3] - 2.6) * 5; };
    let c = cost(x), step = .5;
    for (let it = 0; it < 600 && step > 5e-4; it++) { let imp = false;
      for (let i = 0; i < x.length; i++) for (const d of [step, -step]) { const y = x.slice(); y[i] += d; const cy = cost(y); if (cy < c) { c = cy; x = y; imp = true; } }
      if (!imp) step *= .5; }
    return { sh: [x[0], x[1], x[2]], el: [x[3], 0, 0], wr: aim ? [Math.max(-1.2, Math.min(1.2, x[4])), 0, Math.max(-1.2, Math.min(1.2, x[5]))] : wr.slice() };
  }
  const TIP_FILTER = [.018, -.1, -.034], TIP_EMBER = [.018, -.1, .04], TIP_FLAME = [0, -.03, .022];
  function cigPoses(ch) {
    if (ch.cigP) return ch.cigP;
    const wrL = [-.35, 0, -.2];
    const mouthT = ch.isMe ? [.15, .5, .3] : [0, .68, .135];
    const AIM = { axis: [0, 0, 1], dir: ch.isMe ? [.25, .3, .92] : [.15, -.15, .98], w: 3 };
    const m = ikArm(ch, 1, mouthT, TIP_FILTER, wrL, { sh: [-1.2, -.4, -.3], el: [-2.0] }, AIM);
    const mouth = Object.assign(m, { f: CIG_F, th: [.7, 0, .5] });
    const sL = shoulderOf(ch, 1), ember = add3(sL, fkHand(mouth, TIP_EMBER));
    const l = ikArm(ch, -1, [ember[0], ember[1] - .035, ember[2]], TIP_FLAME, [0, 0, 0], { sh: [-1.2, .3, .3], el: [-1.9] });
    const light = Object.assign(l, { f: [1.6, 1.6, 1.6, 1.6], th: [-.35, 0, -.1] });
    let ash = null;
    if (!ch.spec) { const sc = ch.sc; const a = ikArm(ch, 1, [.36 / sc, (TOP + .035 - ch.seatY) / sc, .34 / sc], TIP_EMBER, [-.5, 0, 0], { sh: [-.6, 0, 0], el: [-.6] }, { axis: [0, 0, 1], dir: [0, -1, 0], w: 1 });
      ash = Object.assign(a, { f: CIG_F, th: [.7, 0, .5] }); }
    return ch.cigP = { mouth, light, ash };
  }
  async function armTo(ch, a, P, ms, ease) { const from = snapshotArm(a); await tween(ms, k => applyArm(a, from, P, (ease || easeInOut)(k))); }
  async function armToIdle(ch, a, P, ms, ease) { const from = snapshotArm(a); await tween(ms, k => { if (!ch.busy) applyArm(a, from, P, (ease || easeInOut)(k)); }); }
  async function waitFree(ch) { while (ch.busy && chars[ch.pid] === ch) await sleep(200); }
  function exhale(ch, n) { (async () => { for (let i = 0; i < n; i++) { const m = mouthPos(ch); if (!m) return; const yaw = ch.anchor.r[1] + ch.body.r[1];
    emit('smoke', m, [Math.sin(yaw) * .22 + (Math.random() - .5) * .06, .07, Math.cos(yaw) * .22 + (Math.random() - .5) * .06], 1.8, .03); await sleep(50); } })(); }
  async function smoke(ch) {
    if (ch.cig) return;
    const a = ch.armL, b = ch.armR, alive = () => chars[ch.pid] === ch;
    // szlug między palcem wskazującym i środkowym
    const cig = grp([.018, -.1, .004], [Math.PI / 2, 0, 0]); a.wr.add(cig);
    cig.add(mesh(GEO.cylLo, MC('#f5f5f4'), [0, .008, 0], null, [.0055, .058, .0055]));
    cig.add(mesh(GEO.cylLo, MC('#e9d7b0'), [0, -.03, 0], null, [.0058, .018, .0058]));
    cig.add(mesh(GEO.cylLo, MC('#9ca3af'), [0, .034, 0], null, [.0056, .004, .0056]));
    const emM = mat({ color: [.35, .33, .3], spec: 0 }); const ember = mesh(GEO.ballLo, emM, [0, .037, 0], null, [.0058, .006, .0058]); cig.add(ember);
    ch.cig = { node: cig, ember, emM, lit: false, puff: 0 };
    const hold = Object.assign({}, restFor(ch, 1), { f: CIG_F, th: [.7, 0, .5] });
    const { mouth, light, ash: ashP } = cigPoses(ch);
    try {
      await waitFree(ch); ++ch.gestId;
      // 1) szlug do ust, prawa ręka z zapalniczką
      const lighter = grp([0, -.075, .022]); b.wr.add(lighter);
      lighter.add(mesh(GEO.box, MC('#dc2626', { spec: .9 }), [0, 0, 0], null, [.022, .042, .013]));
      lighter.add(mesh(GEO.box, MC('#d1d5db', { spec: 1.5 }), [0, .026, 0], null, [.02, .01, .013]));
      const flame = mesh(GEO.ballLo, MC('#ffb347', { unlit: true, transparent: true, alpha: .9, fog: false }), [0, .045, 0], null, [.006, .014, .006]); flame.visible = false; lighter.add(flame);
      await Promise.all([armToIdle(ch, a, Object.assign({}, hold), 250), sleep(0)]);
      await Promise.all([armToIdle(ch, a, mouth, 550), armToIdle(ch, b, light, 650)]);
      // 2) odpalenie
      H.sfx.lighter && H.sfx.lighter();
      flame.visible = true; const t0 = performance.now();
      await tween(1000, k => { const f = 1 + Math.sin((performance.now() - t0) / 30) * .25 + Math.random() * .15; flame.s = [.006 * f, .014 * f, .006 * f];
        if (k > .45 && !ch.cig.lit) { ch.cig.lit = true; } });
      flame.visible = false; ch.cig.puff = 1;
      // 3) zapalniczka chowa się, pierwszy mach
      await armToIdle(ch, b, restFor(ch, -1), 450); b.wr.remove(lighter);
      await sleep(400); ch.cig.puff = 0;
      await armToIdle(ch, a, hold, 500); exhale(ch, 12);
      // 4) palenie: machy i strzepywanie popiołu
      const until = performance.now() + 28000;
      while (alive() && ch.cig && performance.now() < until) {
        await sleep(2200 + Math.random() * 1800); if (!alive() || !ch.cig) break; await waitFree(ch);
        if (Math.random() < .7) { await armToIdle(ch, a, mouth, 450); ch.cig.puff = 1; await sleep(850); ch.cig.puff = 0; await armToIdle(ch, a, hold, 500); exhale(ch, 10); }
        else { const w0 = a.wr.r.slice(); await tween(380, k => { if (!ch.busy) a.wr.r = [w0[0] + Math.sin(k * Math.PI * 4) * .35, w0[1], w0[2]]; });
          const e = xf(ch.cig.ember, [0, 0, 0]); for (let i = 0; i < 4; i++) emit('ash', e, [(Math.random() - .5) * .1, -.1, (Math.random() - .5) * .1], 1, .006); }
      }
      if (!alive() || !ch.cig) return;
      await waitFree(ch);
      // 5) gaszenie w popielniczce (przy stole) albo pod butem (widz)
      if (ashP) {
        await armToIdle(ch, a, ashP, 600); const w0 = a.wr.r.slice();
        await tween(500, k => { a.wr.r = [w0[0], w0[1] + Math.sin(k * Math.PI * 3) * .6, w0[2]]; });
        const e = xf(ch.cig.ember, [0, 0, 0]); for (let i = 0; i < 6; i++) emit('smoke', e, [(Math.random() - .5) * .04, .1, (Math.random() - .5) * .04], 1.2, .01); }
      else { const e = xf(ch.cig.ember, [0, 0, 0]); emit('ash', e, [0, -.3, 0], 1.2, .01); }
    } finally {
      if (ch.cig) { a.wr.remove(ch.cig.node); ch.cig = null; }
      if (alive() && !ch.busy) { armToIdle(ch, a, restFor(ch, 1), 450); }
    }
  }
  function mouthPos(ch) { if (!ch.hc) return null; return xf(ch.hc, [0, -.05, .14]); }

  // ------------------------------------------------------------ szklanka
  async function throwGlass(who, target) {
    const att = chars[who], vic = chars[target]; if (!att || !vic) return;
    if (vic.isMe) return; // trafiony nic nie widzi u siebie
    const b = att.armR;
    if (!att.busy) { att.armBusyUntil = performance.now() + 1000; const id = ++att.gestId, from = snapshotArm(b), back = { sh: [-2.6, 0, .25], el: [-1.4, 0, 0], wr: [-.4, 0, 0], f: [1.2, 1.2, 1.2, 1.2], th: [.8, 0, -.3] }, fwd = { sh: [-1.55, 0, -.1], el: [-.1, 0, 0], wr: [.3, 0, 0], f: [.1, .1, .1, .1], th: [0, 0, -.6] };
      await tween(260, k => { if (att.gestId === id) applyArm(b, from, back, easeOut(k)); });
      tween(140, k => { if (att.gestId === id) applyArm(b, back, fwd, k); }).then(() => tween(450, k => { if (att.gestId === id) applyArm(b, fwd, restFor(att, -1), easeInOut(k)); })); await sleep(90); }
    const g = grp(), lamp = att.K && att.K.genie, worm = att.L && att.L.extra === 'wedkarz';
    if (worm) { const pts = [], rad = []; for (let i = 0; i <= 14; i++) { const u = i / 14; pts.push([Math.sin(u * 7) * .025, 0, (u - .5) * .26]); rad.push(.016 * Math.sin(Math.PI * Math.min(.97, Math.max(.03, u))) + .004); }
      g.add(mesh(tube(pts, rad, 10), MC('#d9777a', { spec: .9 }), [0, .02, 0])); g.add(mesh(GEO.cyl, MC('#b85458'), [-.02, .02, .03], [Math.PI / 2, 0, 0], [.02, .012, .02])); }
    else
    if (lamp) { const gold = MC('#f5b70a', { spec: 2.8 }); g.add(mesh(GEO.ball, gold, [0, .03, 0], null, [.05, .028, .035])); g.add(mesh(GEO.cone, gold, [.065, .04, 0], [0, 0, -1.2], [.012, .05, .012]));
      g.add(mesh(GEO.ring, gold, [-.05, .035, 0], [Math.PI / 2, 0, 0], [.022, .5, .022])); g.add(mesh(GEO.cyl, gold, [0, .06, 0], null, [.02, .012, .02])); g.add(mesh(GEO.cyl, gold, [0, .006, 0], null, [.03, .012, .03])); }
    else { const glassM = mat({ color: [.85, .95, 1], transparent: true, alpha: .45, spec: 2 });
    g.add(mesh(GEO.glass, glassM)); g.add(mesh(GEO.cylLo, MC('#d97706', { transparent: true, alpha: .8 }), [0, .03, 0], null, [.026, .045, .026])); }
    scene.add(g); H.sfx.whoosh && H.sfx.whoosh();
    const p0 = xf(b.wr, [0, -.08, 0]);
    const dur = 520, ax = (Math.random() - .5) * 8, az = (Math.random() - .5) * 8;
    const t0 = performance.now();
    await tween(dur, k => { const p1 = xf(vic.hc, [0, .02, 0]); g.p = [lerp(p0[0], p1[0], k), lerp(p0[1], p1[1], k) + Math.sin(k * Math.PI) * .35, lerp(p0[2], p1[2], k)]; g.r = [ax * k, 0, az * k]; });
    vic.wobble = 1; H.sfx.clink && H.sfx.clink(); setFace(vic, 'shock'); setTimeout(() => { if (chars[vic.pid] === vic && !vic.busy2) setFace(vic, 'idle'); }, 1600);
    const hp = g.p.slice(); for (let i = 0; i < 6; i++) emit('drop', hp, [(Math.random() - .5) * 1.2, Math.random() * 1.2, (Math.random() - .5) * 1.2], .7, .012);
    // odbija się i spada na podłogę
    let v = [(Math.random() - .5) * 1.5, 1.2, (Math.random() - .5) * 1.5], pos = g.p.slice();
    await new Promise(res => { let last = performance.now(); const step = () => { const now = performance.now(), dt = Math.min(.04, (now - last) / 1000); last = now;
      v[1] -= 9.8 * dt; pos = [pos[0] + v[0] * dt, pos[1] + v[1] * dt, pos[2] + v[2] * dt]; g.p = pos; g.r = [g.r[0] + 9 * dt, 0, g.r[2] + 7 * dt];
      const onTable = Math.abs(pos[0]) < .83 && Math.abs(pos[2]) < .83, floor = onTable ? TOP + .01 : .02;
      if (pos[1] <= floor && v[1] < 0) { res(); return; } requestAnimationFrame(step); }; step(); });
    if (worm) { H.sfx.splat ? H.sfx.splat() : (H.sfx.plop && H.sfx.plop()); const p0 = g.p.slice(); g.p = [p0[0], Math.max(.02, p0[1]), p0[2]];
      (async () => { const t0 = performance.now(); while (performance.now() - t0 < 1800) { const t = (performance.now() - t0) / 1000; g.r = [0, g.r[1] + Math.sin(t * 14) * .03, 0]; g.s = [1, 1, 1 + Math.sin(t * 18) * .15]; await nextFrame(); } scene.remove(g); })(); return; }
    if (lamp) { H.sfx.clink && H.sfx.clink(); g.r = [0, g.r[1], 0];
      for (let i = 0; i < 10; i++) { const n = mesh(GEO.quad, mat({ color: [.6, .45, 1], map: smokeTex, transparent: true, alpha: .6, unlit: true, spec: 0, fog: false }), g.p.slice()); scene.add(n); parts.push({ n, v: [(Math.random() - .5) * .3, .2, (Math.random() - .5) * .3], life: 1.5, max: 1.5, size: .04, type: 'flour' }); }
      setTimeout(() => scene.remove(g), 2500); return; }
    H.sfx.shatter && H.sfx.shatter();
    for (let i = 0; i < 16; i++) emit('shard', g.p, [(Math.random() - .5) * 2, Math.random() * 1.5, (Math.random() - .5) * 2], .9, .01);
    scene.remove(g);
  }
  async function throwBooger(who, target) {
    const att = chars[who], vic = chars[target]; if (!att || !vic || vic.isMe) return;
    const b = att.armR; let ok = !att.busy;
    const blob = mesh(GEO.ballLo, MC('#84cc16', { spec: 1.6, emis: [.05, .12, 0] }), [0, 0, 0], null, [.012, .012, .012]);
    if (ok) { att.armBusyUntil = performance.now() + 2600; const id = ++att.gestId;
      const nose = ikArm(att, -1, [0, .71, .15], [0, -.13, 0], [0, 0, 0], { sh: [-2, 0, 0], el: [-2] }); Object.assign(nose, { f: [1.6, 1.6, 1.6, 0], th: [1.1, 0, .4] });
      const from = snapshotArm(b); await tween(320, k => { if (att.gestId === id) applyArm(b, from, nose, easeOut(k)); });
      for (let i = 0; i < 4; i++) { await tween(110, k => { if (att.gestId === id) b.fingers[3].r = [Math.sin(k * Math.PI) * .6, 0, 0]; }); }
      H.sfx.pick && H.sfx.pick(); b.fingers[3].add(blob); blob.p = [0, -.06, 0];
      const look = { sh: [-1.3, 0, .3], el: [-1.2, 0, 0], wr: [0, 0, 0], f: [1.6, 1.6, 1.6, .1], th: [.4, 0, -.2] };
      await tween(380, k => { if (att.gestId === id) applyArm(b, nose, look, easeInOut(k)); }); await sleep(450);
      const flick = { sh: [-1.5, 0, -.1], el: [-.3, 0, 0], wr: [.3, 0, 0], f: [1.6, 1.6, 1.6, 0], th: [-.3, 0, -.6] };
      await tween(120, k => { if (att.gestId === id) applyArm(b, look, flick, k); });
      tween(450, k => { if (att.gestId === id) applyArm(b, flick, restFor(att, -1), easeInOut(k)); }); }
    const p0 = ok ? xf(b.fingers[3], [0, -.06, 0]) : xf(att.hc, [0, -.05, .15]);
    if (blob.parent) blob.parent.remove(blob);
    blob.p = p0; scene.add(blob); H.sfx.whoosh && H.sfx.whoosh();
    await tween(480, k => { const p1 = xf(vic.hc, [0, .03, .1]); blob.p = [lerp(p0[0], p1[0], k), lerp(p0[1], p1[1], k) + Math.sin(k * Math.PI) * .25, lerp(p0[2], p1[2], k)]; });
    scene.remove(blob); H.sfx.splat && H.sfx.splat();
    const stuck = mesh(GEO.ballLo, MC('#84cc16', { spec: 1.6 }), [.03, .02, .118], null, [.025, .014, .01]); attachTemp(vic.hc, stuck, 4000);
    setFace(vic, 'shock'); vic.jerk.pitch = -.25; setTimeout(() => { if (chars[vic.pid] === vic && !vic.busy2) setFace(vic, 'idle'); }, 1600);
  }
  function pickChar(x, y) {
    const ray = R.ray(x, y); let best = null, bt = Infinity;
    for (const id in chars) { const ch = chars[id]; if (ch.isMe) continue; const t = raySphere(ray, xf(ch.hc, [0, 0, 0]), .2 * ch.sc + .05); if (t < bt) { bt = t; best = id; } }
    return best;
  }
  function aimTarget() {
    const w = R.canvas.clientWidth, h = R.canvas.clientHeight; let id = pickChar(w / 2, h / 2); if (id) return id;
    // bez trafienia celownikiem: najbliższa postać do środka ekranu
    let best = null, bd = 1e9; for (const k in chars) { const ch = chars[k]; if (ch.isMe) continue; const sp = R.project(xf(ch.hc, [0, 0, 0])); if (!sp || sp[2] > 1) continue;
      const d = Math.hypot(sp[0] - w / 2, sp[1] - h / 2); if (d < bd && d < Math.min(w, h) * .35) { bd = d; best = k; } }
    return best;
  }

  // ------------------------------------------------------------ widz chodzący po barze
  const OBST = [[-4.2, -3.6, .45], [-4.3, -2.6, .45], [4.2, 3.0, .45], [3.9, 4.4, .6], [-3.35, 3.35, .85]];
  function collide(x, z) {
    x = Math.max(-4.6, Math.min(4.6, x)); z = Math.max(-3.5, Math.min(4.6, z));
    const T = 1.35; if (Math.abs(x) < T && Math.abs(z) < T) { if (T - Math.abs(x) < T - Math.abs(z)) x = Math.sign(x || 1) * T; else z = Math.sign(z || 1) * T; }
    for (const [ox, oz, r] of OBST) { const dx = x - ox, dz = z - oz, d = Math.hypot(dx, dz); if (d < r) { x = ox + dx / (d || 1) * r; z = oz + dz / (d || 1) * r; } }
    return [x, z];
  }
  function walkAnim(ch, speed, t) {
    ch.walk = lerp(ch.walk, Math.min(1, speed / 1.2), .2);
    const sw = Math.sin(t / 140) * .55 * ch.walk;
    ch.legs[0].hip.r = [sw, 0, 0]; ch.legs[1].hip.r = [-sw, 0, 0];
    ch.legs[0].knee.r = [Math.max(0, -sw) * .9, 0, 0]; ch.legs[1].knee.r = [Math.max(0, sw) * .9, 0, 0];
    ch.body.p = [0, STAND_H * ch.sc + Math.abs(Math.sin(t / 140)) * .015 * ch.walk, 0];
    if (!ch.cig && !(ch.armBusyUntil > performance.now())) { ch.armR.sh.r = [sw * .5 + .05, 0, .12]; ch.armL.sh.r = [-sw * .5 + .05, 0, -.12]; }
  }
  function updateSpectators(dt, t) {
    for (const id in chars) { const ch = chars[id]; if (!ch.spec) continue;
      let speed = 0;
      if (ch.isMe && mode === 'play' && !dbgCam) {
        const f = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0), r = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
        const ry = specYaw; let x = ch.anchor.p[0], z = ch.anchor.p[2];
        if (f || r) { const n = Math.hypot(f, r), v = (keys.shift ? 2.6 : 1.5) * dt / n;
          x += (Math.sin(ry) * f - Math.cos(ry) * r) * v; z += (Math.cos(ry) * f + Math.sin(ry) * r) * v; [x, z] = collide(x, z); speed = keys.shift ? 2.6 : 1.5; posDirty = true; }
        ch.anchor.p = [x, 0, z]; ch.anchor.r = [0, specYaw, 0];
        ch.head.r = [Math.max(-.6, Math.min(.7, -camPitch * .8)), 0, 0];
        if (posDirty && t - posSentAt > 90) { posDirty = false; posSentAt = t; cb.onPos && cb.onPos(x, z, specYaw, camPitch); }
      } else if (ch.tgt) {
        const a = ch.anchor.p, k = Math.min(1, dt * 10), nx = lerp(a[0], ch.tgt.x, k), nz = lerp(a[2], ch.tgt.z, k);
        speed = Math.hypot(nx - a[0], nz - a[2]) / Math.max(dt, .001); ch.anchor.p = [nx, 0, nz];
        let dy = ch.tgt.y - ch.anchor.r[1]; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); ch.anchor.r = [0, ch.anchor.r[1] + dy * k, 0];
        ch.look.ty = 0; ch.look.tp = ch.tgt.p;
      }
      walkAnim(ch, speed, t);
    }
  }
  function setPos(pid, x, z, y, p) { const ch = chars[pid]; if (!ch || !ch.spec || ch.isMe) return; ch.tgt = { x, z, y, p }; if (!ch.placed) { ch.placed = true; ch.anchor.p = [x, 0, z]; ch.anchor.r = [0, y, 0]; } }

  // ------------------------------------------------------------ kamera i sterowanie
  function myChar() { return chars[myId] || null; }
  function camTarget(dt) {
    const portrait = R.canvas.clientWidth < R.canvas.clientHeight;
    const c = myChar();
    if (cinema && cineCam) { const C = cineCam(); if (!cineP) cineP = C.pos.slice(); const k = 1 - Math.pow(.03, dt || .016); cineP = cineP.map((v, i) => v + (C.pos[i] - v) * k);
      const v = [C.at[0] - cineP[0], C.at[1] - cineP[1], C.at[2] - cineP[2]]; return { pos: cineP.slice(), yaw: Math.atan2(-v[0], -v[2]) + camJerk * camJerkDir * .3, pitch: Math.atan2(v[1], Math.hypot(v[0], v[2])), fov: portrait ? 1.35 : 1.05 }; }
    cineP = null;
    if (mode === 'menu' || !c) { const ang = performance.now() / 1000 * .07 + .6, r = portrait ? 3.2 : 2.7;
      const pos = [Math.sin(ang) * r, 1.95, Math.cos(ang) * r], tgt = [0, TOP + .12, 0], d = [tgt[0] - pos[0], tgt[1] - pos[1], tgt[2] - pos[2]];
      return { pos, yaw: Math.atan2(-d[0], -d[2]), pitch: Math.atan2(d[1], Math.hypot(d[0], d[2])), fov: portrait ? 1.2 : .95 }; }
    const fov = portrait ? 1.35 : 1.12;
    if (c.spec) { const hp = xf(c.hc, [0, .02, .06]); return { pos: hp, yaw: specYaw + Math.PI, pitch: camPitch, fov }; }
    const hp = xf(c.hc, [0, .02, .06]);
    const bodyYaw = c.anchor.r[1] + c.body.r[1];
    c.camOut = false;
    if (c.busy2 && c.camSide) { const C = c.camSide(); if (!c.camSP) c.camSP = hp.slice(); const k = 1 - Math.pow(.02, dt || .016);
      c.camSP = c.camSP.map((v, i) => v + (C.pos[i] - v) * k); const v = [C.at[0] - c.camSP[0], C.at[1] - c.camSP[1], C.at[2] - c.camSP[2]];
      return { pos: c.camSP.slice(), yaw: Math.atan2(-v[0], -v[2]) + camJerk * camJerkDir * .3, pitch: Math.atan2(v[1], Math.hypot(v[0], v[2])), fov: Math.max(fov, 1.0) }; }
    if (c.busy2 && c.watch && (chars[c.watch.pid] === c.watch || (barman && c.watch === barman.ch))) { c.camOut = true; const d = SEATS[c.seat].dir; const big = Math.max(0, c.watch.sc - c.sc), bk = .62 + big * 1.1, up = .38 + big * .8; const pos = [hp[0] + d[0] * bk, Math.max(hp[1], EYE_Y) + up, hp[2] + d[1] * bk];
      const t = xf(c.watch.body, [0, .3, 0]), v = [t[0] - pos[0], t[1] - pos[1], t[2] - pos[2]];
      return { pos, yaw: Math.atan2(-v[0], -v[2]) + camJerk * camJerkDir * .5, pitch: Math.atan2(v[1], Math.hypot(v[0], v[2])) - (c.tilt || 0) * .5, fov: Math.max(fov, 1.15) }; }
    if (c.busy && c.camSide && !c.onTableWalk) { const C = c.camSide(); if (!c.camSP) c.camSP = hp.slice(); const k = 1 - Math.pow(.02, dt || .016);
      c.camSP = c.camSP.map((v, i) => v + (C.pos[i] - v) * k); const v = [C.at[0] - c.camSP[0], C.at[1] - c.camSP[1], C.at[2] - c.camSP[2]];
      return { pos: c.camSP.slice(), yaw: Math.atan2(-v[0], -v[2]) + camJerk * camJerkDir * .3, pitch: Math.atan2(v[1], Math.hypot(v[0], v[2])), fov: Math.max(fov, 1.0) }; }
    if (!c.camSide) c.camSP = null;
    if (c.busy && c.camLook) { const t = c.camLook(); if (c.camBack) { const u = [t[0] - hp[0], 0, t[2] - hp[2]], ul = Math.hypot(u[0], u[2]) || 1; hp[0] -= u[0] / ul * .45; hp[2] -= u[2] / ul * .45; hp[1] += .22; } const v = [t[0] - hp[0], t[1] - hp[1], t[2] - hp[2]];
      const wy = Math.atan2(-v[0], -v[2]), wp = Math.atan2(v[1], Math.hypot(v[0], v[2])); if (c.camLY == null) { c.camLY = wy; c.camLP = wp; }
      let dy = wy - c.camLY; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); const k = 1 - Math.pow(.004, dt || .016); c.camLY += dy * k; c.camLP += (wp - c.camLP) * k;
      return { pos: hp, yaw: c.camLY + camJerk * camJerkDir, pitch: c.camLP, fov }; }
    c.camLY = null;
    if (!c.busy && !c.busy2 && !c.duel) { const d = SEATS[c.seat].dir; const r = Math.hypot(hp[0], hp[2]); const want = Math.min(r, .93); hp[0] = d[0] * want; hp[2] = d[1] * want; hp[1] = EYE_Y; }
    if (portrait && !c.busy) { const d = SEATS[c.seat].dir; hp[0] += d[0] * .12; hp[2] += d[1] * .12; hp[1] += .16; }
    return { pos: hp, yaw: bodyYaw + Math.PI + camYaw + camJerk * camJerkDir + (c.busy && c.headOv ? c.headOv[1] : 0), pitch: camPitch + (portrait ? -.12 : 0) + (c.busy ? (c.camPitchAdd || 0) - (c.headOv ? c.headOv[0] : 0) : 0) - (c.tilt || 0) * .8 - (c.lean || 0) * 1.15, fov };
  }
  function updateCamera(dt) {
    if (dbgCam) { R.cam.pos = dbgCam.pos; R.cam.yaw = dbgCam.yaw; R.cam.pitch = dbgCam.pitch; R.cam.fov = dbgCam.fov || 0.9; return; }
    camJerk *= Math.pow(.02, dt);
    const T = camTarget(dt);
    if (camTrans) { const k = Math.min(1, (performance.now() - camTrans.t0) / camTrans.dur), e = easeInOut(k), F = camTrans.from;
      let dy = T.yaw - F.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      R.cam.pos = L3(F.pos, T.pos, e).map((v, i) => v + (i === 1 ? Math.sin(k * Math.PI) * .25 : 0)); R.cam.yaw = F.yaw + dy * e; R.cam.pitch = lerp(F.pitch, T.pitch, e); R.cam.fov = lerp(F.fov, T.fov, e);
      if (k >= 1) camTrans = null; return; }
    R.cam.pos = T.pos; R.cam.yaw = T.yaw; R.cam.pitch = T.pitch; R.cam.fov = T.fov * (mode === 'play' ? zoom : 1) * (1 - fovPunch * .35);
    fovPunch *= Math.pow(.25, dt);
  }
  function setMode(m) {
    if (m === mode) return;
    camTrans = { from: { pos: R.cam.pos.slice(), yaw: R.cam.yaw, pitch: R.cam.pitch, fov: R.cam.fov }, t0: performance.now(), dur: m === 'play' ? 2200 : 1200 };
    mode = m; if (m === 'menu') unlock(); else { camYaw = 0; camPitch = -.4; }
  }
  let dbgCam = null, pvYaw = null;
  function setupInput(canvas) {
    let down = null, moved = 0;
    canvas.addEventListener('pointerdown', e => { if (locked || mode !== 'play') return; down = { x: e.clientX, y: e.clientY, yaw: camYaw, pitch: camPitch, sy: specYaw }; moved = 0; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => { if (locked || !down) return; const dx = e.clientX - down.x, dy = e.clientY - down.y; moved = Math.max(moved, Math.hypot(dx, dy));
      if (moved > 6) { const s = 0.005 * R.cam.fov; if (isSpecMe()) specYaw = down.sy - dx * s; else camYaw = clampYaw(down.yaw - dx * s); camPitch = Math.max(-1.35, Math.min(1.25, down.pitch - dy * s)); lookDirty = true; posDirty = true; } });
    const up = e => { if (locked) return; if (down && moved <= 6) { const r = canvas.getBoundingClientRect(); const handled = click(e.clientX - r.left, e.clientY - r.top); if (!handled) cb.onCanvasClick && cb.onCanvasClick(); } down = null; };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', () => down = null);
    document.addEventListener('mousemove', e => { if (!locked) return; if (isSpecMe()) specYaw -= e.movementX * .0022; else camYaw = clampYaw(camYaw - e.movementX * .0022);
      camPitch = Math.max(-1.35, Math.min(1.25, camPitch - e.movementY * .0022)); lookDirty = true; posDirty = true; });
    canvas.addEventListener('mousedown', e => { if (!locked || e.button !== 0) return; click(R.canvas.clientWidth / 2, R.canvas.clientHeight / 2); });
    canvas.addEventListener('wheel', e => { if (mode !== 'play') return; e.preventDefault(); zoom = Math.max(.4, Math.min(1, zoom * (e.deltaY > 0 ? 1.1 : .9))); }, { passive: false });
    document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === canvas; cb.onLock && cb.onLock(locked); });
    document.addEventListener('pointerlockerror', () => { locked = false; cb.onLock && cb.onLock(false); });
    const kd = (e, v) => { const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) { keys = {}; return; } keys[e.key.toLowerCase()] = v; if (e.key === 'Shift') keys.shift = v; };
    document.addEventListener('keydown', e => kd(e, true)); document.addEventListener('keyup', e => kd(e, false)); window.addEventListener('blur', () => keys = {});
  }
  const isSpecMe = () => { const c = myChar(); return !!(c && c.spec); };
  const clampYaw = y => Math.max(-1.9, Math.min(1.9, y));
  function pickPawn(x, y) {
    const ray = R.ray(x, y); let best = null, bt = Infinity;
    if (movableColor != null) for (const i of movable) { const g = pawns[movableColor + '-' + i]; if (!g) continue; const w = g.worldPos(); const t = raySphere(ray, [w[0], w[1] + .03, w[2]], .05); if (t < bt) { bt = t; best = i; } }
    return best;
  }
  function click(x, y) {
    if (mode !== 'play') return false;
    const best = pickPawn(x, y);
    if (best != null) { cb.onPawn(movableColor, best); return true; }
    if (dice && dice.visible) { const w = dice.worldPos(); if (raySphere(R.ray(x, y), w, .06) < Infinity) { cb.onDice(); return true; } }
    return false;
  }

  // ------------------------------------------------------------ podgląd postaci na stole (menu)
  function preview(look, color) {
    const key = look ? JSON.stringify(look) + color : null;
    if (previewCh && previewCh.key === key) return;
    if (previewCh) { scene.remove(previewCh.anchor); previewCh = null; }
    if (!key) return;
    previewCh = buildChar({ id: '_pv', look }, color || 0, false, true); previewCh.key = key; hangArms(previewCh);
    previewCh.anchor.p = [0, TOP, 0]; previewCh.anchor.s = [.42, .42, .42]; scene.add(previewCh.anchor); setFace(previewCh, 'happy');
  }

  // ------------------------------------------------------------ synchronizacja
  function sync(state, me, rotation) {
    S = state; myId = me; const rotChanged = rot !== rotation; rot = rotation; phase = S.phase;
    if (edgeNote) { const st = SEATS[CORNER_SEAT[(NOTE_COLOR + rot) % 4]], d = st.dir, t = [-d[1], d[0]]; edgeNote.p = [-d[0] * .71 + t[0] * .63, TOP + .003, -d[1] * .71 + t[1] * .63]; edgeNote.r = [0, st.ry + Math.PI, 0]; edgeNote.visible = S.phase !== 'lobby'; }
    const want = {};
    for (const p of S.players) { const color = p.color != null ? p.color : p.predColor; if (color == null) continue;
      const seat = CORNER_SEAT[(color + rot) % 4]; const key = p.id + '|' + JSON.stringify(p.look) + '|' + color + '|' + seat + '|' + (p.id === myId);
      want[p.id] = key;
      if (!chars[p.id] || chars[p.id].key !== key) { if (chars[p.id]) dropChar(p.id); const ch = buildChar(p, color, p.id === myId); ch.key = key; ch.seat = seat;
        const st = SEATS[seat]; ch.anchor.p = st.p.slice(); ch.anchor.r = [0, st.ry, 0]; scene.add(ch.anchor); chars[p.id] = ch; } }
    for (const p of (S.specs || [])) { const key = 'spec|' + p.id + '|' + JSON.stringify(p.look) + '|' + (p.id === myId); want[p.id] = key;
      if (!chars[p.id] || chars[p.id].key !== key) { const old = chars[p.id]; const op = old ? old.anchor.p.slice() : null, oy = old ? old.anchor.r[1] : null; if (old) dropChar(p.id);
        const ch = buildChar(p, 0, p.id === myId, false, true); ch.key = key; scene.add(ch.anchor); chars[p.id] = ch;
        if (op) { ch.anchor.p = op; ch.anchor.r = [0, oy, 0]; ch.placed = true; }
        else if (p.pos) { ch.anchor.p = [p.pos.x, 0, p.pos.z]; ch.anchor.r = [0, p.pos.y, 0]; ch.placed = true; if (p.id === myId) specYaw = p.pos.y; }
        else if (p.id === myId) { const a = Math.random() * Math.PI * 2; const [x, z] = collide(Math.sin(a) * 2.6, Math.cos(a) * 2.6); ch.anchor.p = [x, 0, z]; specYaw = Math.atan2(-x, -z); ch.anchor.r = [0, specYaw, 0]; posDirty = true; }
        else { ch.anchor.p = [3, 0, 3]; } } }
    for (const id in chars) if (!want[id]) dropChar(id);
    buildTableTop(new Set(Object.values(chars).filter(c => !c.spec && c.wide > 1 && c.seat != null).map(c => c.seat)));
    for (let c = 0; c < 4; c++) { const p = S.players.find(x => x.color === c); const has = S.phase !== 'lobby' && S.tokens[c] && S.tokens[c].length;
      for (let i = 0; i < 4; i++) { const k = c + '-' + i, sk = p ? JSON.stringify([p.look.hat, p.look.pat]) : '';
        if (!has) { if (pawns[k]) { scene.remove(pawns[k]); delete pawns[k]; } continue; }
        if (!pawns[k] || pawns[k].sk !== sk) { if (pawns[k]) scene.remove(pawns[k]); const g = buildPawn(c, p ? p.look : {}); g.sk = sk; pawns[k] = g; scene.add(g); } } }
    if (S.phase !== 'lobby') placeAll(S.tokens);
    if (rotChanged) cb.needBoard && cb.needBoard();
    updateLabels(true);
  }
  function clearRoom() { for (const id in chars) dropChar(id); buildTableTop(new Set()); for (const k in pawns) { scene.remove(pawns[k]); delete pawns[k]; } S = null; hideDice(); }
  function dropChar(id) { const ch = chars[id]; scene.remove(ch.anchor); ch.label && ch.label.remove(); if (ch.cig) ch.cig = null; delete chars[id]; }
  function pawnSpot(tokens, c, i) {
    const p = tokens[c][i]; const [x, y] = H.tokenXY(c, p, i); let same = [];
    if (p !== -1 && p !== 56) for (let cc = 0; cc < 4; cc++) (tokens[cc] || []).forEach((q, j) => { if (q === -1 || q === 56) return; const [xx, yy] = H.tokenXY(cc, q, j); if (Math.abs(xx - x) < .01 && Math.abs(yy - y) < .01) same.push(cc * 4 + j); });
    let dx = 0, dy = 0, s = p === 56 ? .6 : 1;
    if (same.length > 1) { const j = same.indexOf(c * 4 + i), n = same.length; s = .78; dx = Math.cos(j / n * 2 * Math.PI) * .22; dy = Math.sin(j / n * 2 * Math.PI) * .22; }
    return { w: boardToWorld(x + dx, y + dy), s };
  }
  function placeAll(tokens) { for (const k in pawns) { const [c, i] = k.split('-').map(Number); if (!tokens[c] || !tokens[c].length) continue; pawns[k].visible = true; pawns[k].r = [0, 0, 0]; const { w, s } = pawnSpot(tokens, c, i); pawns[k].p = w; pawns[k].s = [.072 * s, .072 * s, .072 * s]; } }
  async function animMove(ev, prevTokens) {
    const tmp = prevTokens.map(a => a.slice()); const g = pawns[ev.color + '-' + ev.token]; if (!g) return;
    const steps = []; if (ev.from === -1) steps.push(0); else for (let p = ev.from + 1; p <= ev.to; p++) steps.push(p);
    for (const p of steps) { const a = g.p.slice(); tmp[ev.color][ev.token] = p; const { w, s } = pawnSpot(tmp, ev.color, ev.token); const sc = .072 * s;
      H.sfx.step && H.sfx.step();
      await tween(170, k => { g.p = [lerp(a[0], w[0], k), w[1] + Math.sin(k * Math.PI) * .06, lerp(a[2], w[2], k)]; g.s = [sc, sc * (1 + Math.sin(k * Math.PI) * .12), sc]; }); }
    placeAll(tmp);
  }
  async function animRoll(ev) {
    const ch = chars[ev.who]; if (!ch) return;
    const seat = SEATS[ch.seat], perp = [-seat.dir[1], seat.dir[0]], side = -.18 + (Math.random() - .5) * .2, fw = .62 + Math.random() * .06;
    const start = [seat.dir[0] * .85 + perp[0] * -.3, 1.02, seat.dir[1] * .85 + perp[1] * -.3];
    const end = [seat.dir[0] * fw + perp[0] * side, TOP + .025, seat.dir[1] * fw + perp[1] * side];
    const [frx, frz] = DICE_ORI[ev.roll]; const fry = Math.random() * Math.PI * 2;
    const sr = [frx + (Math.random() < .5 ? -1 : 1) * (Math.PI * 4 + Math.random()), fry + Math.PI * 3, frz + (Math.random() < .5 ? -1 : 1) * Math.PI * 4];
    dice.mat.map = diceFor(ev.who); dice.visible = true; dice.shadow.visible = true;
    if (!ch.busy) { const a = ch.armR, from = snapshotArm(a), id = ++ch.gestId, up = { sh: [-1.2, 0, .2], el: [-.4, 0, 0], wr: [0, 0, 0], f: [.2, .2, .2, .2], th: [.3, 0, -.5] };
      tween(200, k => { if (ch.gestId === id) applyArm(a, from, up, k); }).then(() => tween(300, k => { if (ch.gestId === id) applyArm(a, up, restFor(ch, -1), k); })); }
    await tween(720, k => { const e = easeOut(k), b = Math.abs(Math.sin(k * Math.PI * 2.2)) * (1 - k) * .12;
      dice.p = [lerp(start[0], end[0], e), lerp(start[1], end[1], Math.min(1, k * 1.6)) + b, lerp(start[2], end[2], e)];
      dice.r = [lerp(sr[0], frx, e), lerp(sr[1], fry, e), lerp(sr[2], frz, e)]; dice.shadow.p = [dice.p[0], TOP + .002, dice.p[2]]; });
    dice.r = [frx, fry, frz]; diceShownAt = performance.now();
    if (diceLabel) { diceLabel.textContent = ev.roll; diceLabel.classList.toggle('six', ev.roll === 6); diceLabel.style.display = 'block'; }
  }

  // ------------------------------------------------------------ scenki bicia
  // ------------------------------------------------------------ scenki bicia, pojedynek
  const KNEEL_H = LEG.thigh + .055;
  POSE.kneel = [[0, 0, 0], [Math.PI / 2, 0, 0]];
  POSE.bend = [[-.65, 0, 0], [0, 0, 0]];
  function worldToBody(ch, w) { const W = ch.body.world; const dx = w[0] - W[12], dy = w[1] - W[13], dz = w[2] - W[14]; const Y = ch.anchor.r[1] + ch.body.r[1]; const c = Math.cos(Y), s = Math.sin(Y);
    return [(c * dx - s * dz) / ch.sc, dy / ch.sc, (s * dx + c * dz) / ch.sc]; }
  function ikTo(ch, side, worldPt, tip, wr, base, extra) { const P = ikArm(ch, side, worldToBody(ch, worldPt), tip, wr || [0, 0, 0], base); return Object.assign(P, { f: [.3, .3, .3, .3], th: [.3, 0, side * .5] }, extra || {}); }
  const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));
  const SCN = {
    slap: { pose: 'kneel', dist: .72 }, eyes: { pose: 'kneel', dist: .72 }, cake: { pose: 'kneel', dist: .7 }, headlock: { pose: 'kneel', dist: .76 }, beer: { pose: 'sit', dist: 0 }, fork: { pose: 'sit', dist: 0 }, fish: { pose: 'sit', dist: 0 },
    pee: { pose: 'stand', dist: .5 }, dance: { pose: 'stand', dist: .66, back: true }, kick: { pose: 'stand', dist: .36 },
    poop: { pose: 'squat', dist: .69, back: true }, glock: { pose: 'sit', dist: 0 }, laser: { pose: 'sit', dist: 0 }, pizza: { pose: 'sit', dist: 0 }, snap: { pose: 'sit', dist: 0 }, leg: { pose: 'sit', dist: 0 }, sling: { pose: 'sit', dist: 0 }, hand: { pose: 'sit', dist: 0 }, skate: { pose: 'sit', dist: 0 }, ak: { pose: 'sit', dist: 0 }, verse: { pose: 'stand', dist: 0 }, ball: { pose: 'stand', dist: 0 }, fart: { pose: 'bend', dist: .66, back: true } };
  const poseH = (pose, sc) => (pose === 'kneel' ? KNEEL_H : pose === 'squat' ? SQUAT_H : STAND_H) * sc;
  function yawLocal(ch, from, to) { return Math.atan2(to[0] - from[0], to[2] - from[2]) - SEATS[ch.seat].ry; }
  function walkLegs(ch, k, n) { const sw = Math.sin(k * Math.PI * n) * .5; ch.legs[0].hip.r = [sw, 0, 0]; ch.legs[1].hip.r = [-sw, 0, 0];
    ch.legs[0].knee.r = [Math.max(0, -sw) * .8, 0, 0]; ch.legs[1].knee.r = [Math.max(0, sw) * .8, 0, 0]; ch.armL.sh.r = [-sw * .6, 0, -.1]; ch.armR.sh.r = [sw * .6, 0, .1]; }
  // wejście na stół i dojście do punktu (świat), patrzy na faceW
  async function goOnTable(ch, targetW, faceW, back) {
    const seat = SEATS[ch.seat], body = ch.body, sc = ch.sc;
    ch.sitP = ch.sitP || body.p.slice();
    const standFloor = [0, STAND_H * sc, -.32];
    await tween(380, k => { const e = easeInOut(k); legsTo(ch, 'stand', e); body.p = L3(ch.sitP, standFloor, e); });
    const edgeW = [seat.dir[0] * .62, TOP + STAND_H * sc, seat.dir[1] * .62], p1 = seatToLocal(seat, edgeW), p0 = body.p.slice();
    body.r = [0, 0, 0]; H.sfx.jump && H.sfx.jump();
    await tween(520, k => { body.p = [lerp(p0[0], p1[0], k), lerp(p0[1], p1[1], k) + Math.sin(k * Math.PI) * .38, lerp(p0[2], p1[2], k)]; legsTo(ch, k < .5 ? 'squat' : 'stand', .3); });
    const tW = [targetW[0], TOP + STAND_H * sc, targetW[2]], p2 = seatToLocal(seat, tW);
    // wysokie postacie idą bokiem, żeby nie wejść głową w lampę
    const segD = (() => { const ax = edgeW[0], az = edgeW[2], bx = tW[0] - ax, bz = tW[2] - az, l2 = bx * bx + bz * bz || 1, t = Math.max(0, Math.min(1, -(ax * bx + az * bz) / l2)); return Math.hypot(ax + bx * t, az + bz * t); })();
    let pts = [p1, p2];
    if (segD < .4 && TOP + (STAND_H + .95) * sc > 2.85) { const mx = (edgeW[0] + tW[0]) / 2, mz = (edgeW[2] + tW[2]) / 2; let nx = -(tW[2] - edgeW[2]), nz = tW[0] - edgeW[0]; const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
      if (nx * mx + nz * mz < 0) { nx = -nx; nz = -nz; } pts = [p1, seatToLocal(seat, [mx + nx * .5, tW[1], mz + nz * .5]), p2]; }
    let wy = 0, dur = 0;
    for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b2 = pts[i]; wy = Math.atan2(b2[0] - a[0], b2[2] - a[2]); body.r = [0, wy, 0];
      const len = Math.hypot(b2[0] - a[0], b2[2] - a[2]), d = Math.max(250, len / (.9 * Math.max(.7, sc)) * 1000); dur += d;
      if (len > .03) await tween(d, k => { body.p = [lerp(a[0], b2[0], k), a[1] + Math.abs(Math.sin(k * Math.PI * 6)) * .02, lerp(a[2], b2[2], k)]; walkLegs(ch, k, Math.max(2, Math.round(len * 8))); }); }
    let fy = yawLocal(ch, tW, faceW); if (back) fy += Math.PI;
    let d = fy - wy; d = Math.atan2(Math.sin(d), Math.cos(d));
    await tween(220, k => { body.r = [0, wy + d * k, 0]; legsTo(ch, 'stand', k); });
    ch.tableP = p2; ch.edgeP = p1; ch.pathBack = pts.slice().reverse(); ch.walkDur = dur; restArmsTo(ch, 150);
  }
  async function walkOnTable(ch, targetW, faceW, back) {
    const seat = SEATS[ch.seat], body = ch.body, sc = ch.sc, p1 = body.p.slice();
    const tW = [targetW[0], TOP + STAND_H * sc, targetW[2]], p2 = seatToLocal(seat, tW);
    const wy = Math.atan2(p2[0] - p1[0], p2[2] - p1[2]); body.r = [0, wy, 0];
    const len = Math.hypot(p2[0] - p1[0], p2[2] - p1[2]);
    if (len > .03) await tween(Math.max(300, len / (.9 * Math.max(.7, sc)) * 1000), k => { body.p = [lerp(p1[0], p2[0], k), p1[1] + Math.abs(Math.sin(k * Math.PI * 6)) * .02, lerp(p1[2], p2[2], k)]; walkLegs(ch, k, Math.max(2, Math.round(len * 8))); });
    let fy = yawLocal(ch, tW, faceW); if (back) fy += Math.PI; let d = fy - wy; d = Math.atan2(Math.sin(d), Math.cos(d));
    await tween(220, k => { body.r = [0, wy + d * k, 0]; legsTo(ch, 'stand', k); });
    ch.tableP = p2; restArmsTo(ch, 150);
  }
  async function goBack(ch) {
    const body = ch.body, sc = ch.sc, p2 = body.p.slice(), p1 = ch.edgeP;
    await tween(200, k => { legsTo(ch, 'stand', k); body.r = [lerp(body.r[0], 0, k), body.r[1], 0]; body.p = [p2[0], lerp(p2[1], p1[1], k), p2[2]]; });
    const pts = [body.p.slice()]; if (ch.pathBack && ch.pathBack.length === 3) pts.push(ch.pathBack[1]); pts.push(p1); ch.pathBack = null;
    for (let i = 1; i < pts.length; i++) { const a0 = pts[i - 1], b0 = pts[i], len = Math.hypot(b0[0] - a0[0], b0[2] - a0[2]); if (len < .03) continue;
      body.r = [0, Math.atan2(b0[0] - a0[0], b0[2] - a0[2]), 0];
      await tween(Math.max(250, len / (.9 * Math.max(.7, sc)) * 1000), k => { body.p = [lerp(a0[0], b0[0], k), p1[1] + Math.abs(Math.sin(k * Math.PI * 6)) * .02, lerp(a0[2], b0[2], k)]; walkLegs(ch, k, Math.max(2, Math.round(len * 8))); }); }
    body.r = [0, 0, 0]; const standFloor = [0, STAND_H * sc, -.32];
    await tween(480, k => { body.p = [lerp(p1[0], standFloor[0], k), lerp(p1[1], standFloor[1], k) + Math.sin(k * Math.PI) * .25, lerp(p1[2], standFloor[2], k)]; legsTo(ch, 'stand', 1); });
    await tween(360, k => { const e = easeInOut(k); legsTo(ch, 'sit', e); body.p = L3(standFloor, ch.sitP, e); });
  }
  async function restArmsTo(ch, ms) { const a = snapshotArm(ch.armR), b = snapshotArm(ch.armL), ra = restFor(ch, -1), rb = restFor(ch, 1); ra.sh = [0, 0, .15]; ra.el = [-.2, 0, 0]; rb.sh = [0, 0, -.15]; rb.el = [-.2, 0, 0];
    await tween(ms, k => { applyArm(ch.armR, a, ra, k); applyArm(ch.armL, b, rb, k); }); }
  async function settle(ch, pose, ms) { const body = ch.body, p = body.p.slice(), h = TOP + poseH(pose, ch.sc);
    const r0 = body.r.slice(), r1 = [pose === 'bend' ? .65 : 0, r0[1], 0];
    await tween(ms, k => { legsTo(ch, pose, k); body.p = [p[0], lerp(p[1], h, k), p[2]]; body.r = L3(r0, r1, k); }); }
  function attachTemp(parent, node, ms) { parent.add(node); setTimeout(() => parent.remove(node), ms); }
  function headPt(ch, l) { return xf(ch.hc, l); }
  function cough(vic, n) { (async () => { for (let i = 0; i < n; i++) { vic.jerk.pitch = .45; H.sfx.cough && H.sfx.cough(); await sleep(380); } })(); }
  // ---- fall z krzesłem (kopniak)
  // przewrócenie krzesła do tyłu: obrót wokół tylnych nóg (lokalnie z = -0.25)
  function tipChairSet(vic, th) { const st = SEATS[vic.seat], pz = -.25; vic.tilt = th;
    vic.anchor.p = seatToWorld(st, [0, pz * Math.sin(th), pz * (1 - Math.cos(th))]); vic.anchor.r = [th, st.ry, 0]; }

  let censorWatch = null, censorNode = null;
  function censorOff() { if (censorNode) censorNode.visible = false; }
  function updateCensor() {
    if (!censorWatch) return; const { att, vic } = censorWatch;
    const hip = xf(att.body, [0, -.02, .02]), head = xf(vic.hc, [0, -.03, .06]);
    const close = !vic.isMe && censorWatch.kind !== 'pee' && !(censorWatch.kind === 'eyes' && vic.isMe) && !(censorWatch.kind === 'slap' && !vic.isMe) && !(censorWatch.kind === 'dance' && vic.isMe) && Math.abs(hip[1] - head[1]) < .32 && Math.hypot(hip[0] - head[0], hip[2] - head[2]) < .5;
    if (!censorNode) { const tex = canvasTex(512, 160, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = '900 96px system-ui,Segoe UI,Arial,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('CENZURA', w / 2, h / 2 + 4); });
      censorNode = mesh(GEO.quad, M('#ffffff', { map: tex, unlit: true, fog: false, order: 5 }), [0, 0, 0], null, [.42, .13, 1]); scene.add(censorNode); }
    censorNode.visible = close;
    if (close) { const m = [(hip[0] + head[0]) / 2, (hip[1] + head[1]) / 2, (hip[2] + head[2]) / 2], c = R.cam.pos, d = [c[0] - m[0], c[1] - m[1], c[2] - m[2]], l = Math.hypot(d[0], d[1], d[2]) || 1, off = Math.min(.25, l * .4);
      censorNode.p = [m[0] + d[0] / l * off, m[1] + d[1] / l * off, m[2] + d[2] / l * off]; censorNode.r = [R.cam.pitch, R.cam.yaw, 0]; }
  }
  async function playScene(ev, victimColor) {
    const att = chars[ev.who]; const vicP = S && S.players.find(p => p.color === victimColor); const vic = vicP && chars[vicP.id];
    if (!att || !vic) return;
    const kind = SCN[ev.scene] ? ev.scene : 'slap', cfg = SCN[kind];
    inScene++; att.busy = true; vic.busy2 = true; vic.watch = att; ++att.gestId; ++vic.gestId;
    const meAtt = att.isMe, meVic = vic.isMe, vSeat = SEATS[vic.seat];
    if (cinema) { let corner = null; cineCam = () => { const a = xf(att.body, [0, .4, 0]), v = headPt(vic, [0, 0, 0]), m = [a[0] * .4 + v[0] * .6, Math.min(a[1], v[1]) + .02, a[2] * .4 + v[2] * .6];
        if (!corner) { let bd = -1e9; for (const cx of [-1, 1]) for (const cz of [-1, 1]) { const c = [cx * 1.75, cz * 1.75], da = Math.hypot(c[0] - a[0], c[1] - a[2]), dv = Math.hypot(c[0] - v[0], c[1] - v[2]), sc2 = (da + dv) * .5 - Math.abs(da - dv); if (sc2 > bd) { bd = sc2; corner = c; } } }
        return { pos: [corner[0], TOP + 1.25, corner[1]], at: m }; }; }
    const dist = cfg.dist - Math.max(0, att.sc - 1) * .12 * (att.wide || 1) - Math.max(0, vic.sc - 1) * .75 - ((vic.wide || 1) - 1) * .12;
    const targetW = [vSeat.dir[0] * dist, 0, vSeat.dir[1] * dist], faceW = [vSeat.p[0], 0, vSeat.p[2]];
    try {
      const seated = kind === 'glock' || kind === 'sling' || kind === 'hand' || kind === 'snap' || kind === 'leg' || kind === 'laser' || kind === 'pizza' || kind === 'beer' || kind === 'fish' || kind === 'fork' || kind === 'skate' || kind === 'ak';
      // po pojedynku zwycięzca stoi na stole: przy scenkach z podłogi albo z krzesła najpierw schodzi i siada
      if (att.onTable && (seated || kind === 'verse' || kind === 'ball')) { att.onTable = false; await restArmsTo(att, 150); await goBack(att); sitPose(att); restArms(att); att.body.r = [0, 0, 0]; }
      if (kind === 'verse' || kind === 'ball') { await sceneVerse(att, vic, meVic, kind === 'ball'); return; }
      if (kind === 'hand') { await sceneHand(att, vic, meVic); return; }
      if (kind === 'skate') { await sceneSkate(att, vic, meVic, ev, victimColor); return; }
      if (kind === 'ak') { await sceneAK(att, vic, meVic, ev, victimColor); return; }
      if (kind === 'fork') { await sceneFork(att, vic, meVic, ev, victimColor); return; }
      if (kind === 'fish') { await sceneFish(att, vic, meVic, ev, victimColor); return; }
      if (kind === 'beer') { await sceneTele(att, vic, meVic, ev, victimColor); return; }
      if (kind === 'pizza') { await scenePizza(att, vic, meVic, ev, victimColor); return; }
      if (kind === 'laser') { await sceneLaser(att, vic, meVic, ev, victimColor); return; }
      if (kind === 'snap') { await sceneSnap(att, vic, meVic, ev, victimColor); return; }
      if (kind === 'leg') { await sceneLeg(att, vic, meVic, ev, victimColor); return; }
      if (seated) { await seatedShot(att, vic, kind, ev, victimColor, meVic); return; }
      // zbijający w bićach na stole widzi akcję z boku (z pierwszej osoby za blisko i zasłania)
      // bijący i bity oglądają akcję na stole z tego samego rogu stołu
      const cornerCam = () => { const a = xf(att.body, [0, .4, 0]), v = headPt(vic, [0, 0, 0]), m = [a[0] * .35 + v[0] * .65, v[1] + .05, a[2] * .35 + v[2] * .65];
        if (!att.camCorner) { let bd = -1e9; for (const cx of [-1, 1]) for (const cz of [-1, 1]) { const c = [cx * 1.45, cz * 1.45], sc2 = Math.hypot(c[0] - a[0], c[1] - a[2]) - .6 * Math.hypot(c[0] - v[0], c[1] - v[2]); if (sc2 > bd) { bd = sc2; att.camCorner = c; } } }
        const best = att.camCorner; return { pos: [best[0], TOP + 1.05, best[1]], at: m }; };
      if (meAtt) att.camSide = cornerCam; if (meVic) vic.camSide = cornerCam;
      if (att.onTable) await walkOnTable(att, targetW, faceW, cfg.back); else await goOnTable(att, targetW, faceW, cfg.back);
      att.onTable = false;
      await settle(att, cfg.pose, 260);
      if (meAtt) att.camPitchAdd = -.35;
      setFace(att, 'angry'); setFace(vic, 'shock');
      await nextFrame(); await nextFrame();
      censorWatch = { att, vic, kind };
      const R_ = att.armR, L_ = att.armL;
      if (kind === 'slap') {
        const cheek = headPt(vic, [-.09, -.02, .04]);
        const hit = ikTo(att, -1, cheek, [0, -.05, 0], [0, 0, 0], null, { f: [0, 0, 0, 0], th: [0, 0, -.6] });
        const wind = Object.assign({}, hit, { sh: [hit.sh[0] - .1, hit.sh[1] - 1.3, hit.sh[2] - .4], el: [hit.el[0] * .4, 0, 0] });
        await armTo(att, R_, wind, 330, easeOut); await sleep(120); H.sfx.whoosh && H.sfx.whoosh();
        await tween(110, k => applyArm(R_, wind, hit, k * k));
        H.sfx.slap && H.sfx.slap(); vic.jerk.yaw = -1.1; vic.jerk.pitch = .1; setFace(vic, 'slapped');
        if (meVic) { vic.watch = null; camJerk = 1.25; camJerkDir = -1; cb.screenFx && cb.screenFx('slap'); } // widok z oczu: głowa leci w bok od ciosu
        await sleep(650); if (meVic) vic.watch = att;
      } else if (kind === 'eyes') {
        const eyes = headPt(vic, [0, .02, .1]), back = headPt(vic, [0, .02, .26]);
        const V = { f: [1.7, 1.7, 0, 0], th: [1.2, 0, -.4] };
        const ready = ikTo(att, -1, back, [0, -.17, 0], [0, 0, 0], null, V), poke = ikTo(att, -1, eyes, [0, -.17, 0], [0, 0, 0], ready, V);
        await armTo(att, R_, ready, 320, easeOut); await sleep(200);
        await tween(100, k => applyArm(R_, ready, poke, k)); H.sfx.poke && H.sfx.poke();
        vic.jerk.pitch = -.7; setFace(vic, 'slapped'); if (meVic) { cb.screenFx && cb.screenFx('eyes'); camJerk = .4; camJerkDir = 1; }
        await tween(200, k => applyArm(R_, poke, ready, k));
        if (!meVic) { // ofiara łapie się za oczy
          vic.armBusyUntil = performance.now() + 2600; const cover = { f: [.4, .4, .4, .4], th: [.4, 0, .2] };
          const cR = ikTo(vic, -1, headPt(vic, [-.04, .025, .13]), [0, -.07, 0], [0, 0, 0], { sh: [-1.6, 0, 0], el: [-1.8] }, cover), cL = ikTo(vic, 1, headPt(vic, [.04, .025, .13]), [0, -.07, 0], [0, 0, 0], { sh: [-1.6, 0, 0], el: [-1.8] }, cover);
          await Promise.all([armTo(vic, vic.armR, cR, 220, easeOut), armTo(vic, vic.armL, cL, 220, easeOut)]); bubble(vic.pid, '😵 MOJE OCZY', 1600);
          const tw = performance.now(); while (performance.now() - tw < 1300) { const w = Math.sin((performance.now() - tw) / 70) * .06; vic.jerk.yaw = w * 2; await nextFrame(); }
          Promise.all([armTo(vic, vic.armR, restFor(vic, -1), 400), armTo(vic, vic.armL, restFor(vic, 1), 400)]);
        } else await sleep(450);
        await sleep(250);
      } else if (kind === 'cake') {
        const cake = grp([0, -.1, .05], [Math.PI / 2, 0, 0]); cake.add(mesh(GEO.cyl, MC('#fde68a'), [0, 0, 0], null, [.065, .045, .065])); cake.add(mesh(GEO.cyl, MC('#fbcfe8'), [0, .03, 0], null, [.067, .016, .067])); cake.add(mesh(GEO.ballLo, MC('#dc2626'), [0, .045, 0], null, [.013, .013, .013]));
        R_.wr.add(cake);
        const face = headPt(vic, [0, 0, .12]), near = headPt(vic, [0, 0, .32]);
        const ready = ikTo(att, -1, near, [0, -.14, 0], [0, 0, 0], null, { f: [0, 0, 0, 0], th: [0, 0, -.6] }), push = ikTo(att, -1, face, [0, -.14, 0], [0, 0, 0], ready, { f: [0, 0, 0, 0], th: [0, 0, -.6] });
        await armTo(att, R_, ready, 380, easeOut); await sleep(250);
        await tween(130, k => applyArm(R_, ready, push, k)); H.sfx.splat && H.sfx.splat();
        R_.wr.remove(cake); const mask = grp([0, -.01, .125], [Math.PI / 2, 0, 0]); mask.add(mesh(GEO.cyl, MC('#fff7ed'), [0, 0, 0], null, [.11, .02, .11])); mask.add(mesh(GEO.cyl, MC('#fbcfe8'), [0, .012, 0], null, [.09, .01, .09]));
        attachTemp(vic.hc, mask, 5200); vic.jerk.pitch = -.4;
        if (meVic) { cb.screenFx && cb.screenFx('cake'); camJerk = .3; }
        for (let i = 0; i < 10; i++) emit('shard', face, [(Math.random() - .5) * 1.2, Math.random() * 1, (Math.random() - .5) * 1.2], .8, .012);
        await sleep(700);
      } else if (kind === 'headlock') {
        const backHead = headPt(vic, [0, .02, -.13]), top = headPt(vic, [0, .14, 0]);
        const hold = ikTo(att, 1, backHead, [0, -.06, 0], [0, 0, 0], null, { f: [1.2, 1.2, 1.2, 1.2] });
        await armTo(att, L_, hold, 380, easeOut);
        const fist = { f: [1.7, 1.7, 1.7, 1.7], th: [1.1, 0, .4] };
        H.sfx.noogie && H.sfx.noogie(); setFace(vic, 'angry'); if (meVic) cb.screenFx && cb.screenFx('noogie');
        const t0 = performance.now();
        while (performance.now() - t0 < 2200) { const k = (performance.now() - t0) / 120;
          const tp = headPt(vic, [Math.sin(k) * .04, .15, Math.cos(k) * .03]);
          const P = ikTo(att, -1, tp, [0, -.05, 0], [0, 0, 0], R_.lastIk, fist); R_.lastIk = P; applyArm(R_, P, P, 1);
          vic.jerk.pitch = .45; vic.jerk.yaw = Math.sin(k * 2) * .15; await nextFrame(); }
        R_.lastIk = null;
      } else if (kind === 'beer') {
        const mug = seatToWorld(vSeat, [-.36, TOP + .2, .36]);
        const pawn = mesh(GEO.pawnFull, mat({ color: hex(H.CHEX[victimColor]), spec: .5 }), [0, -.1, .03], null, [.06, .06, .06]); R_.wr.add(pawn);
        const over = ikTo(att, -1, mug, [0, -.1, 0], [0, 0, 0], null, { f: [.9, .9, .9, .9], th: [.6, 0, -.3] });
        await armTo(att, R_, over, 520, easeInOut); await sleep(250);
        R_.wr.remove(pawn); const p0 = xf(R_.wr, [0, -.1, .03]); pawn.p = p0; scene.add(pawn); H.sfx.whoosh && H.sfx.whoosh();
        await tween(260, k => { pawn.p = [lerp(p0[0], mug[0], k), lerp(p0[1], TOP + .1, k * k), lerp(p0[2], mug[2], k)]; });
        H.sfx.splash && H.sfx.splash();
        for (let i = 0; i < 12; i++) emit(i % 2 ? 'drop' : 'shard', [mug[0], TOP + .14, mug[2]], [(Math.random() - .5) * .8, .8 + Math.random(), (Math.random() - .5) * .8], .8, .012);
        scene.remove(pawn); setFace(vic, 'sad'); vic.jerk.pitch = .3; await sleep(800);
      } else if (kind === 'pee') {
        const hipPose = { sh: [.1, 0, .5], el: [-1.6, 0, 0], wr: [0, 0, 0], f: [.6, .6, .6, .6], th: [.3, 0, 0] };
        await Promise.all([armTo(att, R_, hipPose, 300), armTo(att, L_, mirror(hipPose, 1), 300)]);
        H.sfx.pee && H.sfx.pee(); if (meVic) cb.screenFx && cb.screenFx('pee');
        const t0 = performance.now();
        while (performance.now() - t0 < 2300) {
          const o = xf(att.body, [0, -.02, .12]); const tgt = headPt(vic, [0, .02, .05]);
          const dd = Math.hypot(tgt[0] - o[0], tgt[2] - o[2]), T = Math.max(.25, Math.min(.5, dd * .9)), g = 9.8; const v = [(tgt[0] - o[0]) / T, (tgt[1] - o[1] + .5 * g * T * T) / T, (tgt[2] - o[2]) / T];
          for (let i = 0; i < 2; i++) { emit('drop', o, v.map(x => x * (1 + (Math.random() - .5) * .035)), 1.2, .018 * Math.max(.8, att.sc)); const q = parts[parts.length - 1]; if (q && q.type === 'drop') { hitE++; q.hit = tgt; q.hr = .07 * Math.max(.8, vic.sc); } }
          await sleep(40); }
        setFace(vic, 'sad');
      } else if (kind === 'dance') {
        // twerk tyłem prosto w twarz ofiary, potem obrót i dab
        H.sfx.dance && H.sfx.dance(); setFace(att, 'happy'); setFace(vic, 'shock');
        const body = att.body, base = body.p.slice(), ry = body.r[1];
        const hands = { sh: [-.9, 0, .25], el: [-.5, 0, 0], wr: [0, 0, 0], f: [.3, .3, .3, .3], th: [.3, 0, -.5] };
        await Promise.all([armTo(att, R_, hands, 200), armTo(att, L_, mirror(hands, 1), 200)]);
        let t0 = performance.now();
        while (performance.now() - t0 < 2600) { const t = (performance.now() - t0) / 1000, b = Math.sin(t * 22);
          legsTo(att, 'squat', .55); body.r = [.55, ry, b * .06]; body.p = [base[0], base[1] - .085 * att.sc + Math.abs(b) * .03 * att.sc, base[2]];
          att.legs.forEach(l => { l.hip.r = [l.hip.r[0] - .55, 0, 0]; });
          att.torso.r = [0, 0, b * .12]; vic.jerk.yaw = Math.sin(t * 3) * .25; await nextFrame(); }
        att.torso.r = [0, 0, 0]; setFace(vic, 'sad');
        await tween(260, k => { body.r = [0, ry + Math.PI * k, 0]; body.p = [base[0], lerp(base[1] - .085 * att.sc, base[1], k), base[2]]; legsTo(att, 'stand', k); });
        // dab
        const dabR = { sh: [-2.3, 0, -.9], el: [-.15, 0, 0], wr: [0, 0, 0], f: [0, 0, 0, 0], th: [0, 0, -.6] }, dabL = { sh: [-1.6, 0, .2], el: [-2.3, 0, 0], wr: [0, 0, 0], f: [0, 0, 0, 0], th: [0, 0, .6] };
        H.sfx.six && H.sfx.six();
        await Promise.all([armTo(att, R_, dabR, 140, easeOut), armTo(att, L_, dabL, 140, easeOut)]);
        await tween(140, k => { att.head.r = [.5 * k, -.4 * k, 0]; });
        bubble(att.pid, '😎 DAB', 1400); await sleep(1100);
        body.r = [0, ry + Math.PI, 0];
      } else if (kind === 'kick') {
        const leg = att.legs[0];
        await tween(260, k => { leg.hip.r = [lerp(0, .7, k), 0, 0]; leg.knee.r = [lerp(0, 1.2, k), 0, 0]; });
        H.sfx.whoosh && H.sfx.whoosh();
        await tween(120, k => { leg.hip.r = [lerp(.7, -1.15, k), 0, 0]; leg.knee.r = [lerp(1.2, 0, k), 0, 0]; });
        H.sfx.crash && H.sfx.crash(); setFace(vic, 'slapped'); if (meVic) { vic.watch = null; cb.screenFx && cb.screenFx('kick'); }
        await tween(420, k => tipChairSet(vic, -1.5 * (k * k)));
        H.sfx.crash && H.sfx.crash(); if (meVic) camJerk = .3; tween(160, k => tipChairSet(vic, -1.5 + Math.sin(k * Math.PI) * .08));
        await tween(200, k => { leg.hip.r = [lerp(-1.15, 0, k), 0, 0]; });
        await sleep(1800); setFace(vic, 'angry');
        await tween(750, k => tipChairSet(vic, -1.5 * (1 - easeInOut(k)))); if (meVic) vic.watch = att;
        tipChairSet(vic, 0);
      } else if (kind === 'poop') {
        H.sfx.strain && H.sfx.strain(); await sleep(600);
        const poo = grp(); [[0, 0, .05], [0, .035, .038], [0, .065, .025], [0, .088, .012]].forEach(([x, y, r]) => poo.add(mesh(GEO.ballLo, MC('#6b3e1f', { spec: .9 }), [x, y, 0], null, [r, r * .75, r])));
        const o = xf(att.body, [0, .0, -.14]); poo.p = o; scene.add(poo);
        const tgt = headPt(vic, [0, .12, 0]);
        await tween(520, k => { poo.p = [lerp(o[0], tgt[0], k), lerp(o[1], tgt[1], k) + Math.sin(k * Math.PI) * .12, lerp(o[2], tgt[2], k)]; poo.r = [0, k * 4, 0]; });
        H.sfx.plop && H.sfx.plop(); scene.remove(poo); poo.p = [0, (vic.K && ['pig', 'genie', 'dog', 'bull'].includes(vic.K.sp) ? .17 : .15), -.01]; poo.r = [0, 0, 0]; poo.s = [1.2 / vic.sc, 1.2 / vic.sc, 1.2 / vic.sc]; attachTemp(vic.hc, poo, 6500);
        setFlies(vic.pid, 6500); setFace(vic, 'sad'); vic.jerk.pitch = .35; if (meVic) cb.screenFx && cb.screenFx('poop');
        await sleep(700);
      } else if (kind === 'fart') {
        H.sfx.fart && H.sfx.fart();
        const t0 = performance.now();
        while (performance.now() - t0 < 1400) { const o = xf(att.body, [0, .0, -.14]), tgt = headPt(vic, [0, 0, .1]);
          const v = [(tgt[0] - o[0]) * 1.75, (tgt[1] - o[1]) * 1.75 + .05, (tgt[2] - o[2]) * 1.75];
          const n = mesh(GEO.quad, mat({ color: [.45, .85, .2], map: smokeTex, transparent: true, alpha: .7, unlit: true, spec: 0, fog: false }), o); scene.add(n);
          parts.push({ n, v: v.map(x => x * (1 + (Math.random() - .5) * .25)), life: 1.6, max: 1.6, size: .04 * Math.max(.8, att.sc), type: 'flour' }); await sleep(55); }
        setFace(vic, 'shock'); cough(vic, 4); if (meVic) cb.screenFx && cb.screenFx('fart');
        await sleep(900);
      }
      censorWatch = null; censorOff();
      setFace(att, 'happy');
      await restArmsTo(att, 200);
      att.camSide = null; att.camCorner = null; await goBack(att);
    } catch (e) { console.error('scena', e); } finally {
      if (att.sitP) att.body.p = att.sitP.slice(); att.body.r = [0, 0, 0]; sitPose(att); restArms(att); att.busy = false; vic.busy2 = false; att.camPitchAdd = 0; inScene--;
      if (tableRig && tableRig.tilt.r[0]) { tableRig.tilt.r = [0, 0, 0]; tableRig.piv.r = [0, 0, 0]; tableRig.tbl.r = [0, 0, 0]; }
      if (S && S.tokens) setTimeout(() => placeAll(S.tokens), 50);
      cineCam = null; vic.anchor.visible = true; if (vic.anchor.s && vic.anchor.s[0] !== 1) vic.anchor.s = [1, 1, 1]; att.headOv = null; att.camLook = null; att.camBack = false; att.camSide = null; att.camCorner = null; vic.camSide = null; vic.camSP = null; if (vic.tilt) tipChairSet(vic, 0); else if (vic.seat != null && !vic.spec) vic.anchor.p = SEATS[vic.seat].p.slice(); vic.watch = null; vic.lean = 0; if (att.skate) att.skate.visible = true; censorWatch = null; censorOff();
      setTimeout(() => { if (chars[att.pid]) setFace(att, 'idle'); if (chars[vic.pid]) setFace(vic, 'idle'); }, 2500);
    }
  }

  // ---- strzał z siedzenia: glock w pionek albo proca w oko (oko wypada i spycha pionek)
  async function seatedShot(att, vic, kind, ev, victimColor, meVic) {
    const cap = (ev.captured && ev.captured[0]) || { color: victimColor, token: ev.token || 0 }, pawn = pawns[cap.color + '-' + cap.token];
    const b = att.armR, a = att.armL, sc = att.sc;
    const pocket = { sh: [.35, 0, .45], el: [-.5, 0, 0], wr: [0, 0, 0], f: [1.6, 1.6, 1.6, 1.6], th: [1, 0, .4] };
    await armTo(att, b, pocket, 280); setFace(att, 'angry');
    const shW = xf(att.body, shoulderOf(att, -1));
    if (kind === 'glock') {
      const gun = grp([0, -.085, .015]); b.wr.add(gun);
      const slide = mesh(GEO.box, MC('#1f2937', { spec: 1.2 }), [0, -.035, 0], null, [.026, .11, .03]); gun.add(slide);
      gun.add(mesh(GEO.box, MC('#111827', { spec: .8 }), [0, .02, -.03], [.25, 0, 0], [.024, .06, .03]));
      const yaw = att.anchor.r[1] + att.body.r[1], fw = [Math.sin(yaw), 0, Math.cos(yaw)];
      const chest = xf(att.body, [0, .42, 0]);
      // powolne, namiętne wyciągnięcie i pokazanie spluwy
      const show = ikTo(att, -1, [chest[0] + fw[0] * .3 * sc + (shW[0] - chest[0]) * .3, chest[1] + .12 * sc, chest[2] + fw[2] * .3 * sc + (shW[2] - chest[2]) * .3], [0, -.05, 0], [0, 0, 0], { sh: [-1.2, 0, 0], el: [-1.2] }, { f: [1.6, 1.6, 1.6, .3], th: [1, 0, .4] });
      show.wr = [.3, 0, -1.2];
      await armTo(att, b, show, 900, easeInOut); bubble(att.pid, '😏', 1600);
      await tween(500, k => { b.wr.r = [show.wr[0], Math.sin(k * Math.PI) * .5, show.wr[2]]; });
      // przeładowanie: lewa ręka łapie zamek, odciąga i puszcza
      const slideW = () => xf(gun, [0, -.07, 0]);
      const grab = ikTo(att, 1, slideW(), [0, -.06, 0], [0, 0, 0], { sh: [-1.2, 0, 0], el: [-1.3] }, { f: [1.4, 1.4, 1.4, 1.4], th: [.8, 0, .3] });
      await armTo(att, a, grab, 450, easeOut);
      const back = ikTo(att, 1, xf(gun, [0, .0, 0]), [0, -.06, 0], [0, 0, 0], { sh: [-1.2, 0, 0], el: [-1.3] }, { f: [1.4, 1.4, 1.4, 1.4], th: [.8, 0, .3] });
      H.sfx.rack && H.sfx.rack();
      await Promise.all([armTo(att, a, back, 160, easeOut), tween(160, k => { slide.p = [0, -.035 + .03 * k, 0]; })]);
      await tween(90, k => { slide.p = [0, -.005 - .03 * k, 0]; });
      armTo(att, a, restFor(att, 1), 350); await sleep(300);
      const pw = pawn ? pawn.worldPos() : [0, TOP, 0]; const tgt = [pw[0], pw[1] + .03, pw[2]];
      const d = [tgt[0] - shW[0], tgt[1] - shW[1], tgt[2] - shW[2]], dl = Math.hypot(...d), hand = [shW[0] + d[0] / dl * .45 * sc, shW[1] + d[1] / dl * .45 * sc, shW[2] + d[2] / dl * .45 * sc];
      const aim = ikTo(att, -1, hand, [0, -.05, 0], [0, 0, 0], { sh: [-1.3, 0, 0], el: [-.3] }, { f: [1.6, 1.6, 1.6, .3], th: [1, 0, .4] });
      await armTo(att, b, aim, 170, easeOut); await sleep(90);
      const muzzle = xf(gun, [0, -.1, 0]);
      H.sfx.bang && H.sfx.bang(); camJerk = att.isMe ? .25 : 0;
      for (let i = 0; i < 8; i++) emit('shard', muzzle, [(Math.random() - .5) * .6, Math.random() * .4, (Math.random() - .5) * .6], .25, .02);
      emit('smoke', muzzle, [0, .1, 0], 1.4, .02);
      const bullet = mesh(GEO.ballLo, MC('#fde047', { unlit: true }), muzzle, null, [.008, .008, .008]); scene.add(bullet);
      await tween(90, k => { bullet.p = L3(muzzle, tgt, k); }); scene.remove(bullet);
      tween(140, k => { b.sh.r = [aim.sh[0] - Math.sin(k * Math.PI) * .35, aim.sh[1], aim.sh[2]]; });
      if (pawn) { H.sfx.crash && H.sfx.crash(); const col = hex(H.CHEX[cap.color]);
        for (let i = 0; i < 22; i++) { const n = mesh(GEO.quad, mat({ color: col, map: smokeTex, transparent: true, unlit: true, spec: 0 }), tgt.slice()); scene.add(n);
          parts.push({ n, v: [(Math.random() - .5) * 2.2, Math.random() * 2, (Math.random() - .5) * 2.2], life: .9, max: .9, size: .02, type: 'shard' }); }
        pawn.visible = false; }
      setFace(vic, 'shock'); if (meVic) cb.screenFx && cb.screenFx('slap');
      await sleep(900); await armTo(att, b, pocket, 300); b.wr.remove(gun);
    } else {
      // proca w lewej ręce, prawa naciąga gumkę
      const sling = grp([0, -.09, .01]); a.wr.add(sling);
      sling.add(mesh(GEO.cylLo, MC('#7c2d12'), [0, 0, 0], null, [.008, .07, .008]));
      [-1, 1].forEach(sx => sling.add(mesh(GEO.cylLo, MC('#7c2d12'), [sx * .018, -.05, 0], [0, 0, sx * .5], [.006, .045, .006])));
      const face = headPt(vic, [0, .02, .1]);
      const dv = [face[0] - shW[0], face[1] - shW[1], face[2] - shW[2]], dl = Math.hypot(...dv);
      const shL = xf(att.body, shoulderOf(att, 1)), handL = [shL[0] + dv[0] / dl * .46 * sc, shL[1] + dv[1] / dl * .46 * sc + .03, shL[2] + dv[2] / dl * .46 * sc];
      const aimL = ikTo(att, 1, handL, [0, -.05, 0], [0, 0, 0], { sh: [-1.4, 0, 0], el: [-.2] }, { f: [1.6, 1.6, 1.6, 1.6], th: [1, 0, .4] });
      const pull = ikTo(att, -1, [handL[0] - dv[0] / dl * .3 * sc, handL[1], handL[2] - dv[2] / dl * .3 * sc], [0, -.06, 0], [0, 0, 0], null, { f: [1.2, 1.2, .2, .2], th: [.2, 0, -.2] });
      // proca wolno wyjęta, kamyk z kieszeni do gumki, długie naciąganie i nagły strzał
      sling.s = [.01, .01, .01]; const pick = Object.assign({}, pocket, { sh: [-.35, 0, -.45] });
      await armTo(att, a, pick, 300); await tween(250, k => { sling.s = [k, k, k]; });
      // gumka: z obu ramion widełek do skórki (najpierw luźna, potem w prawej dłoni)
      const bandL = seg(.0035, '#b91c1c'), bandR = seg(.0035, '#b91c1c'); let pouchHand = false, bandOn = true;
      (async () => { while (bandOn) { const tl = xf(sling, [-.032, -.07, 0]), tr = xf(sling, [.032, -.07, 0]);
        const pc = pouchHand ? xf(b.wr, [0, -.08, .01]) : xf(sling, [0, -.085, .012]); bandL.set(tl, pc); bandR.set(tr, pc); await nextFrame(); } bandL.kill(); bandR.kill(); })();
      const yawS = att.anchor.r[1] + att.body.r[1], fwS = [Math.sin(yawS), 0, Math.cos(yawS)], chestS = xf(att.body, [0, .45, 0]);
      const showL = ikTo(att, 1, [chestS[0] + fwS[0] * .3 * sc, chestS[1] + .15 * sc, chestS[2] + fwS[2] * .3 * sc], [0, -.05, 0], [0, 0, 0], { sh: [-1.3, 0, 0], el: [-1.2] }, { f: [1.6, 1.6, 1.6, 1.6], th: [1, 0, .4] });
      await armTo(att, a, showL, 800, easeInOut); bubble(att.pid, '😈', 1800);
      await tween(450, k => { a.wr.r = [0, Math.sin(k * Math.PI * 2) * .5, 0]; });
      const pebble = mesh(GEO.ballLo, MC('#6b7280'), [0, -.07, .01], null, [.012, .012, .012]); b.wr.add(pebble);
      const load = ikTo(att, -1, xf(sling, [0, -.06, 0]), [0, -.06, 0], [0, 0, 0], null, { f: [1.2, 1.2, .2, .2], th: [.2, 0, -.2] });
      await armTo(att, b, load, 500, easeOut); H.sfx.clink && H.sfx.clink(); pouchHand = true;
      armTo(att, a, aimL, 500, easeInOut); await armTo(att, b, pull, 900, easeInOut);
      H.sfx.strain && H.sfx.strain();
      const t0s = performance.now(); while (performance.now() - t0s < 550) { b.el.r[0] = pull.el[0] + (Math.random() - .5) * .05; a.sh.r[1] = aimL.sh[1] + (Math.random() - .5) * .04; await nextFrame(); }
      const from = xf(b.wr, [0, -.08, .01]), eyeW = headPt(vic, [.045, .025, .11]); b.wr.remove(pebble); pouchHand = false;
      const stone = mesh(GEO.ballLo, MC('#6b7280'), from, null, [.01, .01, .01]); scene.add(stone); H.sfx.whoosh && H.sfx.whoosh();
      armTo(att, b, restFor(att, -1), 200);
      await tween(220, k => { stone.p = [lerp(from[0], eyeW[0], k), lerp(from[1], eyeW[1], k) + Math.sin(k * Math.PI) * .05, lerp(from[2], eyeW[2], k)]; }); scene.remove(stone);
      H.sfx.poke && H.sfx.poke(); setFace(vic, 'slapped'); vic.jerk.pitch = -.4; vic.jerk.yaw = .4;
      if (meVic) cb.screenFx && cb.screenFx('eyes');
      await sleep(350);
      // głowa ofiary opada na stół, dopiero wtedy wypada oko
      await tween(380, k => { vic.lean = .78 * k * k; }); H.sfx.crash && H.sfx.crash(); vic.jerk.pitch = .25;
      // oko zależne od postaci
      const sp = vic.K ? vic.K.sp : 'human', ex2 = vic.L && vic.L.extra;
      const EYE = sp === 'mosquito' ? { at: [-.055, .02, .06], r: .05, white: '#dc2626', iris: null, patch: [.04, .045, .02] }
        : sp === 'frog' ? { at: [.05, .075, .07], r: .034, white: '#f7fee7', iris: '#ca8a04', pupil: true, patch: [.035, .035, .015] }
        : sp === 'cat' ? { at: [.045, .025, .11], r: .024, white: '#fefce8', iris: '#16a34a', slit: true, patch: [.032, .03, .012] }
        : sp === 'dog' || sp === 'bull' ? { at: [.045, .03, .11], r: .022, white: '#ffffff', iris: '#78350f', patch: [.03, .03, .012] }
        : sp === 'genie' ? { at: [.045, .025, .11], r: .022, white: '#ffffff', iris: '#7c3aed', patch: [.03, .03, .012] }
        : ex2 === 'anglik' ? { at: [.045, .03, .11], r: .036, white: '#ffffff', iris: '#2563eb', patch: [.045, .045, .014] }
        : { at: [.045, .025, .11], r: .022, white: '#ffffff', iris: '#2563eb', patch: [.03, .03, .012] };
      const eyeW2 = headPt(vic, EYE.at);
      if (vic.bugEyes) { vic.bugEyes[0].visible = false; setTimeout(() => { if (vic.bugEyes) vic.bugEyes[0].visible = true; }, 5000); }
      const patch = mesh(GEO.ballLo, MC('#111111'), EYE.at.map((v, i) => i === 2 ? v - .004 : v), null, EYE.patch); attachTemp(vic.hc, patch, 5000);
      const eye = grp(eyeW2), er = EYE.r * (vic.sc || 1); eye.add(mesh(GEO.ball, MC(EYE.white, { spec: 1.4 }), [0, 0, 0], null, [er, er, er]));
      if (EYE.iris) { eye.add(mesh(GEO.ballLo, MC(EYE.iris), [0, 0, er * .72], null, EYE.slit ? [er * .55, er * .7, er * .36] : [er * .55, er * .55, er * .36])); eye.add(mesh(GEO.ballLo, MC('#000000'), [0, 0, er * .95], null, EYE.slit ? [er * .12, er * .5, er * .18] : [er * .27, er * .27, er * .18])); }
      else for (let i = 0; i < 6; i++) { const a = i * 1.05; eye.add(mesh(GEO.ballLo, MC('#7f1d1d'), [Math.cos(a) * er * .55, Math.sin(a) * er * .55, er * .82], null, [er * .2, er * .2, er * .1])); }
      scene.add(eye);
      const vd = SEATS[vic.seat].dir, side = [-vd[1], vd[0]], ex = eyeW2[0] - vd[0] * .1 + side[0] * .05, ez = eyeW2[2] - vd[1] * .1 + side[1] * .05;
      const land = [Math.max(-.8, Math.min(.8, ex)), TOP + er, Math.max(-.8, Math.min(.8, ez))];
      await tween(360, k => { eye.p = [lerp(eyeW2[0], land[0], k), lerp(eyeW2[1], land[1], k) + Math.sin(k * Math.PI) * .06, lerp(eyeW2[2], land[2], k)]; eye.r = [k * 5, 0, 0]; });
      H.sfx.plop && H.sfx.plop();
      await tween(160, k => { eye.p = [land[0], TOP + er + Math.sin(k * Math.PI) * .025, land[2]]; });
      const to = [land[0] - vd[0] * .12 + side[0] * .04, TOP + er, land[2] - vd[1] * .12 + side[1] * .04];
      await tween(650, k => { const e = easeOut(k); eye.p = [lerp(land[0], to[0], e), TOP + er, lerp(land[2], to[2], e)]; eye.r = [5 + e * 9, 0, e * 3]; });
      if (pawn) { const s0 = pawn.s.slice(); await tween(250, k => { pawn.s = s0.map(v => v * (1 - k)); }); pawn.visible = false; pawn.s = s0; }
      await sleep(900); await tween(520, k => { vic.lean = .78 * (1 - easeInOut(k)); }); vic.lean = 0;
      await sleep(500); scene.remove(eye); bandOn = false; a.wr.remove(sling);
    }
    await restArmsTo(att, 250); restArms(att);
    if (pawn) pawn.visible = true;
  }

  // ---- ręka z nieba: pstryknięcie palcami, wielka dłoń spada z sufitu i gniecie ofiarę
  // pstryknięcie palcami: barman powoli wyciąga spluwę i strzela do ofiary
  async function sceneSnap(att, vic, meVic, ev, victimColor) {
    const cap = (ev.captured && ev.captured[0]) || { color: victimColor, token: ev.token || 0 }, pawn = pawns[cap.color + '-' + cap.token];
    const R_ = att.armR; setFace(att, 'happy');
    const up = att.isMe ? { sh: [-1.45, .4, -.25], el: [-1.25, 0, 0], wr: [.2, 0, 0], f: [.15, .8, 1.6, 1.6], th: [.9, 0, -.5] } : { sh: [-2.55, 0, -.3], el: [-.45, 0, 0], wr: [0, 0, 0], f: [.15, .8, 1.6, 1.6], th: [.9, 0, -.5] };
    const done = Object.assign({}, up, { f: [.15, 1.75, 1.6, 1.6], th: [.1, 0, -.7] });
    await armTo(att, R_, up, 500, easeOut); bubble(att.pid, '🫰 BARMAN!', 2000); await sleep(250);
    for (let i = 0; i < 2; i++) { await tween(60, k => applyArm(R_, up, done, k)); H.sfx.snap && H.sfx.snap();
      const hp = xf(R_.wr, [0, -.08, 0]); for (let j = 0; j < 6; j++) emit('shard', hp, [(Math.random() - .5) * .5, Math.random() * .5, (Math.random() - .5) * .5], .4, .008);
      await sleep(320); if (i === 0) await tween(120, k => applyArm(R_, done, up, k)); }
    armTo(att, R_, restFor(att, -1), 500);
    const B = barman;
    if (!B) { if (pawn) pawn.visible = false; await sleep(800); return; }
    const bc = B.ch; B.mode = 'scene'; if (B.rag) B.rag.visible = false; walkAnim(bc, 0, performance.now());
    // jeśli puszka stoi na linii strzału, barman przechodzi kawałek w bok
    { const CAN = [1.25, 1.45, -3.95], tg = headPt(vic, [0, 0, 0]);
      const blocked = x => { const a = [x, 1.35, -4.4], d = [tg[0] - a[0], tg[1] - a[1], tg[2] - a[2]], l2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
        const t = Math.max(0, Math.min(1, ((CAN[0] - a[0]) * d[0] + (CAN[1] - a[1]) * d[1] + (CAN[2] - a[2]) * d[2]) / l2)); return Math.hypot(a[0] + d[0] * t - CAN[0], a[1] + d[1] * t - CAN[1], a[2] + d[2] * t - CAN[2]) < .3; };
      if (blocked(B.x)) { let nx = B.x; for (let i = 1; i < 30; i++) { for (const sg of [1, -1]) { const x = B.x + sg * i * .1; if (x > -2.6 && x < 2.6 && !blocked(x)) { nx = x; i = 99; break; } } }
        const x0 = B.x, tw0 = performance.now(); bc.anchor.r = [0, Math.sign(nx - x0) * Math.PI / 2 * .9, 0];
        await tween(Math.abs(nx - x0) / .9 * 1000, k => { B.x = lerp(x0, nx, k); bc.anchor.p = [B.x, 0, -4.53]; walkAnim(bc, .9, performance.now()); });
        walkAnim(bc, 0, performance.now()); } }
    const vh = headPt(vic, [0, 0, 0]), yaw0 = bc.anchor.r[1], yawT = Math.atan2(vh[0] - bc.anchor.p[0], vh[2] - bc.anchor.p[2]);
    vic.watch = bc; setFace(vic, 'shock');
    await tween(500, k => { bc.anchor.r = [0, lerp(yaw0, yawT, easeInOut(k)), 0]; bc.head.r = [0, 0, 0]; });
    const pocket = { sh: [.3, 0, .35], el: [-.7, 0, 0], wr: [0, 0, 0], f: [1.6, 1.6, 1.6, 1.6], th: [1, 0, .4] };
    await armTo(bc, bc.armR, pocket, 450);
    const gun = grp([0, -.085, .015]); bc.armR.wr.add(gun); const steel = MC('#2b2f36', { spec: 1.6 }), wood = MC('#6b3a1e', { spec: .4 });
    [-1, 1].forEach(sx => gun.add(mesh(GEO.cylLo, steel, [sx * .012, -.3, 0], null, [.012, .52, .012])));
    gun.add(mesh(GEO.box, wood, [0, -.16, .012], null, [.034, .16, .03]));
    gun.add(mesh(GEO.box, wood, [0, .07, .03], [.25, 0, 0], [.032, .2, .05]));
    gun.add(mesh(GEO.box, steel, [0, -.03, 0], null, [.03, .07, .034]));
    const shW = xf(bc.body, shoulderOf(bc, -1)), tgt = headPt(vic, [0, 0, .02]);
    const d = [tgt[0] - shW[0], tgt[1] - shW[1], tgt[2] - shW[2]], dl = Math.hypot(...d), sc = bc.sc || 1;
    const hand = [shW[0] + d[0] / dl * .48 * sc, shW[1] + d[1] / dl * .48 * sc, shW[2] + d[2] / dl * .48 * sc];
    const aim = ikTo(bc, -1, hand, [0, -.05, 0], [0, 0, 0], { sh: [-1.4, 0, 0], el: [-.2] }, { f: [1.6, 1.6, 1.6, .3], th: [1, 0, .4] });
    await armTo(bc, bc.armR, aim, 1400, easeInOut); await sleep(500);
    armTo(bc, bc.armL, ikTo(bc, 1, xf(gun, [0, -.2, .02]), [0, -.06, 0], [0, 0, 0], null, { f: [1.4, 1.4, 1.4, 1.4], th: [1, 0, .4] }), 220); await sleep(240);
    H.sfx.rack && H.sfx.rack(); await sleep(280);
    const muzzle = xf(gun, [0, -.57, 0]);
    H.sfx.bang && H.sfx.bang(); setTimeout(() => H.sfx.bang && H.sfx.bang(), 40); if (meVic || att.isMe) camJerk = .35;
    for (let i = 0; i < 22; i++) emit('shard', muzzle, [(Math.random() - .5) * .6, Math.random() * .4, (Math.random() - .5) * .6], .25, .02);
    emit('smoke', muzzle, [0, .1, 0], 1.4, .03);
    const bullet = mesh(GEO.ballLo, MC('#fde047', { unlit: true }), muzzle, null, [.012, .012, .012]); scene.add(bullet);
    tween(260, k => { bc.armR.sh.r = [aim.sh[0] - Math.sin(k * Math.PI) * .7, aim.sh[1], aim.sh[2]]; });
    await tween(150, k => { bullet.p = L3(muzzle, tgt, k); }); scene.remove(bullet);
    H.sfx.crash && H.sfx.crash(); setFace(vic, 'slapped'); vic.watch = null; vic.jerk.pitch = -.5;
    if (meVic) cb.screenFx && cb.screenFx('kick');
    for (let i = 0; i < 8; i++) emit('shard', tgt, [(Math.random() - .5) * .8, Math.random() * .6, (Math.random() - .5) * .8], .5, .01);
    await tween(320, k => { vic.lean = .8 * k * k; }); H.sfx.plop && H.sfx.plop();
    if (pawn) { const s0 = pawn.s.slice(); tween(250, k => { pawn.s = s0.map(v => v * (1 - k)); }).then(() => { pawn.visible = false; pawn.s = s0; }); }
    // barman dmucha w lufę i chowa spluwę
    (async () => { await sleep(400); for (let i = 0; i < 5; i++) { emit('smoke', xf(gun, [0, -.57, 0]), [(Math.random() - .5) * .03, .12, (Math.random() - .5) * .03], 1.6, .015); await sleep(90); }
      armTo(bc, bc.armL, { sh: [.1, 0, -.1], el: [-.2, 0, 0], wr: [0, 0, 0], f: [.3, .3, .3, .3], th: [.3, 0, .2] }, 500); await armTo(bc, bc.armR, pocket, 700); bc.armR.wr.remove(gun); hangArms(bc); if (B.rag) B.rag.visible = true;
      await tween(450, k => { bc.anchor.r = [0, lerp(yawT, 0, k), 0]; }); B.mode = 'wipe'; B.wait = 1.5; })();
    await sleep(1500); setFace(vic, 'sad');
    await tween(700, k => { vic.lean = .8 * (1 - easeInOut(k)); }); vic.lean = 0;
  }
  // noga od stołu: wyrwanie lewej (od zbijającego) nogi, stół się przewraca, obejście stołu i cios w głowę
  async function sceneLeg(att, vic, meVic, ev, victimColor) {
    const T = tableRig; if (!T) return; att.camLook = () => T.legHeld ? headPt(vic, [0, -.05, 0]) : [L.c[0], TOP - .1, L.c[1]];
    const aSeat = SEATS[att.seat], vSeat = SEATS[vic.seat], body = att.body, sc = att.sc;
    att.sitP = att.sitP || body.p.slice(); hideDice();
    const L = T.legs.map(l => ({ l, loc: seatToLocal(aSeat, [l.c[0], 0, l.c[1]]) })).filter(o => o.loc[2] > 0 || true).sort((a, b) => Math.hypot(a.loc[0], a.loc[2]) - Math.hypot(b.loc[0], b.loc[2])).slice(0, 2).sort((a, b) => b.loc[0] - a.loc[0])[0].l;
    const C = L.c, cn = Math.hypot(C[0], C[1]), cd = [C[0] / cn, C[1] / cn];
    const toL = w => { const l = seatToLocal(aSeat, w); return [l[0], STAND_H * sc, l[2]]; };
    let spd = 2.3;
    const walk = async pts => { for (let i = 1; i < pts.length; i++) { const A = toL(pts[i - 1]), B = toL(pts[i]), len = Math.hypot(B[0] - A[0], B[2] - A[2]); if (len < .02) continue;
      body.r = [0, Math.atan2(B[0] - A[0], B[2] - A[2]), 0]; await tween(Math.max(110, len / (spd * Math.max(.75, sc)) * 1000), k => { body.p = [lerp(A[0], B[0], k), A[1] + Math.abs(Math.sin(k * Math.PI * 2)) * .02, lerp(A[2], B[2], k)]; walkLegs(att, k, 2); }); } };
    const face = w => { const F = seatToLocal(aSeat, xf(body, [0, 0, 0])), q = seatToLocal(aSeat, w); body.r = [0, Math.atan2(q[0] - F[0], q[2] - F[2]), 0]; };
    // wstaje i podchodzi do rogu stołu
    const standFloor = [0, STAND_H * sc, -.45];
    await tween(380, k => { const e = easeInOut(k); legsTo(att, 'stand', e); body.p = L3(att.sitP, standFloor, e); });
    const start = [...xf(body, [0, 0, 0])].map((v, i) => i === 1 ? 0 : v), corner = [cd[0] * 1.3, 0, cd[1] * 1.3];
    await walk([start, corner]); face([C[0], 0, C[1]]); legsTo(att, 'stand', 1);
    setFace(att, 'angry'); bubble(att.pid, '🪵 ...', 1400); await sleep(200);
    // chwyta nogę obiema rękami i wyrywa
    const legTop = [C[0], TOP - .2, C[1]], legMid = [C[0], TOP - .35, C[1]];
    const gR = ikTo(att, -1, legTop, [0, -.07, 0], [0, 0, 0], null, { f: [1.5, 1.5, 1.5, 1.5], th: [1, 0, .4] }), gL = ikTo(att, 1, legMid, [0, -.07, 0], [0, 0, 0], null, { f: [1.5, 1.5, 1.5, 1.5], th: [1, 0, .4] });
    await Promise.all([armTo(att, att.armR, gR, 380, easeOut), armTo(att, att.armL, gL, 380, easeOut)]);
    for (let i = 0; i < 3; i++) { await tween(110, k => { L.n.p = [L.p[0] + Math.sin(k * Math.PI) * .012, L.p[1], L.p[2]]; }); H.sfx.strain && i === 0 && H.sfx.strain(); }
    T.tbl.remove(L.n); liveScene.add(L.n); L.n.p = [C[0], (TOP - .09) / 2, C[1]];
    H.sfx.crash && H.sfx.crash();
    const pull = ikTo(att, -1, [corner[0] * .85 + cd[0] * .05, TOP - .05, corner[2] * .85], [0, -.07, 0], [0, 0, 0], null, { f: [1.5, 1.5, 1.5, 1.5], th: [1, 0, .4] });
    const legStart = L.n.p.slice();
    tween(300, k => { L.n.p = [lerp(legStart[0], legStart[0] + cd[0] * .25, k), legStart[1] + .25 * Math.sin(k * Math.PI / 2), lerp(legStart[2], legStart[2] + cd[1] * .25, k)]; });
    armTo(att, att.armL, restFor(att, 1), 300); await armTo(att, att.armR, pull, 300, easeOut);
    // noga do prawej ręki
    T.legHeld = L; liveScene.remove(L.n); att.armR.wr.add(L.n); L.n.p = [0, -.06, .0]; L.n.r = [Math.PI / 2 - .2, 0, 0]; L.n.s = [1 / sc, 1 / sc, 1 / sc];
    // stół przechyla się na róg bez nogi, wszystko z niego leci
    const phi = Math.atan2(C[0], C[1]); T.piv.r = [0, phi, 0]; T.tbl.r = [0, -phi, 0];
    const pawnSave = Object.entries(pawns).map(([k, g]) => ({ g, p: g.p.slice(), r: (g.r || [0, 0, 0]).slice(), v: g.visible }));
    const TH = .56; H.sfx.crash && H.sfx.crash();
    const rotP = (w, th) => { const c = Math.cos(phi), s = Math.sin(phi), lx = c * w[0] - s * w[2], lz = s * w[0] + c * w[2], ct = Math.cos(th), st = Math.sin(th), y2 = ct * w[1] - st * lz, z2 = st * w[1] + ct * lz; return [c * lx + s * z2, y2, -s * lx + c * z2]; };
    await tween(520, k => { const th = TH * k * k; T.tilt.r = [th, 0, 0]; pawnSave.forEach(o => { o.g.p = rotP(o.p, th); o.g.r = [th * Math.cos(phi), 0, -th * Math.sin(phi)]; }); });
    H.sfx.crash && H.sfx.crash(); if (meVic || att.isMe) camJerk = .25;
    tween(260, k => { const th = TH - Math.sin(k * Math.PI) * .06; T.tilt.r = [th, 0, 0]; });
    // pionki i kufle zsuwają się i spadają na podłogę
    const fallers = pawnSave.filter(o => o.v).map(o => ({ g: o.g, from: o.g.p.slice(), to: [cd[0] * (1.05 + Math.random() * .45) + (Math.random() - .5) * .7, .03, cd[1] * (1.05 + Math.random() * .45) + (Math.random() - .5) * .7], spin: (Math.random() - .5) * 8, d: Math.random() * 220 }));
    const items = T.items.map(it => { const w = xf(it.n, [0, 0, 0]); T.tbl.remove(it.n); liveScene.add(it.n); it.n.p = w; return { it, from: w, to: [cd[0] * (1.1 + Math.random() * .5) + (Math.random() - .5) * .9, 0, cd[1] * (1.1 + Math.random() * .5) + (Math.random() - .5) * .9], spin: (Math.random() - .5) * 4, d: Math.random() * 250 }; });
    (async () => { await tween(900, k => {
      fallers.concat(items.map(x => ({ g: x.it.n, from: x.from, to: x.to, spin: x.spin, d: x.d, item: true }))).forEach(f => { const kk = Math.max(0, Math.min(1, (k * 900 - f.d) / 650)); const e = kk * kk;
        f.g.p = [lerp(f.from[0], f.to[0], kk), lerp(f.from[1], f.to[1], e) + Math.sin(kk * Math.PI) * .06, lerp(f.from[2], f.to[2], kk)]; f.g.r = [f.item ? kk * 1.5 : kk * f.spin, kk * f.spin * .3, f.item ? kk * 1.2 : 0]; }); }); H.sfx.shatter && H.sfx.shatter(); })();
    await sleep(500);
    // obchodzi stół do ofiary z nogą w ręce
    const ang = p => Math.atan2(p[0], p[2]); let a0 = ang(corner), a1 = ang(vSeat.p); let d = a1 - a0; d = Math.atan2(Math.sin(d), Math.cos(d));
    const side = d >= 0 ? -1 : 1; a1 = a0 + d + side * .45; const R0 = 1.55, path = [corner];
    const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / .3)); for (let i = 1; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; path.push([Math.sin(a) * R0, 0, Math.cos(a) * R0]); }
    const vc = vSeat.p, vdir = vSeat.dir, perp = [-vdir[1], vdir[0]], final = [vc[0] - perp[0] * side * .55 + vdir[0] * .05, 0, vc[2] - perp[1] * side * .55 + vdir[1] * .05];
    path.push(final); att.armR.sh.r = [-.6, 0, .2]; await walk(path); legsTo(att, 'stand', 1);
    face(headPt(vic, [0, 0, 0])); vic.watch = att; setFace(vic, 'shock'); await nextFrame();
    // zamach i cios w głowę
    const hv = headPt(vic, [0, .1, 0]);
    const up = { sh: [-2.9, 0, .3], el: [-1.2, 0, 0], wr: [-.3, 0, 0], f: [1.5, 1.5, 1.5, 1.5], th: [1, 0, .4] };
    await armTo(att, att.armR, up, 420, easeOut); bubble(att.pid, '💥', 1200); await sleep(150);
    const hit = ikTo(att, -1, hv, [0, -.25, 0], [0, 0, 0], { sh: [-1.6, 0, 0], el: [-.2] }, { f: [1.5, 1.5, 1.5, 1.5], th: [1, 0, .4] });
    H.sfx.whoosh && H.sfx.whoosh(); await tween(130, k => applyArm(att.armR, up, hit, k * k));
    H.sfx.crash && H.sfx.crash(); setFace(vic, 'slapped'); vic.watch = null; vic.jerk.pitch = .4;
    for (let i = 0; i < 10; i++) emit('shard', hv, [(Math.random() - .5) * 1, Math.random() * .8, (Math.random() - .5) * 1], .6, .012);
    if (meVic) { camJerk = .7; cb.screenFx && cb.screenFx('kick'); }
    const capC = (ev.captured && ev.captured[0]) || { color: victimColor, token: ev.token || 0 }, cp = pawns[capC.color + '-' + capC.token];
    await tween(260, k => { vic.lean = .8 * k * k; }); H.sfx.plop && H.sfx.plop();
    await sleep(700); await armTo(att, att.armR, restFor(att, -1), 300);
    // wraca na miejsce, stół wraca na nogi
    const back = path.slice().reverse(); back.push(start); await walk(back);
    face([0, 0, 0]);
    att.armR.wr.remove(L.n); T.tbl.add(L.n); L.n.p = L.p.slice(); L.n.r = [0, 0, 0]; L.n.s = [1, 1, 1]; T.legHeld = null;
    await Promise.all([tween(600, k => { const e = easeInOut(k); T.tilt.r = [TH * (1 - e), 0, 0]; }),
      tween(700, k => { vic.lean = .8 * (1 - easeInOut(k)); }),
      tween(380, k => { const e = easeInOut(k); body.r = [0, 0, 0]; legsTo(att, 'sit', e); body.p = L3(standFloor, att.sitP, e); })]);
    vic.lean = 0; T.tilt.r = [0, 0, 0]; T.piv.r = [0, 0, 0]; T.tbl.r = [0, 0, 0];
    items.forEach(x => { liveScene.remove(x.it.n); T.tbl.add(x.it.n); x.it.n.p = x.it.p.slice(); x.it.n.r = [0, 0, 0]; });
    pawnSave.forEach(o => { o.g.p = o.p; o.g.r = o.r; o.g.visible = o.v; }); if (cp) cp.visible = false;
  }
  // skater: rampa za krzesłem, zjazd, wyskok nad stołem i deską w głowę
  async function sceneSkate(att, vic, meVic, ev, victimColor) {
    const cap = (ev.captured && ev.captured[0]) || { color: victimColor, token: ev.token || 0 }, pawn = pawns[cap.color + '-' + cap.token];
    const aSeat = SEATS[att.seat], d = aSeat.dir, P = aSeat.p, body = att.body, sc = att.sc, SH = STAND_H * sc;
    att.sitP = att.sitP || body.p.slice(); hideDice(); setFace(att, 'happy');
    const toL = (w, y) => { const l = seatToLocal(aSeat, w); return [l[0], y + SH, l[2]]; };
    // rampa wyrasta z podłogi
    const rTop = [P[0] + d[0] * 1.75, .85, P[2] + d[1] * 1.75], rBot = [P[0] + d[0] * .85, .02, P[2] + d[1] * .85];
    const ramp = grp([(rTop[0] + rBot[0]) / 2, 0, (rTop[2] + rBot[2]) / 2], [0, Math.atan2(-d[0], -d[1]), 0]); scene.add(ramp);
    const RL = Math.hypot(.9, .83), ang = Math.atan2(.83, .9), wood = MC('#a16207', { spec: .3 }), metal = MC('#6b7280', { spec: 1.2 });
    ramp.add(mesh(GEO.box, wood, [0, .42, 0], [-ang, 0, 0], [.75, .035, RL]));
    ramp.add(mesh(GEO.box, metal, [0, .85, -.47], null, [.78, .04, .1]));
    [-1, 1].forEach(sx => { ramp.add(mesh(GEO.box, wood, [sx * .37, .4, -.15], null, [.03, .8, .6])); });
    ramp.s = [1, .01, 1]; H.sfx.crash && H.sfx.crash(); await tween(450, k => { ramp.s = [1, easeOut(k), 1]; });
    // wstaje i wchodzi na rampę z deską
    const board = grp(), bi = grp([0, 0, .39], [-Math.PI / 2, 0, 0]); board.add(bi); buildBoard(bi); scene.add(board); board.visible = false; if (att.skate) att.skate.visible = false;
    await tween(350, k => { const e = easeInOut(k); legsTo(att, 'stand', e); body.p = L3(att.sitP, toL(P.map((v, i) => i === 1 ? 0 : v + (i === 0 ? d[0] : i === 2 ? d[1] : 0) * .45), 0), e); });
    const top = toL(rTop, rTop[1]); const st0 = body.p.slice(); body.r = [0, Math.PI, 0];
    await tween(500, k => { body.p = [lerp(st0[0], top[0], k), lerp(st0[1], top[1], k) + Math.sin(k * Math.PI) * .25, lerp(st0[2], top[2], k)]; walkLegs(att, k, 2); });
    body.r = [0, 0, 0]; board.visible = true; bubble(att.pid, '🛹 Patrz to!', 1500); H.sfx.whoosh && H.sfx.whoosh();
    const feet = () => xf(body, [0, -SH, 0]), yawW = att.anchor.r[1];
    const putBoard = (pitch, roll) => { const f = feet(); board.p = [f[0], f[1] + .03, f[2]]; board.r = [pitch, yawW, roll]; };
    // zjazd
    const bot = toL(rBot, .05); att.armL.sh.r = [0, 0, -1.1]; att.armR.sh.r = [0, 0, 1.1];
    await tween(520, k => { const e = k * k; body.p = L3(top, bot, e); putBoard(-ang * (1 - e * .3), 0); legsTo(att, 'squat', .4); });
    // wyskok nad stołem prosto w głowę ofiary
    const H0 = headPt(vic, [0, .14, 0]), start = body.p.slice(), hit = toL(H0, H0[1] + .02), apex = Math.max(start[1], hit[1]) + .55;
    H.sfx.whoosh && H.sfx.whoosh(); vic.watch = att; setFace(vic, 'shock');
    await tween(820, k => { const y = (1 - k) * (1 - k) * start[1] + 2 * (1 - k) * k * apex * 1.15 + k * k * hit[1];
      body.p = [lerp(start[0], hit[0], k), y, lerp(start[2], hit[2], k)]; putBoard(0, k * Math.PI * 2); legsTo(att, 'squat', .6 * Math.sin(k * Math.PI)); });
    // uderzenie: zbity przewraca się z krzesłem
    H.sfx.crash && H.sfx.crash(); H.sfx.slap && H.sfx.slap(); vic.watch = null; setFace(vic, 'slapped'); vic.jerk.pitch = .5;
    for (let i = 0; i < 12; i++) emit('shard', H0, [(Math.random() - .5) * 1.4, Math.random() * 1.2, (Math.random() - .5) * 1.4], .6, .012);
    if (meVic) { camJerk = .8; cb.screenFx && cb.screenFx('kick'); } if (pawn) pawn.visible = false;
    tween(420, k => tipChairSet(vic, -1.5 * k * k)).then(() => H.sfx.crash && H.sfx.crash());
    // odbija się i wraca łukiem nad stołem na swoje miejsce
    const back = toL(P.map((v, i) => i === 1 ? 0 : v + (i === 0 ? d[0] : i === 2 ? d[1] : 0) * .45), 0), b0 = body.p.slice();
    await tween(750, k => { body.p = [lerp(b0[0], back[0], k), lerp(b0[1], back[1], k) + Math.sin(k * Math.PI) * .7, lerp(b0[2], back[2], k)]; putBoard(0, -k * Math.PI * 2); });
    H.sfx.step && H.sfx.step(); att.armL.sh.r = [0, 0, 0]; att.armR.sh.r = [0, 0, 0]; restArms(att); setFace(att, 'happy'); bubble(att.pid, '😎', 1000);
    await sleep(500); scene.remove(board); if (att.skate) att.skate.visible = true;
    await Promise.all([tween(400, k => { ramp.s = [1, 1 - k, 1]; }), tween(380, k => { const e = easeInOut(k); body.r = [0, 0, 0]; legsTo(att, 'sit', e); body.p = L3(back, att.sitP, e); })]); scene.remove(ramp);
    await sleep(500); setFace(vic, 'angry'); await tween(700, k => tipChairSet(vic, -1.5 * (1 - easeInOut(k))));
  }

  // MONSTER KILL: seria z karabinu, łuski lecą na stół
  async function sceneAK(att, vic, meVic, ev, victimColor) {
    const cap = (ev.captured && ev.captured[0]) || { color: victimColor, token: ev.token || 0 }, pawn = pawns[cap.color + '-' + cap.token];
    const R_ = att.armR, L_ = att.armL, ws = R_.wr.s ? R_.wr.s[0] : 1; setFace(att, 'angry');
    const gun = grp([0, -.08, .02]); gun.s = [1 / ws, 1 / ws, 1 / ws]; const blk = MC('#1f2937', { spec: 1.2 }), wd = MC('#92400e', { spec: .4 });
    gun.add(mesh(GEO.box, blk, [0, -.12, 0], null, [.035, .3, .05])); gun.add(mesh(GEO.cylLo, blk, [0, -.42, .012], null, [.009, .3, .009]));
    gun.add(mesh(GEO.box, wd, [0, -.24, .03], null, [.032, .14, .03])); gun.add(mesh(GEO.box, wd, [0, .1, .025], [.2, 0, 0], [.03, .18, .06]));
    gun.add(mesh(GEO.box, blk, [0, -.1, .07], [-.35, 0, 0], [.025, .03, .11]));
    R_.wr.add(gun);
    const shW = xf(att.body, shoulderOf(att, -1)), tgt = () => headPt(vic, [0, -.12, 0]), t0g = tgt(), dv = [t0g[0] - shW[0], t0g[1] - shW[1], t0g[2] - shW[2]], dl = Math.hypot(...dv), sc = att.sc;
    const dropY = att.isMe ? .2 * sc : 0; const aim = ikTo(att, -1, [shW[0] + dv[0] / dl * .42 * sc, shW[1] + dv[1] / dl * .42 * sc - dropY, shW[2] + dv[2] / dl * .42 * sc], [0, -.05, 0], [0, 0, 0], { sh: [-1.4, 0, 0], el: [-.3] }, { f: [1.6, 1.6, 1.6, .3], th: [1, 0, .4] });
    await armTo(att, R_, aim, 700, easeInOut);
    armTo(att, L_, ikTo(att, 1, xf(gun, [0, -.25, .02]), [0, -.06, 0], [0, 0, 0], null, { f: [1.4, 1.4, 1.4, 1.4], th: [1, 0, .4] }), 250); await sleep(300);
    H.sfx.rack && H.sfx.rack(); await sleep(350); vic.watch = att; setFace(vic, 'shock');
    const shells = [], st = SEATS[vic.seat], base = vic.anchor.p.slice();
    for (let i = 0; i < 16; i++) {
      const mz = xf(gun, [0, -.58, .012]), t = tgt(), hitP = [t[0] + (Math.random() - .5) * .18, t[1] + (Math.random() - .3) * .25, t[2] + (Math.random() - .5) * .18];
      H.sfx.bang && H.sfx.bang(); if (att.isMe || meVic) camJerk = (Math.random() - .5) * .12;
      const fl = mesh(GEO.ballLo, MC('#fde047', { unlit: true, fog: false }), mz, null, [.03, .03, .03]); scene.add(fl); setTimeout(() => scene.remove(fl), 40);
      const tr = seg(.004, '#fef08a'); tr.set(mz, hitP); setTimeout(() => tr.kill(), 45);
      for (let j = 0; j < 3; j++) emit('shard', hitP, [(Math.random() - .5) * .8, Math.random() * .6, (Math.random() - .5) * .8], .4, .008);
      vic.jerk.pitch = -.2 - Math.random() * .3; vic.jerk.yaw = (Math.random() - .5) * .8; setFace(vic, 'slapped');
      const push = .012 * (i + 1); vic.anchor.p = [base[0] + st.dir[0] * Math.min(.25, push), base[1], base[2] + st.dir[1] * Math.min(.25, push)];
      R_.sh.r = [aim.sh[0] - .12, aim.sh[1] + (Math.random() - .5) * .05, aim.sh[2]]; setTimeout(() => { R_.sh.r = [aim.sh[0], aim.sh[1], aim.sh[2]]; }, 40);
      // łuska wylatuje w bok i ląduje na stole
      const ej = xf(gun, [.03, -.12, 0]), yaw = att.anchor.r[1], sd = [Math.cos(yaw), -Math.sin(yaw)];
      const sh = { n: mesh(GEO.cylLo, MC('#d4a017', { spec: 2.2 }), ej, null, [.005, .022, .005]), v: [sd[0] * (.8 + Math.random() * .6) + (Math.random() - .5) * .4, 1 + Math.random() * .6, sd[1] * (.8 + Math.random() * .6) + (Math.random() - .5) * .4], w: (Math.random() - .5) * 30 }; scene.add(sh.n); shells.push(sh);
      if (i === 5 && meVic) cb.screenFx && cb.screenFx('kick');
      await sleep(65); }
    if (pawn) pawn.visible = false;
    // fizyka łusek
    (async () => { let last = performance.now(); const t0 = last; while (performance.now() - t0 < 1600) { const now = performance.now(), dt = Math.min(.04, (now - last) / 1000); last = now;
      shells.forEach(o => { o.v[1] -= 9.8 * dt; const p = [o.n.p[0] + o.v[0] * dt, o.n.p[1] + o.v[1] * dt, o.n.p[2] + o.v[2] * dt], onT = Math.abs(p[0]) < .82 && Math.abs(p[2]) < .82, fl = (onT ? TOP : 0) + .005;
        if (p[1] < fl) { p[1] = fl; if (o.v[1] < -.3) { o.v[1] = -o.v[1] * .35; H.sfx.clink && Math.random() < .2 && H.sfx.clink(); } else o.v[1] = 0; o.v[0] *= .7; o.v[2] *= .7; o.w *= .7; }
        o.n.p = p; o.n.r = [Math.PI / 2, o.n.r[1] + o.w * dt, 0]; }); await nextFrame(); } })();
    // zbity przewraca się z krzesłem
    vic.watch = null; await tween(420, k => tipChairSet(vic, -1.5 * k * k)); H.sfx.crash && H.sfx.crash();
    for (let i = 0; i < 4; i++) emit('smoke', xf(gun, [0, -.58, 0]), [0, .15, 0], 1.3, .02);
    await sleep(700); armTo(att, L_, restFor(att, 1), 400); await armTo(att, R_, restFor(att, -1), 400); R_.wr.remove(gun); setFace(att, 'happy');
    await sleep(600); vic.anchor.p = base; setFace(vic, 'angry'); await tween(700, k => tipChairSet(vic, -1.5 * (1 - easeInOut(k))));
    setTimeout(() => shells.forEach(o => scene.remove(o.n)), 3000);
  }

  // widły: spod stołu, ładowanie energii, rzut, zbity przybity za szyję do ściany
  function makeFork() { const g = grp(), red = MC('#b91c1c', { spec: 1.6, emis: [.15, 0, 0] });
    g.add(mesh(GEO.cylLo, MC('#dc2626', { spec: 1.2, emis: [.35, .02, .02] }), [0, 0, 0], null, [.016, 1.0, .016]));
    g.add(mesh(GEO.box, red, [0, -.5, 0], null, [.16, .02, .02]));
    [-1, 0, 1].forEach(x => { g.add(mesh(GEO.cylLo, red, [x * .07, -.59, 0], null, [.008, .18, .008])); g.add(mesh(GEO.cone, red, [x * .07, -.69, 0], [Math.PI, 0, 0], [.012, .04, .012])); });
    return g; }
  async function sceneFork(att, vic, meVic, ev, victimColor) {
    const cap = (ev.captured && ev.captured[0]) || { color: victimColor, token: ev.token || 0 }, pawn = pawns[cap.color + '-' + cap.token];
    const R_ = att.armR, ws = R_.wr.s ? R_.wr.s[0] : 1; setFace(att, 'angry');
    const under = seatToWorld(SEATS[att.seat], [-.15, TOP - .15, .72]);
    await armTo(att, R_, ikTo(att, -1, under, [0, -.06, 0], [0, 0, 0], null, { f: [.6, .6, .6, .6], th: [.5, 0, -.3] }), 450, easeInOut); await sleep(200);
    const fork = makeFork(); fork.children.forEach(c => { if (c.mat) c.mat.emis = [.4, .03, .03]; }); fork.p = [0, -.08, .02]; fork.r = [0, 0, 0]; fork.s = [1 / ws, 1 / ws, 1 / ws]; R_.wr.add(fork); H.sfx.whoosh && H.sfx.whoosh();
    // unosi widły nad głowę i ładuje energię
    const up = { sh: [-2.75, .1, -.15], el: [-.35, 0, 0], wr: [-.2, 0, 0], f: [1.5, 1.5, 1.5, 1.5], th: [1, 0, .4] };
    await armTo(att, R_, up, 550, easeOut); bubble(att.pid, '😈🔱', 2000); H.sfx.laser && H.sfx.laser();
    const t0 = performance.now(); while (performance.now() - t0 < 1300) { const k = (performance.now() - t0) / 1300, tp = xf(fork, [0, -.6, 0]);
      for (let i = 0; i < 2; i++) { const n = mesh(GEO.quad, mat({ color: [1, .15 + Math.random() * .3, .05], map: smokeTex, transparent: true, alpha: .8, unlit: true, spec: 0, fog: false }), [tp[0] + (Math.random() - .5) * .4, tp[1] + (Math.random() - .5) * .4, tp[2] + (Math.random() - .5) * .4]); scene.add(n);
        parts.push({ n, v: [(tp[0] - n.p[0]) * 2, (tp[1] - n.p[1]) * 2, (tp[2] - n.p[2]) * 2], life: .45, max: .45, size: .015 + k * .02, type: 'flour' }); }
      R_.sh.r = [up.sh[0] + (Math.random() - .5) * .04 * (1 + k * 3), up.sh[1], up.sh[2]]; if (att.isMe) camJerk = (Math.random() - .5) * .02 * k; await nextFrame(); }
    setFace(vic, 'shock'); vic.watch = att;
    // rzut
    const from = xf(fork, [0, 0, 0]); R_.wr.remove(fork); scene.add(fork); fork.s = [1, 1, 1]; H.sfx.whoosh && H.sfx.whoosh();
    tween(180, k => applyArm(R_, up, { sh: [-1.2, 0, -.1], el: [-.1, 0, 0], wr: [0, 0, 0], f: [.2, .2, .2, .2], th: [.3, 0, .2] }, k));
    const neck = () => headPt(vic, [0, -.13, .02]), aimRot = (a, b) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; return [Math.PI / 2 - Math.atan2(d[1], Math.hypot(d[0], d[2])) * 0 - Math.PI, Math.atan2(d[0], d[2]), 0]; };
    const n0 = neck(); await tween(240, k => { const t = neck(); fork.p = L3(from, t, k); const d = [t[0] - from[0], t[2] - from[2]]; fork.r = [-Math.PI / 2, Math.atan2(d[0], d[1]), 0]; });
    // trafienie: zbity leci z widłami w ścianę za sobą
    H.sfx.crash && H.sfx.crash(); setFace(vic, 'slapped'); vic.watch = null; if (meVic) cb.screenFx && cb.screenFx('kick');
    const vs = SEATS[vic.seat], base = vic.anchor.p.slice(), r0 = vic.anchor.r.slice(), dir = vs.dir;
    const W = 4.95; let tw = 1e9; if (dir[0]) tw = Math.min(tw, ((dir[0] > 0 ? W : -W) - base[0]) / dir[0]); if (dir[1]) tw = Math.min(tw, ((dir[1] > 0 ? W : -W) - base[2]) / dir[1]);
    const lift = .55, wall = [base[0] + dir[0] * (tw - .32), base[1] + lift, base[2] + dir[1] * (tw - .32)];
    const nOff = [neck()[0] - vic.anchor.p[0], neck()[1] - vic.anchor.p[1], neck()[2] - vic.anchor.p[2]];
    await tween(Math.max(350, tw * 90), k => { vic.anchor.p = L3(base, wall, k); vic.anchor.p[1] += Math.sin(k * Math.PI) * .15; vic.anchor.r = [-.2 * k, r0[1], 0]; const nk = neck(); fork.p = [nk[0] - dir[0] * .02, nk[1], nk[2] - dir[1] * .02]; });
    H.sfx.crash && H.sfx.crash(); setTimeout(() => H.sfx.crash && H.sfx.crash(), 70); camJerk = .3;
    const tipW = [base[0] + dir[0] * W * 0 + dir[0] * (tw - .02), neck()[1], base[2] + dir[1] * (tw - .02)];
    fork.p = [tipW[0] - dir[0] * .7, neck()[1], tipW[2] - dir[1] * .7]; fork.r = [-Math.PI / 2, Math.atan2(dir[0], dir[1]), 0];
    for (let i = 0; i < 14; i++) { const b = mesh(GEO.box, MC(i % 2 ? '#8a3a28' : '#5c2418'), [tipW[0], tipW[1], tipW[2]], null, [.04, .02, .025]); scene.add(b); const v = [-dir[0] * (.5 + Math.random()) + (Math.random() - .5), Math.random() * 1.5, -dir[1] * (.5 + Math.random()) + (Math.random() - .5)];
      tween(900, k => { b.p = [tipW[0] + v[0] * k, tipW[1] + v[1] * k - 4.9 * k * k * .81, tipW[2] + v[2] * k]; }).then(() => scene.remove(b)); }
    const hp = vic.anchor.p.slice(); bubble(vic.pid, '😵', 1800);
    // wisi i macha nogami
    const t1 = performance.now(); while (performance.now() - t1 < 1700) { const t = (performance.now() - t1) / 1000; vic.anchor.p = [hp[0], hp[1] - Math.min(.03, t * .02), hp[2]];
      vic.legs && vic.legs.forEach((l, i) => { l.hip.r = [Math.sin(t * 12 + i * 3) * .5, 0, 0]; }); await nextFrame(); }
    if (pawn) pawn.visible = false; setFace(att, 'happy');
    await armTo(att, R_, restFor(att, -1), 300);
    // widły znikają, zbity spada i wraca na miejsce
    scene.remove(fork); await tween(250, k => { vic.anchor.p = [hp[0], hp[1] - lift * k * k, hp[2]]; }); H.sfx.plop && H.sfx.plop();
    legsTo(vic, 'sit', 1);
    await sleep(400); vic.anchor.visible = false; vic.anchor.p = base; vic.anchor.r = r0; await sleep(150); vic.anchor.visible = true; vic.anchor.s = [.01, .01, .01]; setFace(vic, 'sad');
    await tween(350, k => { const e = easeOut(k); vic.anchor.s = [e, e, e]; }); vic.anchor.s = [1, 1, 1];
  }

  // wędkarz: zarzuca wędkę, haczyk łapie zbitego, zamach w bok i zbity wylatuje przez ścianę
  async function sceneFish(att, vic, meVic, ev, victimColor) {
    const cap = (ev.captured && ev.captured[0]) || { color: victimColor, token: ev.token || 0 }, pawn = pawns[cap.color + '-' + cap.token];
    const R_ = att.armR, sc = att.sc, ws = R_.wr.s ? R_.wr.s[0] : 1; setFace(att, 'happy');
    const rod = grp([0, -.08, .01]); rod.s = [1 / ws, 1 / ws, 1 / ws]; R_.wr.add(rod);
    rod.add(mesh(GEO.cylLo, MC('#1f2937', { spec: 1.2 }), [0, -.55, 0], null, [.008, 1.1, .008])); rod.add(mesh(GEO.cylLo, MC('#7c2d12'), [0, -.02, 0], null, [.014, .2, .014]));
    rod.add(mesh(GEO.cyl, MC('#9ca3af', { spec: 2 }), [.022, -.08, 0], [0, 0, Math.PI / 2], [.03, .015, .03]));
    const tip = () => xf(rod, [0, -1.1, 0]), line = seg(.002, '#e5e7eb');
    const hook = grp(); hook.add(mesh(GEO.ring, MC('#d1d5db', { spec: 2 }), [0, 0, 0], [Math.PI / 2, 0, 0], [.012, .25, .012])); hook.add(mesh(GEO.ballLo, MC('#dc2626'), [0, .03, 0], null, [.012, .012, .012])); scene.add(hook);
    let hookAt = null, lineOn = true; (async () => { while (lineOn) { const h = hookAt ? hookAt() : xf(rod, [0, -1.1, 0]); hook.p = h; line.set(tip(), h); await nextFrame(); } line.kill(); scene.remove(hook); })();
    // prezentacja wędki reszcie stołu: unosi ją pionowo, obraca w dłoni i pokazuje każdemu
    rod.s = [.01, .01, .01]; const showRod = { sh: [-1.9, 0, -.25], el: [-1.5, 0, 0], wr: [1.3, 0, 0], f: [1.5, 1.5, 1.5, 1.5], th: [1, 0, .4] };
    await Promise.all([armTo(att, R_, showRod, 550, easeOut), tween(450, k => { const e = easeOut(k) / ws; rod.s = [e, e, e]; })]);
    bubble(att.pid, '🎣 Patrzcie na ten sprzęt', 2400); if (att.isMe) cb.myBubble && cb.myBubble('🎣 Patrzcie na ten sprzęt', 2400); H.sfx.emote && H.sfx.emote();
    const others = Object.values(chars).filter(c => c !== att && !c.spec && c.seat != null);
    att.headOv = [0, 0, 0]; const tp = performance.now();
    while (performance.now() - tp < 2200) { const k = (performance.now() - tp) / 2200, t = k * 2200 / 1000;
      R_.wr.r = [showRod.wr[0], Math.sin(t * 3.5) * .9, Math.sin(t * 2) * .15];
      const o = others[Math.min(others.length - 1, Math.floor(k * Math.max(1, others.length)))];
      if (o) { const lt = worldToBody(att, headPt(o, [0, 0, 0])), hb = worldToBody(att, xf(att.hc, [0, 0, 0])), yT = Math.max(-1.2, Math.min(1.2, Math.atan2(lt[0] - hb[0], lt[2] - hb[2])));
        att.headOv = [0, att.headOv[1] + (yT - att.headOv[1]) * .12, 0]; }
      await nextFrame(); }
    await tween(250, k => { att.headOv = [0, att.headOv[1] * (1 - k), 0]; }); att.headOv = null;
    // zamach do tyłu i zarzut
    const back = { sh: [-2.9, .2, -.2], el: [-.5, 0, 0], wr: [.3, 0, 0], f: [1.5, 1.5, 1.5, 1.5], th: [1, 0, .4] };
    const fwd = { sh: [-1.25, .1, -.15], el: [-.25, 0, 0], wr: [-.4, 0, 0], f: [1.5, 1.5, 1.5, 1.5], th: [1, 0, .4] };
    await armTo(att, R_, back, 450, easeOut); bubble(att.pid, '🎣', 1800); await sleep(150); H.sfx.whoosh && H.sfx.whoosh();
    armTo(att, R_, fwd, 220, easeOut);
    const head = () => headPt(vic, [0, .02, .12]); const s0 = tip(); const flying = { k: 0 };
    hookAt = () => { const t = head(), k = flying.k; return [lerp(s0[0], t[0], k), lerp(s0[1], t[1], k) + Math.sin(k * Math.PI) * .35, lerp(s0[2], t[2], k)]; };
    await tween(520, k => { flying.k = k; }); hookAt = () => head(); H.sfx.poke && H.sfx.poke(); setFace(vic, 'shock'); vic.jerk.pitch = -.3; vic.watch = att;
    if (meVic) cb.screenFx && cb.screenFx('slap'); bubble(vic.pid, '😱', 1500); await sleep(500);
    // zamach wędką w bok: ofiara leci bokiem w najbliższą ścianę
    const vs = SEATS[vic.seat], base = vic.anchor.p.slice(), perp = [-vs.dir[1], vs.dir[0]];
    const side = (Math.abs(base[0] + perp[0]) + Math.abs(base[2] + perp[1])) > (Math.abs(base[0] - perp[0]) + Math.abs(base[2] - perp[1])) ? 1 : -1, dir = [perp[0] * side, perp[1] * side];
    const W = 4.95; let tw = 1e9; if (dir[0]) tw = Math.min(tw, ((dir[0] > 0 ? W : -W) - base[0]) / dir[0]); if (dir[1]) tw = Math.min(tw, ((dir[1] > 0 ? W : -W) - base[2]) / dir[1]);
    const hit = [base[0] + dir[0] * tw, 0, base[2] + dir[1] * tw], beyond = [base[0] + dir[0] * (tw + 1.6), 0, base[2] + dir[1] * (tw + 1.6)];
    const swing = { sh: [-1.7, -1.2 * side, -.6], el: [-.3, 0, 0], wr: [0, 0, 0], f: [1.5, 1.5, 1.5, 1.5], th: [1, 0, .4] };
    H.sfx.whoosh && H.sfx.whoosh(); armTo(att, R_, swing, 300, easeOut); vic.watch = null; setFace(vic, 'slapped');
    const r0 = vic.anchor.r.slice();
    await tween(Math.max(450, tw * 130), k => { const e = k; vic.anchor.p = [lerp(base[0], hit[0], e), base[1] + Math.sin(k * Math.PI) * .9 + k * .4, lerp(base[2], hit[2], e)]; vic.anchor.r = [k * 1.2, r0[1] + k * 5, k * .8]; });
    // ściana się rozwala
    H.sfx.crash && H.sfx.crash(); setTimeout(() => H.sfx.crash && H.sfx.crash(), 80); camJerk = .4;
    const wy = Math.abs(dir[0]) > Math.abs(dir[1]) ? (dir[0] > 0 ? -Math.PI / 2 : Math.PI / 2) : (dir[1] > 0 ? Math.PI : 0), hy = vic.anchor.p[1] + .4;
    const hole = mesh(GEO.quad, MC('#050302', { unlit: true }), [hit[0] - dir[0] * .02, hy, hit[2] - dir[1] * .02], [0, wy, 0], [1.1, 1.3, 1]); scene.add(hole);
    const sky = mesh(GEO.quad, MC('#0b1630', { unlit: true }), [hit[0] - dir[0] * .025, hy, hit[2] - dir[1] * .025], [0, wy, 0], [.85, 1.0, 1]); scene.add(sky);
    const bricks = []; for (let i = 0; i < 26; i++) { const b = mesh(GEO.box, MC(i % 3 ? '#8a3a28' : '#5c2418', { spec: .1 }), [hit[0] + (Math.random() - .5) * .3, hy + (Math.random() - .5) * .8, hit[2] + (Math.random() - .5) * .3], null, [.09, .045, .05]); scene.add(b);
      bricks.push({ b, v: [dir[0] * (1 + Math.random() * 2.5) + (Math.random() - .5) * 2, Math.random() * 2.5, dir[1] * (1 + Math.random() * 2.5) + (Math.random() - .5) * 2], s: (Math.random() - .5) * 12 }); }
    (async () => { let last = performance.now(); const t0 = last; while (performance.now() - t0 < 1500) { const now = performance.now(), dt = Math.min(.04, (now - last) / 1000); last = now;
      bricks.forEach(o => { o.v[1] -= 9.8 * dt; o.b.p = [o.b.p[0] + o.v[0] * dt, Math.max(.03, o.b.p[1] + o.v[1] * dt), o.b.p[2] + o.v[2] * dt]; if (o.b.p[1] <= .03) { o.v = [o.v[0] * .6, 0, o.v[2] * .6]; } o.b.r = [o.b.r[0] + o.s * dt, o.b.r[1] + o.s * dt, 0]; }); await nextFrame(); }
      for (let i = 0; i < 12; i++) emit('smoke', [hit[0], hy, hit[2]], [(Math.random() - .5) * .5, .2, (Math.random() - .5) * .5], 1.5, .05); })();
    const hp = vic.anchor.p.slice(); lineOn = false;
    await tween(400, k => { vic.anchor.p = [lerp(hp[0], beyond[0], k), hp[1] - k * .3, lerp(hp[2], beyond[2], k)]; vic.anchor.r = [1.2 + k, r0[1] + 5 + k * 3, .8]; });
    vic.anchor.visible = false; if (pawn) pawn.visible = false;
    await armTo(att, R_, restFor(att, -1), 400); R_.wr.remove(rod); bubble(att.pid, '🐟 Duża sztuka!', 1600);
    await sleep(1400);
    // ofiara wraca na krzesło, ściana naprawiona
    vic.anchor.p = base; vic.anchor.r = r0; vic.anchor.visible = true; vic.anchor.s = [.01, .01, .01]; setFace(vic, 'sad');
    await tween(350, k => { const e = easeOut(k); vic.anchor.s = [e, e, e]; }); vic.anchor.s = [1, 1, 1];
    scene.remove(hole); scene.remove(sky); bricks.forEach(o => scene.remove(o.b));
  }

  // telekineza: wyciągnięta ręka, pionek drży, unosi się i wylatuje z planszy
  async function sceneTele(att, vic, meVic, ev, victimColor) {
    const cap = (ev.captured && ev.captured[0]) || { color: victimColor, token: ev.token || 0 }, pawn = pawns[cap.color + '-' + cap.token];
    const R_ = att.armR, sc = att.sc; setFace(att, 'angry');
    const p0 = pawn ? pawn.p.slice() : seatToWorld(SEATS[vic.seat], [0, TOP, .3]);
    const sh = xf(att.body, shoulderOf(att, -1)), d = [p0[0] - sh[0], p0[1] + .05 - sh[1], p0[2] - sh[2]], dl = Math.hypot(...d);
    const reach = ikTo(att, -1, [sh[0] + d[0] / dl * .47 * sc, sh[1] + d[1] / dl * .47 * sc, sh[2] + d[2] / dl * .47 * sc], [0, -.06, 0], [0, 0, 0], { sh: [-1.4, 0, 0], el: [-.1] }, { f: [.05, .05, .05, .05], th: [-.2, 0, -.6] });
    await armTo(att, R_, reach, 550, easeInOut); bubble(att.pid, '🧠 ...', 2400); vic.watch = att; setFace(vic, 'shock');
    const glow = () => { if (Math.random() < .5) { const w = pawn ? pawn.p : p0; const n = mesh(GEO.quad, mat({ color: [.7, .4, 1], map: smokeTex, transparent: true, alpha: .7, unlit: true, spec: 0, fog: false }), [w[0] + (Math.random() - .5) * .06, w[1] + Math.random() * .08, w[2] + (Math.random() - .5) * .06]); scene.add(n); parts.push({ n, v: [0, .15, 0], life: .7, max: .7, size: .012, type: 'flour' }); } };
    H.sfx.laser && H.sfx.laser();
    let t0 = performance.now(); while (performance.now() - t0 < 1000) { const k = (performance.now() - t0) / 1000, a = .004 + k * .008;
      if (pawn) { pawn.p = [p0[0] + (Math.random() - .5) * a, p0[1] + Math.random() * a, p0[2] + (Math.random() - .5) * a]; pawn.r = [(Math.random() - .5) * .15, 0, (Math.random() - .5) * .15]; }
      R_.wr.r = [(Math.random() - .5) * .08, 0, (Math.random() - .5) * .08]; glow(); await nextFrame(); }
    t0 = performance.now(); while (performance.now() - t0 < 1100) { const k = (performance.now() - t0) / 1100, e = easeInOut(k);
      if (pawn) { pawn.p = [p0[0] + (Math.random() - .5) * .006, p0[1] + .32 * e, p0[2] + (Math.random() - .5) * .006]; pawn.r = [Math.sin(k * 9) * .2, k * 3, Math.cos(k * 7) * .2]; }
      R_.sh.r = [reach.sh[0] - .25 * e, reach.sh[1], reach.sh[2]]; glow(); await nextFrame(); }
    // nagły rzut ręką: pionek wylatuje poza bar
    const out = [p0[0] * 6 + (Math.random() - .5) * 2, 2.6, p0[2] * 6 + (Math.random() - .5) * 2], top = pawn ? pawn.p.slice() : p0;
    H.sfx.whoosh && H.sfx.whoosh(); tween(160, k => { R_.sh.r = [reach.sh[0] - .25 + .6 * k, reach.sh[1] + .5 * k, reach.sh[2]]; });
    if (pawn) await tween(380, k => { pawn.p = L3(top, out, k * k); pawn.r = [k * 20, k * 12, 0]; });
    if (pawn) pawn.visible = false; H.sfx.crash && H.sfx.crash(); vic.watch = null; setFace(vic, 'sad'); setFace(att, 'happy');
    await armTo(att, R_, restFor(att, -1), 400); R_.wr.r = [0, 0, 0]; await sleep(500);
  }

  // Mario: pizza spod stołu prosto w twarz
  let pizzaTex = null;
  function makePizza() {
    pizzaTex = pizzaTex || canvasTex(256, 256, (g, w, h) => { g.clearRect(0, 0, w, h); const c = w / 2;
      g.fillStyle = '#d4943a'; g.beginPath(); g.arc(c, c, 124, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#c0392b'; g.beginPath(); g.arc(c, c, 108, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fde68a'; for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, r = Math.random() * 95; g.beginPath(); g.ellipse(c + Math.cos(a) * r, c + Math.sin(a) * r, 14, 10, a, 0, 6.28); g.fill(); }
      g.fillStyle = '#9f1d1d'; for (let i = 0; i < 9; i++) { const a = i * .7 + .3, r = 30 + (i % 3) * 25; g.beginPath(); g.arc(c + Math.cos(a) * r, c + Math.sin(a) * r, 13, 0, 6.28); g.fill(); }
      g.fillStyle = '#15803d'; for (let i = 0; i < 6; i++) { const a = i * 1.1, r = 50 + (i % 2) * 30; g.beginPath(); g.ellipse(c + Math.cos(a) * r, c + Math.sin(a) * r, 8, 4, a, 0, 6.28); g.fill(); }
      g.strokeStyle = 'rgba(80,40,10,.5)'; g.lineWidth = 3; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(c, c); g.lineTo(c + Math.cos(i * Math.PI / 4) * 120, c + Math.sin(i * Math.PI / 4) * 120); g.moveTo(c, c); g.lineTo(c - Math.cos(i * Math.PI / 4) * 120, c - Math.sin(i * Math.PI / 4) * 120); g.stroke(); } });
    const pz = grp(); pz.add(mesh(GEO.cyl, MC('#c98a3a', { spec: .3 }), [0, 0, 0], null, [.13, .014, .13]));
    pz.add(mesh(GEO.flat, M('#ffffff', { map: pizzaTex, transparent: true, spec: .4 }), [0, .0075, 0], null, [.26, 1, .26])); return pz;
  }
  async function scenePizza(att, vic, meVic, ev, victimColor) {
    const cap = (ev.captured && ev.captured[0]) || { color: victimColor, token: ev.token || 0 }, pawn = pawns[cap.color + '-' + cap.token];
    const R_ = att.armR, sc = att.sc; setFace(att, 'happy');
    // sięga pod stół
    const under = seatToWorld(SEATS[att.seat], [-.15, TOP - .15, .72]);
    const reach = ikTo(att, -1, under, [0, -.06, 0], [0, 0, 0], null, { f: [.6, .6, .6, .6], th: [.5, 0, -.3] });
    await armTo(att, R_, reach, 450, easeInOut); await sleep(250); H.sfx.whoosh && H.sfx.whoosh();
    const pz = makePizza(); pz.p = [0, -.1, .06]; pz.r = [Math.PI, 0, 0]; pz.s = [1 / sc, 1 / sc, 1 / sc]; R_.wr.add(pz);
    // wyciąga i pokazuje, para leci
    const show = ikTo(att, -1, xf(att.body, [-.12, .5, .38]), [0, -.06, 0], [0, 0, 0], null, { f: [.6, .6, .6, .6], th: [.5, 0, -.3] }); show.wr = [-1.2, 0, 0];
    bubble(att.pid, '🍕 Mamma mia!', 1600);
    const steam = (w) => emit('smoke', w, [(Math.random() - .5) * .05, .12, (Math.random() - .5) * .05], 1.1, .015);
    const fs = snapshotArm(R_); await tween(600, k => { applyArm(R_, fs, show, easeOut(k)); if (Math.random() < .5) steam(xf(pz, [0, .02, 0])); });
    const t0 = performance.now(); while (performance.now() - t0 < 500) { if (Math.random() < .5) steam(xf(pz, [0, .02, 0])); await nextFrame(); }
    // zamach i rzut
    const back = Object.assign({}, show, { sh: [show.sh[0] - .5, show.sh[1] + .6, show.sh[2] + .3] }); await armTo(att, R_, back, 220, easeOut);
    const from = xf(pz, [0, 0, 0]); R_.wr.remove(pz); scene.add(pz); pz.s = [1, 1, 1];
    armTo(att, R_, show, 150, easeOut); H.sfx.whoosh && H.sfx.whoosh(); setFace(vic, 'shock');
    const tgt = () => headPt(vic, [0, 0, .12]); const yaw = Math.atan2(tgt()[0] - from[0], tgt()[2] - from[2]);
    await tween(420, k => { const t = tgt(); pz.p = [lerp(from[0], t[0], k), lerp(from[1], t[1], k) + Math.sin(k * Math.PI) * .18, lerp(from[2], t[2], k)]; pz.r = [k * 1.3, yaw + k * 9, 0]; if (Math.random() < .4) steam(pz.p); });
    // trafienie: pizza na twarzy, odrzut na krześle
    scene.remove(pz); pz.p = [0, 0, .125]; pz.r = [Math.PI / 2, 0, 0]; pz.s = [.85 / (vic.sc || 1) * vic.sc, 1, .85]; vic.hc.add(pz);
    H.sfx.splat && H.sfx.splat(); setFace(vic, 'slapped'); vic.jerk.pitch = -.6; vic.jerk.yaw = (Math.random() - .5);
    for (let i = 0; i < 12; i++) emit(i % 2 ? 'drop' : 'shard', headPt(vic, [0, 0, .14]), [(Math.random() - .5) * 1.2, Math.random() * .9, (Math.random() - .5) * 1.2], .7, .012);
    if (meVic) cb.screenFx && cb.screenFx('pizza');
    if (pawn) { const s0 = pawn.s.slice(); tween(300, kk => { pawn.s = s0.map(v => v * (1 - kk)); }).then(() => { pawn.visible = false; pawn.s = s0; }); }
    const st = SEATS[vic.seat], base = vic.anchor.p.slice();
    await tween(220, k => { const p2 = .18 * easeOut(k); vic.anchor.p = [base[0] + st.dir[0] * p2, base[1], base[2] + st.dir[1] * p2]; vic.anchor.r = [-.18 * Math.sin(k * Math.PI), st.ry, 0]; });
    const t1 = performance.now(); while (performance.now() - t1 < 1300) { if (Math.random() < .35) steam(xf(pz, [0, 0, 0])); await nextFrame(); }
    // pizza spada z twarzy
    const fw = xf(pz, [0, 0, 0]); vic.hc.remove(pz); scene.add(pz); pz.s = [1, 1, 1]; const ground = [fw[0] + st.dir[0] * .1, .01, fw[2] + st.dir[1] * .1];
    tween(500, k => { pz.p = [lerp(fw[0], ground[0], k), lerp(fw[1], ground[1], k * k), lerp(fw[2], ground[2], k)]; pz.r = [Math.PI / 2 * (1 - k), yaw, 0]; }).then(() => setTimeout(() => scene.remove(pz), 2500));
    setFace(vic, 'sad'); await sleep(400);
    const cur = vic.anchor.p.slice(); await tween(600, k => { vic.anchor.p = L3(cur, base, easeInOut(k)); }); vic.anchor.p = base; vic.anchor.r = [0, st.ry, 0];
  }
  // kot w okularach: podnosi okulary i przypala ofiarę laserem z oczu
  async function sceneLaser(att, vic, meVic, ev, victimColor) {
    const cap = (ev.captured && ev.captured[0]) || { color: victimColor, token: ev.token || 0 }, pawn = pawns[cap.color + '-' + cap.token];
    const head = () => headPt(vic, [0, .01, .06]);
    // obrót głowy w stronę ofiary (w układzie ciała kota)
    const lt = worldToBody(att, head()), hb = worldToBody(att, xf(att.hc, [0, 0, 0]));
    const yawT = Math.max(-1.3, Math.min(1.3, Math.atan2(lt[0] - hb[0], lt[2] - hb[2]))), pitchT = Math.max(-.5, Math.min(.6, -Math.atan2(lt[1] - hb[1], Math.hypot(lt[0] - hb[0], lt[2] - hb[2]))));
    att.headOv = [0, 0, 0]; setFace(att, 'angry');
    await tween(450, k => { const e = easeInOut(k); att.headOv = [pitchT * e, yawT * e, 0]; });
    // podnosi okulary łapą
    const sh = att.shades, s0 = sh ? sh.p.slice() : null;
    const lift = ikTo(att, -1, xf(att.hc, att.isMe ? [.11, .06, .07] : [.05, .02, .16]), [0, -.06, 0], [0, 0, 0], null, { f: [.3, .3, .3, .3], th: [.5, 0, -.3] });
    await armTo(att, att.armR, lift, 300, easeOut);
    if (att.isMe && sh) cb.screenFx && cb.screenFx('shades');
    const held = ikTo(att, -1, xf(att.hc, att.isMe ? [.12, .17, .02] : [.05, .1, .13]), [0, -.06, 0], [0, 0, 0], null, { f: [.3, .3, .3, .3], th: [.5, 0, -.3] });
    const la = snapshotArm(att.armR);
    if (sh) await tween(380, k => { const e = easeOut(k); sh.p = [s0[0], s0[1] + .075 * e, s0[2] - .02 * e]; sh.r = [-.9 * e, 0, 0]; applyArm(att.armR, la, held, e); });
    bubble(att.pid, '😼 ...', 900); await sleep(450);
    // laser
    const beams = [-1, 1].map(() => { const o = grp(), i2 = grp(); o.add(i2);
      const core = mesh(GEO.cylLo, MC('#fff1f1', { unlit: true, fog: false }), [0, 0, .5], [Math.PI / 2, 0, 0], [.004, 1, .004]);
      const glow = mesh(GEO.cylLo, MC('#ff1a1a', { unlit: true, transparent: true, alpha: .45, fog: false, order: -2 }), [0, 0, .5], [Math.PI / 2, 0, 0], [.012, 1, .012]);
      i2.add(core); i2.add(glow); scene.add(o); return { o, i2 }; });
    H.sfx.laser && H.sfx.laser(); setFace(vic, 'shock'); vic.watch = att;
    const st = SEATS[vic.seat], base = vic.anchor.p.slice(); let burnt = false;
    if (meVic) cb.screenFx && cb.screenFx('laser');
    const T = 1600, t0 = performance.now();
    while (performance.now() - t0 < T && chars[vic.pid] === vic) { const k = (performance.now() - t0) / T, tg = head();
      [-1, 1].forEach((sx, i) => { const e = xf(att.hc, [sx * .045, .02, .12]), d = [tg[0] + sx * .02 - e[0], tg[1] - e[1], tg[2] - e[2]], len = Math.hypot(...d), b = beams[i];
        b.o.p = e; b.o.r = [0, Math.atan2(d[0], d[2]), 0]; b.i2.r = [-Math.atan2(d[1], Math.hypot(d[0], d[2])), 0, 0]; b.i2.s = [1 + Math.sin(performance.now() / 30) * .2, 1 + Math.sin(performance.now() / 30) * .2, len]; });
      // odpycha ofiarę na krześle od stołu
      const push = .32 * easeOut(Math.min(1, k * 1.6)); vic.anchor.p = [base[0] + st.dir[0] * push, base[1], base[2] + st.dir[1] * push];
      if (Math.random() < .5) emit('smoke', tg, [(Math.random() - .5) * .1, .15, (Math.random() - .5) * .1], 1, .02);
      if (Math.random() < .3) emit('shard', tg, [(Math.random() - .5) * .6, Math.random() * .5, (Math.random() - .5) * .6], .3, .006);
      if (!burnt && k > .3) { burnt = true; setFace(vic, 'slapped'); vic.jerk.pitch = -.3;
        texCache.soot = texCache.soot || canvasTex(128, 128, (g, w, h) => { g.clearRect(0, 0, w, h); for (let i = 0; i < 14; i++) { const x = 34 + Math.random() * 60, y = 40 + Math.random() * 48, r = 10 + Math.random() * 18, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(20,12,8,.85)'); gr.addColorStop(1, 'rgba(20,12,8,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); }
          for (let i = 0; i < 9; i++) { g.fillStyle = 'rgba(255,' + (90 + Math.random() * 80 | 0) + ',20,.9)'; g.beginPath(); g.arc(40 + Math.random() * 48, 48 + Math.random() * 36, 1.5 + Math.random() * 2, 0, 6.28); g.fill(); } });
        const fr = vic.faceM ? null : null; const burn = mesh(GEO.quad, M('#ffffff', { map: texCache.soot, transparent: true, spec: 0, order: 2 }), [0, .005, .128], [-.05, 0, 0], [.13, .13, 1]); attachTemp(vic.hc, burn, 6000);
        if (pawn) { const s0 = pawn.s.slice(); tween(300, kk => { pawn.s = s0.map(v => v * (1 - kk)); }).then(() => { pawn.visible = false; pawn.s = s0; }); } }
      await nextFrame(); }
    beams.forEach(b => scene.remove(b.o)); vic.watch = null;
    // okulary z powrotem, głowa prosto
    if (sh) await tween(350, k => { const e = 1 - easeInOut(k); sh.p = [s0[0], s0[1] + .075 * e, s0[2] - .02 * e]; sh.r = [-.9 * e, 0, 0]; applyArm(att.armR, held, lift, 1 - e); });
    armTo(att, att.armR, restFor(att, -1), 350);
    if (att.isMe && sh) cb.screenFx && cb.screenFx('shadesDown');
    bubble(att.pid, '😎', 1000);
    await tween(400, k => { const e = 1 - easeInOut(k); att.headOv = [pitchT * e, yawT * e, 0]; }); att.headOv = null;
    setFace(vic, 'sad'); await sleep(500);
    // ofiara przysuwa się z powrotem
    const cur = vic.anchor.p.slice(); await tween(700, k => { const e = easeInOut(k); vic.anchor.p = L3(cur, base, e); }); vic.anchor.p = base;
  }
  function seg(r, color) { const o = grp(), i2 = grp(); o.add(i2); i2.add(mesh(GEO.cylLo, MC(color, { spec: .3 }), [0, 0, .5], [Math.PI / 2, 0, 0], [r, 1, r])); scene.add(o);
    return { o, set(a, b) { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1e-4; o.p = a; o.r = [0, Math.atan2(d[0], d[2]), 0]; i2.r = [-Math.atan2(d[1], Math.hypot(d[0], d[2])), 0, 0]; i2.s = [1, 1, l]; }, kill() { scene.remove(o); } }; }
  function makeBall() { texCache.bb = texCache.bb || canvasTex(128, 64, (g, w, h) => { g.fillStyle = '#ea6a1a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#1c1917'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.moveTo(w / 4, 0); g.lineTo(w / 4, h); g.moveTo(w * 3 / 4, 0); g.lineTo(w * 3 / 4, h); g.stroke();
      g.beginPath(); g.ellipse(w / 2, h / 2, w / 6, h / 2, 0, 0, 6.28); g.stroke(); });
    const b = grp(); b.add(mesh(GEO.ball, M('#ffffff', { map: texCache.bb, spec: .5 }), [0, 0, 0], null, [.06, .06, .06])); return b; }
  async function ballHit(att, vic, meVic, ball) {
    setFace(att, 'happy'); bubble(att.pid, '🏀', 1500);
    // kozłowanie
    const hand = att.armR, w0 = () => xf(hand.wr, [0, -.1, 0]); hand.wr.remove(ball); scene.add(ball);
    const dr = { sh: [-.5, 0, .2], el: [-.9, 0, 0], wr: [0, 0, 0], f: [.2, .2, .2, .2], th: [.3, 0, -.4] }; await armTo(att, hand, dr, 200);
    for (let i = 0; i < 3; i++) { const top = w0(); await tween(170, k => { ball.p = [top[0], lerp(top[1], .06, k * k), top[2]]; ball.r = [k * 3, 0, 0]; }); H.sfx.step && H.sfx.step();
      await tween(170, k => { const t = w0(); ball.p = [t[0], lerp(.06, t[1], 1 - (1 - k) * (1 - k)), t[2]]; }); }
    // rzut z bliska w łeb
    const tgt = () => headPt(vic, [0, .02, .02]); const back = ikTo(att, -1, xf(att.body, [-.1, .75, -.05]), [0, -.06, 0], [0, 0, 0], null, { f: [.3, .3, .3, .3] });
    await armTo(att, hand, back, 220, easeOut); const p0 = w0(); ball.p = p0; H.sfx.whoosh && H.sfx.whoosh();
    armTo(att, hand, ikTo(att, -1, tgt(), [0, -.06, 0], [0, 0, 0], null, { f: [.1, .1, .1, .1] }), 140, easeOut);
    await tween(170, k => { const t = tgt(); ball.p = L3(p0, t, k); ball.r = [k * 8, 0, 0]; });
    H.sfx.crash && H.sfx.crash(); vic.watch = null; setFace(vic, 'slapped'); vic.jerk.pitch = .5; vic.jerk.yaw = (Math.random() - .5) * 1.2; vic.wobble = 1;
    if (meVic) { camJerk = .7; cb.screenFx && cb.screenFx('kick'); }
    tween(160, k => { vic.lean = .45 * Math.sin(k * Math.PI); });
    // piłka odbija się od głowy i turla po podłodze
    let v = [(Math.random() - .5) * 1.4, 1.6, (Math.random() - .5) * 1.4], pos = ball.p.slice(), bounces = 0;
    await new Promise(res => { let last = performance.now(); const step = () => { const now = performance.now(), dt = Math.min(.04, (now - last) / 1000); last = now;
      v[1] -= 9.8 * dt; pos = [pos[0] + v[0] * dt, pos[1] + v[1] * dt, pos[2] + v[2] * dt]; ball.p = pos; ball.r = [ball.r[0] + v[2] * dt * 15, 0, ball.r[2] - v[0] * dt * 15];
      const onT = Math.abs(pos[0]) < .83 && Math.abs(pos[2]) < .83, fl = (onT ? TOP : 0) + .06;
      if (pos[1] < fl && v[1] < 0) { pos[1] = fl; v[1] = -v[1] * .6; v[0] *= .8; v[2] *= .8; bounces++; H.sfx.step && H.sfx.step(); if (bounces > 3) { res(); return; } }
      requestAnimationFrame(step); }; step(); });
    setTimeout(() => scene.remove(ball), 2500);
  }
  async function sceneHand(att, vic, meVic) {
    const b = att.armR; setFace(att, 'angry');
    // zakłada świecący pierścień na palec i unosi pięść
    const a = att.armL, ring = grp(); const rs = 1 / (b.wr.s ? b.wr.s[0] : 1);
    ring.add(mesh(GEO.ring, MC('#d4af37', { spec: 2.5 }), [0, 0, 0], null, [.0125, .09, .0125])); ring.add(mesh(GEO.ballLo, MC('#22c55e', { spec: 3, emis: [.1, .6, .2] }), [0, 0, .0135], null, [.0075, .0075, .006]));
    // prawa ręka wyciągnięta, palce rozprostowane; lewa wyjmuje pierścień z kieszeni
    const spotR = xf(att.body, att.isMe ? [-.14, .42, .42] : [-.1, .5, .36]), spotL = xf(att.body, att.isMe ? [.06, .42, .4] : [.06, .5, .34]);
    const showR = ikTo(att, -1, spotR, [0, -.06, 0], [0, 0, 0], null, { f: [.1, .1, .1, .1], th: [.3, 0, -.5] });
    const pocketL = { sh: [.3, 0, -.35], el: [-.7, 0, 0], wr: [0, 0, 0], f: [1.2, 1.2, 1.2, 1.2], th: [.8, 0, .3] };
    await Promise.all([armTo(att, b, showR, 380, easeOut), armTo(att, a, pocketL, 380)]); bubble(att.pid, '💍 ...', 1600);
    a.wr.add(ring); ring.p = [0, -.09, .02]; ring.s = [rs, rs, rs];
    const showL = ikTo(att, 1, spotL, [0, -.06, 0], [0, 0, 0], null, { f: [1.2, 1.2, .3, .3], th: [.6, 0, .3] });
    await armTo(att, a, showL, 450, easeInOut);
    // nasuwa pierścień na palec
    const from = xf(ring, [0, 0, 0]); a.wr.remove(ring); scene.add(ring); ring.s = [1, 1, 1];
    const idx = b.fingers.reduce((m, f) => (f.p[0] > m.p[0] ? f : m), b.fingers[0]); const fing = () => xf(idx, [0, -.014, 0]);
    await tween(500, k => { const e = easeInOut(k), t = fing(); ring.p = L3(from, t, e); ring.r = [0, 0, 0]; });
    scene.remove(ring); idx.add(ring); ring.p = [0, -.014, 0]; ring.r = [0, 0, 0]; ring.s = [rs, rs, rs];
    armTo(att, a, restFor(att, 1), 350); await tween(120, kk => { b.fingers.forEach(f => { f.r = [kk * 1.6, 0, 0]; }); }); H.sfx.six && H.sfx.six();
    for (let i = 0; i < 24; i++) { const n = mesh(GEO.quad, mat({ color: [.3, 1, .4], map: smokeTex, transparent: true, alpha: .8, unlit: true, spec: 0, fog: false }), xf(ring, [0, 0, 0])); scene.add(n); parts.push({ n, v: [(Math.random() - .5) * .6, Math.random() * .6, (Math.random() - .5) * .6], life: .8, max: .8, size: .02, type: 'flour' }); if (i % 4 === 0) await nextFrame(); }
    const up = { sh: [-2.5, 0, -.2], el: [-.6, 0, 0], wr: [0, 0, 0], f: [1.6, 1.6, 1.6, 1.6], th: [1, 0, .4] };
    await armTo(att, b, up, 350, easeOut); await sleep(200); setTimeout(() => idx.remove(ring), 3500);

    const skin = MC(H.TONES[(att.L && att.L.tone) != null ? att.L.tone : 1] || '#f1c27d', { spec: .3 });
    const hand = grp(); const S2 = .9; hand.s = [S2, S2, S2];
    hand.add(mesh(GEO.ball, skin, [0, 0, 0], null, [.22, .07, .26]));
    [-.15, -.05, .05, .15].forEach((x, i) => hand.add(mesh(GEO.cylLo, skin, [x, 0, .3 + (i === 1 || i === 2 ? .03 : 0)], [Math.PI / 2, 0, 0], [.045, .2, .045])));
    hand.add(mesh(GEO.cylLo, skin, [.25, 0, .02], [Math.PI / 2, -.9, 0], [.05, .18, .05]));
    hand.add(mesh(GEO.cylLo, skin, [0, .02, -.32], [Math.PI / 2, 0, 0], [.13, .2, .1]));
    const vd = SEATS[vic.seat].dir, vh = headPt(vic, [0, .14, 0]);
    hand.r = [0, Math.atan2(-vd[0], -vd[1]), 0];
    const top = [vh[0], 3.35, vh[2]], hit = [vh[0], vh[1] - .02, vh[2]];
    hand.p = top; scene.add(hand); H.sfx.whoosh && H.sfx.whoosh(); setFace(vic, 'shock');
    await sleep(300);
    await tween(260, k => { hand.p = L3(top, hit, k * k); });
    H.sfx.crash && H.sfx.crash(); setFace(vic, 'slapped');
    if (meVic) { camJerk = .8; cb.screenFx && cb.screenFx('kick'); }
    const a0 = vic.anchor.s.slice();
    await tween(140, k => { vic.anchor.s = [a0[0] * (1 + .5 * k), a0[1] * (1 - .62 * k), a0[2] * (1 + .5 * k)]; hand.p = [hit[0], hit[1] - .3 * k, hit[2]]; });
    for (let i = 0; i < 12; i++) emit('smoke', [hit[0], TOP + .1, hit[2]], [(Math.random() - .5) * .8, .1, (Math.random() - .5) * .8], 1.2, .03);
    await sleep(700);
    await tween(420, k => { hand.p = L3([hit[0], hit[1] - .3, hit[2]], top, easeInOut(k)); });
    scene.remove(hand);
    await sleep(300);
    await tween(380, k => { const e = 1 - Math.pow(1 - k, 3), o = Math.sin(k * Math.PI * 2.5) * (1 - k) * .25; vic.anchor.s = [a0[0] * (1.5 - .5 * e), a0[1] * (.38 + .62 * e + o), a0[2] * (1.5 - .5 * e)]; });
    vic.anchor.s = a0; setFace(vic, 'sad');
    await restArmsTo(att, 200); restArms(att);
  }

  // ---- „Ile ten wers kosztował?”: obchodzi ofiarę dookoła po podłodze i wali jej głową o stół
  async function sceneVerse(att, vic, meVic, ballMode) {
    att.camLook = () => headPt(vic, [0, -.05, 0]); att.camBack = !ballMode;
    const aSeat = SEATS[att.seat], vSeat = SEATS[vic.seat], body = att.body, sc = att.sc;
    att.sitP = att.sitP || body.p.slice();
    const standFloor = [0, STAND_H * sc, -.45];
    await tween(380, k => { const e = easeInOut(k); legsTo(att, 'stand', e); body.p = L3(att.sitP, standFloor, e); });
    const ang = p => Math.atan2(p[0], p[2]); let a0 = ang(aSeat.p), a1 = ang(vSeat.p); let d = a1 - a0; d = Math.atan2(Math.sin(d), Math.cos(d));
    const side = d >= 0 ? -1 : 1; a1 = a0 + d + side * .55; const R0 = 1.55, path = [];
    const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / .3)); for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; path.push([Math.sin(a) * R0, 0, Math.cos(a) * R0]); }
    // dookoła ofiary (od zewnętrznej strony)
    const c = vSeat.p, dir = [vSeat.dir[0], vSeat.dir[1]], perp = [-dir[1], dir[0]];
    const around = [-side * 1.4, -side * .5, side * .5, side * 1.4, side * .4, -side * .5, -side * 1.3].map(f => [c[0] + (dir[0] * Math.cos(f) + perp[0] * Math.sin(f)) * .6, 0, c[2] + (dir[1] * Math.cos(f) + perp[1] * Math.sin(f)) * .6]);
    const final = [c[0] - perp[0] * side * (.6 + Math.max(0, (vic.wide || 1) - 1) * .2 + Math.max(0, vic.sc - 1) * .25) + dir[0] * .02, 0, c[2] - perp[1] * side * (.6 + Math.max(0, (vic.wide || 1) - 1) * .2 + Math.max(0, vic.sc - 1) * .25) + dir[1] * .02];
    const all = [[...xf(body, [0, 0, 0])].map((v, i) => i === 1 ? 0 : v), ...path, ...around, final];
    const toL = w => { const l = seatToLocal(aSeat, w); return [l[0], STAND_H * sc, l[2]]; };
    let spd = 2.3;
    const walk = async pts => { for (let i = 1; i < pts.length; i++) { const A = toL(pts[i - 1]), B = toL(pts[i]), len = Math.hypot(B[0] - A[0], B[2] - A[2]); if (len < .02) continue;
      body.r = [0, Math.atan2(B[0] - A[0], B[2] - A[2]), 0]; await tween(Math.max(110, len / (spd * Math.max(.75, sc)) * 1000), k => { body.p = [lerp(A[0], B[0], k), A[1] + Math.abs(Math.sin(k * Math.PI * 2)) * .02, lerp(A[2], B[2], k)]; walkLegs(att, k, 2); }); } };
    let ball = null; if (ballMode) { ball = makeBall(); ball.p = [0, -.12, .02]; att.armR.wr.add(ball); att.armR.sh.r = [-.3, 0, .1]; }
    await walk(all); spd = 2.8;
    const hv = headPt(vic, [0, 0, 0]), F = toL(final); body.r = [0, Math.atan2(seatToLocal(aSeat, hv)[0] - F[0], seatToLocal(aSeat, hv)[2] - F[2]), 0]; legsTo(att, 'stand', 1); restArms(att);
    await nextFrame(); await nextFrame();
    if (ballMode) { await ballHit(att, vic, meVic, ball); }
    else {
    // nachyla się, obejmuje zbitego ręką za ramiona i pyta
    const yawA = att.anchor.r[1] + att.body.r[1];
    const farSh = () => { const a = xf(vic.body, shoulderOf(vic, 1)), b = xf(vic.body, shoulderOf(vic, -1)), me = xf(att.body, [0, 0, 0]); return (Math.hypot(a[0] - me[0], a[2] - me[2]) > Math.hypot(b[0] - me[0], b[2] - me[2]) ? a : b).map((v, k) => k === 1 ? v + .05 : v); };
    const hugP = () => ikTo(att, 1, farSh(), [0, -.06, 0], [0, 0, 0], { sh: [-1.5, 0, 0], el: [-1.3] }, { f: [.6, .6, .6, .6], th: [.4, 0, .3] });
    setFace(att, 'angry'); await Promise.all([armTo(att, att.armL, hugP(), 450, easeInOut), tween(450, k => { body.r = [.25 * easeInOut(k), body.r[1], 0]; })]);
    vic.watch = att; setFace(vic, 'shock'); bubble(att.pid, 'Ile ten wers kosztował?', 2600); if (att.isMe) cb.myBubble && cb.myBubble('Ile ten wers kosztował?', 2600); H.sfx.emote && H.sfx.emote();
    let hugOn = true; (async () => { while (hugOn) { applyArm(att.armL, snapshotArm(att.armL), hugP(), .35); await nextFrame(); } })();
    await sleep(1600);
    // chwyta za kark i wali głową w stół
    const neck = () => headPt(vic, [0, -.06, -.1]), grabP = () => ikTo(att, -1, neck(), [0, -.06, 0], [0, 0, 0], null, { f: [1.3, 1.3, 1.3, 1.3], th: [.9, 0, .4] });
    await armTo(att, att.armR, grabP(), 260, easeOut); vic.watch = null;
    let grip = true; (async () => { while (grip) { applyArm(att.armR, snapshotArm(att.armR), grabP(), .5); await nextFrame(); } })();
    await tween(150, k => { vic.lean = .85 * k * k; }); H.sfx.crash && H.sfx.crash(); setFace(vic, 'slapped'); vic.jerk.pitch = .35; camJerk = meVic ? .7 : camJerk;
    if (meVic) cb.screenFx && cb.screenFx('kick');
    const smash = headPt(vic, [0, -.05, .05]); for (let i = 0; i < 14; i++) emit('shard', smash, [(Math.random() - .5) * 1.2, Math.random() * .9, (Math.random() - .5) * 1.2], .7, .012);
    // dociska i szoruje głową po planszy: plansza się drze i pęka
    const vb = vic.anchor.p.slice(), vs = SEATS[vic.seat], pp = [-vs.dir[1], vs.dir[0]], cracks = [];
    const crackM = MC('#1c1410', { transparent: true, alpha: .75, spec: 0 });
    H.sfx.strain && H.sfx.strain();
    const t0 = performance.now(); let lastC = 0;
    while (performance.now() - t0 < 1700) { const t = (performance.now() - t0) / 1000, sw = Math.sin(t * 9) * .1;
      vic.anchor.p = [vb[0] + pp[0] * sw, vb[1], vb[2] + pp[1] * sw]; vic.lean = .86 + Math.sin(t * 18) * .02; vic.jerk.yaw = Math.sin(t * 9) * .3; body.r = [.28, body.r[1], 0];
      const h = headPt(vic, [0, -.06, .02]);
      if (Math.random() < .6) emit('shard', [h[0], TOP + .01, h[2]], [(Math.random() - .5) * .9, .4 + Math.random() * .6, (Math.random() - .5) * .9], .6, .009);
      if (t - lastC > .12 && cracks.length < 14) { lastC = t; const c = mesh(GEO.flat, crackM, [h[0] + (Math.random() - .5) * .05, TOP + .004 + cracks.length * .0003, h[2] + (Math.random() - .5) * .05], [0, Math.random() * 3.14, 0], [.11 + Math.random() * .08, 1, .012 + Math.random() * .01]); scene.add(c); cracks.push(c); }
      if (meVic) camJerk = Math.sin(t * 18) * .08;
      await nextFrame(); }
    H.sfx.crash && H.sfx.crash(); grip = false; hugOn = false; vic.anchor.p = vb; vic.jerk.yaw = 0;
    tween(300, k => { body.r = [.28 * (1 - k), body.r[1], 0]; });
    setTimeout(() => cracks.forEach(c => scene.remove(c)), 2500);
    }
    await sleep(500); await tween(520, k => { vic.lean = .78 * (1 - easeInOut(k)); }); vic.lean = 0;
    await restArmsTo(att, 200);
    await walk([final, ...path.slice().reverse(), all[0]]);
    await tween(360, k => { const e = easeInOut(k); body.r = [0, 0, 0]; legsTo(att, 'sit', e); body.p = L3(standFloor, att.sitP, e); });
  }

  // ---- pojedynek: kamień, papier, nożyce na stole
  let duelPair = null;
  async function duelStart(aPid, vPid) {
    const A = chars[aPid], V = chars[vPid]; if (!A || !V) return;
    duelPair = [A, V]; inScene++;
    for (const c of duelPair) { c.busy = true; c.duel = true; ++c.gestId; }
    const da = SEATS[A.seat].dir, dv = SEATS[V.seat].dir, mid = [(da[0] + dv[0]) * .15, (da[1] + dv[1]) * .15], u = [da[0] - dv[0], da[1] - dv[1]], ul = Math.hypot(u[0], u[1]) || 1;
    const gap = .46 + Math.max(0, A.sc - 1) * .25 * (A.wide || 1) + Math.max(0, V.sc - 1) * .25 * (V.wide || 1), ga = Math.min(.62, gap); const pa = [mid[0] + u[0] / ul * ga, 0, mid[1] + u[1] / ul * ga], pv = [mid[0] - u[0] / ul * ga, 0, mid[1] - u[1] / ul * ga];
    if (A.isMe) A.camPitchAdd = -.28; if (V.isMe) V.camPitchAdd = -.28;
    await Promise.all([goOnTable(A, pa, pv), goOnTable(V, pv, pa)]);
  }
  const RPS_F = { k: [1.7, 1.7, 1.7, 1.7], p: [0, 0, 0, 0], n: [1.7, 1.7, 0, 0] }, RPS_TH = { k: [1.1, 0, .4], p: [0, 0, -.6], n: [1.2, 0, .4] }, RPS_EMO = { k: '✊', p: '✋', n: '✌️' };
  async function duelRound(pa, pv, res) {
    if (!duelPair) return; const [A, V] = duelPair;
    // ręka przed sobą, w stronę przeciwnika: dobrze widoczna z pierwszej i trzeciej osoby, przy każdym wzroście
    const spot = (c, dy) => worldToBody(c, xf(c.body, [-.05 * (c.wide || 1), (c.isMe ? .48 : .56) + dy, c.isMe ? .4 : .32]));
    const hp = (c, dy, p) => { const P = ikArm(c, -1, spot(c, dy).map((v, i) => v / (i === 1 ? 1 : 1)), [0, -.06, 0], [0, 0, 0], { sh: [-1.3, 0, 0], el: [-.6] });
      return { sh: P.sh, el: P.el, wr: [0, 0, p === 'p' ? -1.4 : 0], f: RPS_F[p || 'k'], th: RPS_TH[p || 'k'] }; };
    for (const c of duelPair) { c.wrS0 = c.wrS0 || c.armR.wr.s.slice(); c.armR.wr.s = c.wrS0.map(v => v * 1.35); }
    await Promise.all(duelPair.map(c => armTo(c, c.armR, hp(c, 0), 250)));
    for (let i = 0; i < 3; i++) { H.sfx.step && H.sfx.step(); const U = duelPair.map(c => hp(c, .14)), D = duelPair.map(c => hp(c, 0));
      await tween(300, k => { const y = Math.sin(k * Math.PI); duelPair.forEach((c, n) => applyArm(c.armR, D[n], U[n], y)); }); }
    await Promise.all([armTo(A, A.armR, hp(A, 0, pa), 120), armTo(V, V.armR, hp(V, 0, pv), 120)]);
    bubble(A.pid, RPS_EMO[pa], 1600); bubble(V.pid, RPS_EMO[pv], 1600); H.sfx.emote && H.sfx.emote();
    await sleep(800);
    if (res === 'tie') { setFace(A, 'shock'); setFace(V, 'shock'); }
    else { const [W, L] = res === 'a' ? [A, V] : [V, A]; setFace(W, 'happy'); setFace(L, 'sad'); H.sfx.six && H.sfx.six(); }
    await sleep(700);
  }
  // przegrany wraca na krzesło, zwycięzca czeka na stole i zaraz robi swoją scenkę
  async function duelEnd(winnerPid) {
    if (!duelPair) return; const pair = duelPair; duelPair = null;
    pair.forEach(c => { if (c.wrS0) c.armR.wr.s = c.wrS0.slice(); }); await Promise.all(pair.map(c => restArmsTo(c, 200)));
    const back = pair.filter(c => c.pid !== winnerPid), stay = pair.find(c => c.pid === winnerPid);
    await Promise.all(back.map(c => goBack(c)));
    for (const c of back) { if (c.sitP) c.body.p = c.sitP.slice(); c.body.r = [0, 0, 0]; sitPose(c); restArms(c); c.busy = false; c.duel = false; c.camPitchAdd = 0; }
    if (stay) { stay.duel = false; stay.onTable = true;
      // zabezpieczenie: jeśli scenka nie ruszy, zwycięzca wraca na krzesło
      setTimeout(() => { if (stay.onTable && chars[stay.pid] === stay) { stay.onTable = false; if (stay.sitP) stay.body.p = stay.sitP.slice(); stay.body.r = [0, 0, 0]; sitPose(stay); restArms(stay); stay.busy = false; stay.camPitchAdd = 0; } }, 12000); }
    inScene--;
  }

  // ---- memy: ośla czapka, muchy
  let dunceId = null;
  function setDunce(pid) {
    if (dunceId === pid && (!pid || (chars[pid] && chars[pid].dunce))) return;
    for (const id in chars) { const c = chars[id]; if (c.dunce) { c.hc.remove(c.dunce); c.dunce = null; } }
    dunceId = pid; const c = pid && chars[pid]; if (!c) return;
    const g = grp([0, .1, -.01], [-.12, 0, 0]);
    g.add(mesh(GEO.cone, MC('#f5f5f4'), [0, .14, 0], null, [.085, .3, .085]));
    g.add(mesh(GEO.cyl, MC('#dc2626'), [0, .03, 0], null, [.088, .025, .088]));
    [-1, 1].forEach(sx => { g.add(mesh(GEO.ball, MC('#9ca3af'), [sx * .09, .1, 0], [0, 0, -sx * .35], [.025, .1, .02])); g.add(mesh(GEO.ball, MC('#f9a8d4'), [sx * .093, .1, .012], [0, 0, -sx * .35], [.012, .07, .008])); });
    c.hc.add(g); c.dunce = g;
  }
  function setFlies(pid, ms) {
    const c = chars[pid]; if (!c) return;
    if (!ms) { if (c.flies) { c.flies.forEach(f => c.hc.remove(f)); c.flies = null; } return; }
    if (!c.flies) { c.flies = [0, 1, 2].map(i => { const f = grp(); f.add(mesh(GEO.ballLo, MC('#111111'), [0, 0, 0], null, [.012, .009, .016])); [-1, 1].forEach(sx => f.add(mesh(GEO.ballLo, MC('#cbd5e1', { transparent: true, alpha: .6 }), [sx * .012, .006, 0], null, [.012, .003, .008]))); f.ph = i * 2.1; c.hc.add(f); return f; }); }
    clearTimeout(c.fliesT); if (ms > 0 && isFinite(ms)) c.fliesT = setTimeout(() => setFlies(pid, 0), ms);
  }

  // ------------------------------------------------------------ ruchome pionki, gesty, etykiety
  function setMovable(list, color) {
    movable = list || []; movableColor = color;
    for (const k in pawns) { const [c, i] = k.split('-').map(Number); pawns[k].ring.visible = c === color && movable.includes(i); }
    numBadges.forEach(b => b.remove()); numBadges = [];
    if (movable.length > 1) movable.forEach((i, n) => { const b = document.createElement('div'); b.className = 'num3d'; b.textContent = n + 1; b.onclick = e => { e.stopPropagation(); cb.onPawn(color, i); }; b.dataset.k = color + '-' + i; labelsEl.appendChild(b); numBadges.push(b); });
  }
  let shields = [];
  function shield(color, token) {
    const g = pawns[color + '-' + token]; if (!g || !g.visible) return; const w = g.worldPos(); const root = grp([w[0], TOP + .002, w[2]]);
    const dm = M('#38bdf8', { transparent: true, alpha: .3, unlit: true, spec: 0, fog: false, order: 4 }), rm = M('#7dd3fc', { transparent: true, alpha: .9, unlit: true, spec: 0, fog: false, order: 4 });
    const dome = mesh(GEO.halfBall, dm, [0, 0, 0], null, [.001, .001, .001]), ring = mesh(GEO.ring, rm, [0, .002, 0], null, [.001, .3, .001]); root.add(dome); root.add(ring); scene.add(root);
    const lab = document.createElement('div'); lab.className = 'shield3d'; lab.textContent = '🛡️ TARCZA S*KO'; labelsEl.appendChild(lab);
    shields.push({ root, dome, ring, dm, rm, lab, w, t0: performance.now() }); H.sfx.shield && H.sfx.shield();
  }
  function chooseNth(n) { if (movable.length > n && movableColor != null) cb.onPawn(movableColor, movable[n]); }
  async function showWatch(ch) {
    if (!ch.watch || ch.busy) return; ch.armBusyUntil = performance.now() + 3200; const id = ++ch.gestId, a = ch.armL, b = ch.armR;
    const P = Object.assign(ikArm(ch, 1, [.02, .62, .34], [0, .04, 0], [0, 0, 0], { sh: [-1.4, .4, 0], el: [-1.4] }), { f: [1.4, 1.4, 1.4, 1.4], th: [1, 0, .5] }); P.wr = [0, 0, 0];
    const fa = snapshotArm(a); await tween(380, k => { if (ch.gestId === id) applyArm(a, fa, P, easeOut(k)); });
    bubble(ch.pid, '💎 Widzisz ten zegarek?', 2600); H.sfx.six && H.sfx.six();
    const t0 = performance.now(); while (performance.now() - t0 < 2200 && ch.gestId === id) { a.sh.r[1] = P.sh[1] + Math.sin((performance.now() - t0) / 220) * .25;
      if (Math.random() < .3) emit('shard', xf(ch.watch, [0, 0, 0]), [(Math.random() - .5) * .4, Math.random() * .5, (Math.random() - .5) * .4], .6, .008); await nextFrame(); }
    if (ch.gestId !== id) return; const f2 = snapshotArm(a); await tween(380, k => { if (ch.gestId === id) applyArm(a, f2, restFor(ch, 1), easeInOut(k)); });
  }
  async function showSpin(ch) {
    if (ch.busy || !ch.hc) return; const id = ++ch.gestId; ch.armBusyUntil = performance.now() + 3200;
    const live = () => ch.gestId === id && chars[ch.pid] === ch && !ch.busy, a = ch.armR;
    const up = { sh: [-2.2, 0, -.15], el: [-1.3, 0, 0], wr: [0, 0, 0], f: [1.6, 0, 1.6, 1.6], th: [1, 0, .4] };
    if (ch.isMe) Object.assign(up, { sh: [-1.5, .3, -.15], el: [-1.6, 0, 0] });
    await armTo(ch, a, up, 380, easeOut); if (!live()) return;
    const ball = makeBall(); ball.p = [-.009 * -a.side, -.2, 0]; ball.s = [.01, .01, .01]; a.wr.add(ball); setFace(ch, 'happy'); bubble(ch.pid, '🏀', 2000);
    await tween(200, k => { ball.s = [k, k, k]; });
    const t0 = performance.now(); while (performance.now() - t0 < 2200 && live()) { const t = (performance.now() - t0) / 1000; ball.r = [0, t * 18, .15 * Math.sin(t * 3)]; ball.p = [-.009 * -a.side + Math.sin(t * 18) * .004, -.2 + Math.sin(t * 6) * .003, 0]; await nextFrame(); }
    await tween(180, k => { ball.s = [1 - k, 1 - k, 1 - k]; }); a.wr.remove(ball);
    if (live()) await armTo(ch, a, restFor(ch, -1), 380);
  }
  async function showBurp(ch) {
    if (ch.busy || !ch.hc) return; const id = ++ch.gestId; ch.armBusyUntil = performance.now() + 2600;
    const live = () => ch.gestId === id && chars[ch.pid] === ch && !ch.busy;
    ch.headOv = [0, 0, 0]; await tween(350, k => { if (live()) ch.headOv = [-.45 * easeOut(k), 0, 0]; });
    if (!live()) { ch.headOv = null; return; }
    setFace(ch, 'shock'); H.sfx.burp && H.sfx.burp(); bubble(ch.pid, '🤢 BEEEEEK', 1800);
    const yaw = ch.anchor.r[1] + ch.body.r[1], t0 = performance.now();
    while (performance.now() - t0 < 900 && live()) { const k = (performance.now() - t0) / 900; ch.headOv = [lerp(-.45, .25, easeOut(Math.min(1, k * 3))), Math.sin(k * 30) * .05, 0]; ch.wobble = .3;
      const m = mouthPos(ch); if (m && Math.random() < .7) { const n = mesh(GEO.quad, mat({ color: [.6, .85, .3], map: smokeTex, transparent: true, alpha: .6, unlit: true, spec: 0, fog: false }), m); scene.add(n);
        parts.push({ n, v: [Math.sin(yaw) * .7 + (Math.random() - .5) * .25, .12 + Math.random() * .1, Math.cos(yaw) * .7 + (Math.random() - .5) * .25], life: 1.4, max: 1.4, size: .035, type: 'flour' }); }
      await nextFrame(); }
    await tween(300, k => { if (ch.headOv) ch.headOv = [.25 * (1 - k), 0, 0]; }); ch.headOv = null; setFace(ch, 'happy');
  }
  async function showFlour(ch) {
    if (ch.busy || !ch.hc) return; ch.armBusyUntil = performance.now() + 4300; const id = ++ch.gestId, sc = ch.sc || 1;
    const yaw = ch.anchor.r[1] + ch.body.r[1], fw = [Math.sin(yaw), 0, Math.cos(yaw)], rt = [Math.cos(yaw), 0, -Math.sin(yaw)];
    const m = mouthPos(ch), me = ch.isMe, fd = (me ? .3 : .2) * sc, c = [m[0] + fw[0] * fd, m[1] - (me ? .2 : .085) * sc, m[2] + fw[2] * fd];
    const bowl = grp(c); bowl.r = [0, yaw, 0]; bowl.s = [.01, .01, .01];
    bowl.add(mesh(GEO.halfBall, MC('#f1f5f9', { spec: 1.6 }), [0, 0, 0], [Math.PI, 0, 0], [.08, .055, .08]));
    bowl.add(mesh(GEO.ring, MC('#e2e8f0', { spec: 1.6 }), [0, 0, 0], null, [.08, .12, .08]));
    const fl = mesh(GEO.halfBall, MC('#fafaf9', { spec: .05 }), [0, -.004, 0], null, [.074, .022, .074]); bowl.add(fl); scene.add(bowl);
    const side = s => { const sh = xf(ch.body, shoulderOf(ch, s)); const d = (sh[0] - c[0]) * rt[0] + (sh[2] - c[2]) * rt[2] >= 0 ? 1 : -1;
      return [c[0] + rt[0] * d * .1 * sc - fw[0] * .01, c[1] - .035, c[2] + rt[2] * d * .1 * sc - fw[2] * .01]; };
    const hold = { f: [1.1, 1.1, 1.1, 1.1], th: [.6, 0, .3] };
    const PL = ikTo(ch, 1, side(1), [0, -.06, 0], [0, 0, 0], null, hold), PR = ikTo(ch, -1, side(-1), [0, -.06, 0], [0, 0, 0], null, hold);
    const live = () => ch.gestId === id && chars[ch.pid] === ch;
    const fa = snapshotArm(ch.armL), fb = snapshotArm(ch.armR);
    await tween(350, k => { if (!live()) return; const e = easeOut(k); applyArm(ch.armL, fa, PL, e); applyArm(ch.armR, fb, PR, e); bowl.s = [e, e, e]; });
    if (!live()) { scene.remove(bowl); return; }
    bubble(ch.pid, '🥣 Patrz na to...', 1100); await sleep(700);
    if (!live()) { scene.remove(bowl); return; }
    bubble(ch.pid, '🌬️ PFFFFF', 1600); H.sfx.whoosh && H.sfx.whoosh();
    const t0 = performance.now(), T = 1400; let last = t0;
    while (performance.now() - t0 < T && live()) { const now = performance.now(), k = (now - t0) / T;
      const n = Math.max(1, Math.round((now - last) / 16 * 2)); last = now;
      for (let i = 0; i < n; i++) { const sp = 1.7 + Math.random() * .5;
        emit('flour', [c[0] + fw[0] * .04, c[1] + .03 + (me ? .06 : 0), c[2] + fw[2] * .04], [fw[0] * sp + (Math.random() - .5) * .3, .12 + (Math.random() - .5) * .2, fw[2] * sp + (Math.random() - .5) * .3], 1.3, .018); }
      const f = Math.max(.05, 1 - k); fl.s = [.074 * (.6 + .4 * f), .022 * f, .074 * (.6 + .4 * f)]; await nextFrame(); }
    await sleep(350); const ga = snapshotArm(ch.armL), gb = snapshotArm(ch.armR), ra = restFor(ch, 1), rb = restFor(ch, -1);
    await tween(380, k => { const e = easeInOut(k); bowl.s = [1 - e, 1 - e, 1 - e]; if (live()) { applyArm(ch.armL, ga, ra, e); applyArm(ch.armR, gb, rb, e); } });
    scene.remove(bowl);
  }
  function gesture(pid, g) { const ch = chars[pid]; if (!ch) return; if (g === 'watch') showWatch(ch); else if (g === 'flour') showFlour(ch); else if (g === 'burp') showBurp(ch); else if (g === 'spin') showSpin(ch); else playGesture(ch, g); }
  function startSmoke(pid) { const ch = chars[pid]; if (ch) smoke(ch); }
  function setLook(pid, y, p) { const ch = chars[pid]; if (ch) { ch.look.ty = y; ch.look.tp = p; } }
  function bubble(pid, text, ms, cls) { const ch = chars[pid]; if (!ch || !ch.label) return; const b = ch.label.querySelector('.bub'); b.textContent = text; b.classList.toggle('long', text.length > 8); b.classList.toggle('skill', cls === 'skill');
    b.style.setProperty('--d', (ms || 2400) + 'ms'); b.classList.remove('on'); void b.offsetWidth; b.classList.add('on'); }
  const moodT = {};
  function mood(pid, m, ms) { const ch = chars[pid]; if (!ch) return; setFace(ch, m); clearTimeout(moodT[pid]); if (ms) moodT[pid] = setTimeout(() => { const c = chars[pid]; if (c && !c.busy && !c.busy2) setFace(c, 'idle'); }, ms); }
  function hideDice() { if (dice) { dice.visible = false; dice.shadow.visible = false; } if (diceRing) diceRing.visible = false; if (diceLabel) diceLabel.style.display = 'none'; }
  function updateLabels(content) {
    for (const id in chars) { const ch = chars[id]; if (ch.isMe || !ch.label) continue;
      const hp = xf(ch.hc, [0, .26, 0]); const sp = R.project(hp);
      if (!sp || sp[2] > 1) { ch.label.style.opacity = 0; continue; }
      ch.label.style.opacity = 1; ch.label.style.transform = `translate(${sp[0]}px,${sp[1]}px) translate(-50%,-100%)`;
      if (content && S && ch.spec) { const p = (S.specs || []).find(x => x.id === id); if (!p) continue; const nm = ch.label.querySelector('.nm'); nm.textContent = '👀 ' + p.name; nm.style.background = '#475569'; ch.label.querySelector('.st').textContent = 'widz'; continue; }
      if (content && S) { const p = S.players.find(x => x.id === id); if (!p) continue; const color = p.color != null ? p.color : p.predColor;
        const nm = ch.label.querySelector('.nm'); nm.textContent = p.name; nm.style.background = H.CHEX[color];
        const fin = S.phase === 'lobby' ? null : (S.tokens[color] || []).filter(q => q === 56).length;
        ch.label.querySelector('.st').innerHTML = (p.connected ? '' : '<span class="off">offline</span> ') + (fin == null ? (p.id === S.hostId ? '👑 gospodarz' : (p.ready ? '<b class="rdy">✔ gotowy</b>' : '⏳ nie gotowy')) : `🏠 ${fin}/4`) + (S.phase === 'playing' && S.turn === id ? ' · <b>🎲 ruch</b>' : '');
        ch.label.classList.toggle('turn', S.phase === 'playing' && S.turn === id); } }
    if (shields.length) { const now = performance.now(); shields = shields.filter(q => { const k = (now - q.t0) / 2400; if (k >= 1) { scene.remove(q.root); q.lab.remove(); return false; }
      const e = 1 - Math.pow(1 - Math.min(1, k * 5), 3), r = .09 * e * (1 + Math.sin(now / 90) * .03), fade = k > .75 ? (1 - k) / .25 : 1;
      q.dome.s = [r, r * 1.15, r]; q.ring.s = [r * 1.05, .35, r * 1.05]; q.dm.alpha = (.26 + .12 * Math.sin(now / 110)) * fade; q.rm.alpha = .9 * fade; q.root.r = [0, now / 500, 0];
      const sp = R.project([q.w[0], TOP + .2 + k * .05, q.w[2]]); if (sp) q.lab.style.transform = `translate(${sp[0]}px,${sp[1]}px) translate(-50%,-100%) scale(${.6 + .4 * e})`; q.lab.style.opacity = fade; return true; }); }
    numBadges.forEach(b => { const g = pawns[b.dataset.k]; if (!g) return; const w = g.worldPos(); const sp = R.project([w[0], w[1] + .1, w[2]]); if (sp) b.style.transform = `translate(${sp[0]}px,${sp[1]}px) translate(-50%,-100%)`; });
  }

  // ------------------------------------------------------------ pętla
  function loop(t) {
    requestAnimationFrame(loop);
    if (!R.canvas.offsetParent) return;
    const dt = Math.min(.05, (t - lastT) / 1000 || 0); lastT = t;
    for (let i = tweens.length - 1; i >= 0; i--) { const tw = tweens[i]; const k = Math.min(1, (t - tw.t0) / tw.dur); tw.fn(tw.ease(k)); if (k >= 1) { tweens.splice(i, 1); tw.res(); } }
    for (const id in chars) { const ch = chars[id]; const L = ch.look; if (ch.carpet) { ch.carpet.p[1] = ch.carpetY + Math.sin(t / 520 + ch.color) * .008; ch.carpet.r = [Math.sin(t / 700) * .03, 0, Math.sin(t / 610) * .03]; } L.y = lerp(L.y, L.ty, Math.min(1, dt * 8)); L.p = lerp(L.p, L.tp, Math.min(1, dt * 8));
      ch.jerk.yaw *= Math.pow(.03, dt); ch.jerk.pitch *= Math.pow(.03, dt);
      const jy = ch.jerk.yaw * Math.cos(t / 60) * .3 + ch.jerk.yaw * .7;
      if (ch.spec && ch.isMe) { /* głowa ustawiana w updateSpectators */ }
      else if (ch.headOv) ch.head.r = ch.headOv;
      else if (ch.busy && ch.isMe) ch.head.r = [0, 0, 0];
      else ch.head.r = [Math.max(-.5, Math.min(.7, -L.p * .8)) + ch.jerk.pitch, ch.spec ? 0 : Math.max(-1.3, Math.min(1.3, L.y)) + jy, jy * .35];
      if (ch.wobble > .01) { ch.wobble *= Math.pow(.12, dt); ch.head.r = [ch.head.r[0] + Math.cos(t / 70) * ch.wobble * .3, ch.head.r[1] + Math.sin(t / 55) * ch.wobble * .25, ch.head.r[2] + Math.sin(t / 45) * ch.wobble * .55]; }
      if (!ch.busy && !ch.spec) ch.body.r = [Math.sin(t / 1100 + ch.color) * .01 + (ch.lean || 0), 0, 0];
      if (ch.isMe) { ch.head.visible = !(mode === 'play' && !camTrans && !dbgCam) || !!ch.camOut || !!ch.camSide || !!cinema; if (ch.bulk) ch.bulk.visible = ch.head.visible; }
      if (ch.cig) { const e = ch.cig.ember;
        if (ch.cig.lit) { ch.cig.emM.color = [1, .35, .1]; ch.cig.emM.emis = [1, .3, .05]; ch.cig.emM.unlit = true; const glow = ch.cig.puff ? 1.7 : .95 + Math.sin(t / 200) * .1; e.s = [.0058 * glow, .006 * glow, .0058 * glow];
          if (Math.random() < dt * 8) emit('smoke', xf(e, [0, 0, 0]), [(Math.random() - .5) * .02, .12, (Math.random() - .5) * .02], 2.2, .012); } } }
    for (const id in chars) { const c = chars[id]; if (!c.flies) continue; c.flies.forEach(f => { const a = t / 260 + f.ph; f.p = [Math.cos(a) * .17 + Math.sin(a * 3.1) * .03, .2 + Math.sin(a * 2.3) * .05, Math.sin(a) * .17]; f.r = [0, -a, 0]; }); }
    updateSpectators(dt, t); updateCensor(); updatePole(t); updateBarman(dt, t);
    if (previewCh) { previewCh.anchor.r = [0, pvYaw != null ? pvYaw : t / 1400, 0]; }
    if (neonDice) { const off = (t % 7000) > 6500 && Math.sin(t / 37) > 0; neonDice.mat.map = off ? neonDice.off : neonDice.on; }
    for (const k in pawns) { const g = pawns[k]; if (g.ring.visible) { const s = .55 + Math.sin(t / 160) * .08; g.ring.s = [s, 1, s]; g.body.p = [0, Math.abs(Math.sin(t / 250)) * .25, 0]; } else g.body.p = [0, 0, 0]; }
    R.env.lights[0].col = [1.75 + Math.sin(t / 130) * .02 + (Math.random() < .004 ? -.3 : 0), 1.38, .95];
    if (dice && dice.visible && diceRing) { diceRing.visible = true; diceRing.p = [dice.p[0], TOP + .004, dice.p[2]]; const k = .085 + Math.sin(t / 180) * .012; diceRing.s = [k, .5, k];
      if (diceLabel) { const sp = R.project([dice.p[0], dice.p[1] + .11, dice.p[2]]); if (sp) diceLabel.style.transform = `translate(${sp[0]}px,${sp[1]}px) translate(-50%,-100%)`; } }
    updateParticles(dt);
    if (Math.random() < dt * 3) emit('smoke', [(Math.random() - .5) * 1.4, .9 + Math.random() * 1.2, (Math.random() - .5) * 1.4], [(Math.random() - .5) * .02, .01, (Math.random() - .5) * .02], 4, .006);
    updateCamera(dt);
    if (lookDirty && t - lookSentAt > 110 && myChar() && !isSpecMe() && mode === 'play') { lookDirty = false; lookSentAt = t; cb.onLook(camYaw, camPitch + .4); }
    // celownik nad pionkiem
    if (locked && !isSpecMe()) { const hp = pickPawn(R.canvas.clientWidth / 2, R.canvas.clientHeight / 2); if (hp !== hoverPawn) { hoverPawn = hp; cb.onHover && cb.onHover(hp != null); } }
    R.render(scene);
    updateLabels(false);
    fpsN++; if (t - fpsT > 1000) { fps = fpsN * 1000 / (t - fpsT); fpsN = 0; fpsT = t;
      if (fps < 28) { slow++; if (slow >= 3 && R.maxDpr > 0.6) { R.maxDpr = Math.max(0.6, R.maxDpr - 0.25); slow = 0; } } else slow = 0; }
  }

  // ------------------------------------------------------------ scena z rurą w rogu baru (krowa kręci się na rurze)
  let poleNpc = null;
  const POLE = [-3.35, 0, 3.35];
  function buildPole() {
    const st = grp(POLE); scene.add(st);
    st.add(mesh(GEO.cyl, MC('#1f1f2e', { spec: .8 }), [0, .08, 0], null, [.75, .16, .75]));
    st.add(mesh(GEO.ring, MC('#ff4fd8', { unlit: true }), [0, .165, 0], null, [.74, .4, .74]));
    st.add(mesh(GEO.cyl, MC('#e5e7eb', { spec: 2.5 }), [0, 1.78, 0], null, [.025, 3.25, .025]));
    st.add(mesh(cyl(.05, .9, 3.2, 20, false), MC('#c084fc', { unlit: true, transparent: true, alpha: .05, fog: false, order: -1 }), [0, 1.75, 0]));
    const ch = buildChar({ id: '_pole', look: { species: 'cow' } }, 0, false, true);
    ch.pole = grp([POLE[0], .16, POLE[2]]); scene.add(ch.pole); ch.pole.add(ch.anchor); ch.anchor.p = [0, 0, -.24];
    ch.body.p = [0, STAND_H * ch.sc, 0]; legsTo(ch, 'stand', 1); setFace(ch, 'happy'); poleNpc = ch;
  }
  let barman = null;
  function buildBarman() {
    const ch = buildChar({ id: '_bar', look: { species: 'human', hair: 'short', hc: 3, tone: 0, outfit: 'hoodie', oc: 3, beard: 'none' } }, 3, false, true);
    ch.anchor.p = [0, 0, -4.53]; scene.add(ch.anchor); ch.body.p = [0, STAND_H, 0]; legsTo(ch, 'stand', 1); hangArms(ch);
    const tag = canvasTex(256, 96, (g, w, h) => { g.fillStyle = '#111111'; g.fillRect(14, 14, w - 28, h - 28); g.font = 'italic 900 56px system-ui,Segoe UI,Arial,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffffff'; g.fillText('TURBO', w / 2, h / 2 + 3); });
    ch.torso.add(mesh(GEO.quad, M('#ffffff', { map: tag, spec: .2 }), [.0, .3, .123], null, [.16, .06, 1]));
    const rag = mesh(GEO.box, MC('#f5f5f4'), [0, -.1, .02], null, [.06, .1, .01]); ch.armR.wr.add(rag);
    barman = { ch, rag, x: 0, tx: 1.2, wait: 0, mode: 'walk' };
  }
  function updateBarman(dt, t) {
    const B = barman; if (!B || B.mode === 'scene') return; const ch = B.ch;
    if (B.mode === 'walk') { const d = B.tx - B.x, st = Math.sign(d) * Math.min(Math.abs(d), dt * .7); B.x += st;
      ch.anchor.p = [B.x, 0, -4.53]; ch.anchor.r = [0, Math.sign(d) * Math.PI / 2 * .9, 0]; walkAnim(ch, Math.abs(st) / Math.max(dt, .001), t);
      if (Math.abs(d) < .01) { B.mode = 'wipe'; B.wait = 2.5 + Math.random() * 3; } }
    else { ch.anchor.r = [0, 0, 0]; B.wait -= dt; walkAnim(ch, 0, t);
      ch.armR.sh.r = [-1.1, 0, .2 + Math.sin(t / 160) * .35]; ch.armR.el.r = [-.9, 0, 0]; ch.head.r = [.2, Math.sin(t / 900) * .5, 0];
      if (B.wait <= 0) { B.mode = 'walk'; B.tx = -1.9 + Math.random() * 3.8; } }
  }
  function updatePole(t) {
    const ch = poleNpc; if (!ch) return; const s = t / 1000;
    const phase = Math.floor(s / 6) % 3, k = s % 6;
    ch.pole.r = [0, s * (phase === 1 ? 2.2 : .9), 0];
    // ręka na rurze, druga macha, nogi wymachy
    applyArm(ch.armL, { sh: [-2.6, 0, .55], el: [-.3, 0, 0], wr: [0, 0, 0], f: [1.5, 1.5, 1.5, 1.5], th: [1, 0, .5] }, { sh: [-2.6, 0, .55], el: [-.3, 0, 0], wr: [0, 0, 0], f: [1.5, 1.5, 1.5, 1.5], th: [1, 0, .5] }, 1);
    const w = Math.sin(s * 5); ch.armR.sh.r = [-1.2 - w * .8, 0, -.6 - Math.abs(w) * .4]; ch.armR.el.r = [-.3, 0, 0];
    if (phase === 1) { // obrót z odchylonym ciałem i nogami w górze
      ch.body.r = [0, Math.PI / 2, -.5]; ch.body.p = [0, STAND_H * ch.sc + .35, 0]; ch.legs[0].hip.r = [-1.4, 0, 0]; ch.legs[1].hip.r = [-1.1 + Math.sin(s * 6) * .3, 0, 0]; ch.legs[0].knee.r = [.2, 0, 0]; ch.legs[1].knee.r = [.6, 0, 0];
    } else { // taniec przy rurze
      const b = Math.sin(s * 6.5); ch.body.r = [0, Math.PI / 2 + Math.sin(s * 3) * .6, b * .1]; ch.body.p = [0, STAND_H * ch.sc - Math.abs(b) * .05, 0];
      ch.legs[0].hip.r = [Math.max(0, b) * -.9, 0, 0]; ch.legs[1].hip.r = [Math.max(0, -b) * -.9, 0, 0]; ch.legs[0].knee.r = [Math.max(0, b) * .5, 0, 0]; ch.legs[1].knee.r = [Math.max(0, -b) * .5, 0, 0]; }
    ch.head.r = [Math.sin(s * 4) * .15, Math.sin(s * 2) * .4, 0];
  }

  // ------------------------------------------------------------ API
  function init(canvas, labels, helpers, callbacks) {
    H = helpers; cb = callbacks; labelsEl = labels;
    const coarse = matchMedia('(pointer:coarse)').matches;
    R = new Renderer(canvas, { maxDpr: coarse ? 1.25 : 1.5 });
    scene = new Node(); buildGeo(); makeParticleTex(); buildRoom(); scene.add(neonDice.node); dice = buildDice();
    glowNodes = (glowSpecs || []).map(g => { const n = mesh(GEO.quad, M('#ffffff', { map: g.tex, unlit: true, transparent: true, fog: false, order: -2 }), g.p, g.r, [g.sz[0], g.sz[1], 1]); scene.add(n); return n; });
    blob(scene, [0, .004, 0], 2.4, 2.4, .45); applyGfx();
    // zdjęcie ziomala w złotej ramie (prawa ściana)
    const fr = grp([-4.95, 1.62, .62], [0, Math.PI / 2, 0]); fr.s = [1.25, 1.25, 1.25]; scene.add(fr);
    fr.add(mesh(GEO.box, MC('#b08938', { spec: 1.2 }), [0, 0, -.01], null, [.72, .92, .04]));
    fr.add(mesh(GEO.box, MC('#7a5a1e', { spec: .8 }), [0, 0, .005], null, [.64, .84, .02]));
    const photoM = M('#ffffff', { spec: .3 }); fr.add(mesh(GEO.quad, photoM, [0, .02, .02], null, [.54, .72, 1]));
    const plate = canvasTex(512, 96, (g, w, h) => { g.fillStyle = '#c9a24a'; g.fillRect(0, 0, w, h); g.strokeStyle = '#7a5a1e'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6);
      g.fillStyle = '#2b1d0a'; g.font = '900 46px Georgia,serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('SZPONT MIESIĄCA', w / 2, h / 2 + 2); });
    fr.add(mesh(GEO.quad, M('#ffffff', { map: plate, spec: 1 }), [0, -.53, .02], null, [.44, .083, 1]));
    fr.add(mesh(GEO.box, MC('#050505', { spec: .2 }), [-.015, .115, .024], [0, 0, .03], [.34, .062, .004])); // czarny pasek cenzury na oczy
    const img = new Image(); img.onload = () => { photoM.map = R.texture(img); }; img.src = 'ziomal.jpg';
    buildPole(); buildBarman();
    diceLabel = document.createElement('div'); diceLabel.className = 'dicenum'; diceLabel.style.display = 'none'; labelsEl.appendChild(diceLabel);
    setupInput(canvas);
    requestAnimationFrame(loop);
    return true;
  }
  async function setBoard(svg) { const size = Math.min(2048, R.gl.getParameter(R.gl.MAX_TEXTURE_SIZE)); boardMat.map = await svgToTexture(svg, matchMedia('(pointer:coarse)').matches ? 1536 : size, boardMat.map); }
  function resetView() { camYaw = 0; camPitch = -0.4; lookDirty = true; }
  function lock() { if (!R || mode !== 'play' || locked || !R.canvas.requestPointerLock) return;
    try { const r = R.canvas.requestPointerLock(); if (r && r.catch) r.catch(() => { setTimeout(() => { try { const r2 = R.canvas.requestPointerLock(); if (r2 && r2.catch) r2.catch(() => {}); } catch (e) {} }, 1100); }); } catch (e) {} }
  function unlock() { if (locked) document.exitPointerLock(); }
  return { setCinema(on) { cinema = !!on; }, setGfx, shield, _note() { return edgeNote; }, _parts() { return parts; }, _hits() { const r = [hitN, hitE]; hitN = hitE = 0; return r; }, _chars() { return chars; }, _xf: xf, _TOP: TOP, _dbg() { return Object.values(chars).map(c => ({ uid: c.uid, id: c.pid, busy: c.busy, p: c.body.p, isMe: c.isMe })); }, debug(c, y) { dbgCam = c; pvYaw = y == null ? null : y; }, init, sync, clearRoom, throwBooger, setDiceImg, setStreamer(on) { streamerHide = on; if (kickM) kickM.map = on ? kickBlur : kickTex; }, dicePreview(style, src) { return null; }, duelStart, duelRound, duelEnd, setDunce, setFlies, dramatic() { fovPunch = 1; }, setMode, preview, throwGlass, aimTarget, setPos, get mode() { return mode; }, get isSpec() { return isSpecMe(); }, setBoard, animMove, animRoll, playScene, setMovable, chooseNth, gesture, startSmoke, setLook, bubble, mood, hideDice, resetView, lock, unlock,
    get locked() { return locked; }, get inScene() { return inScene > 0; }, get fps() { return fps; }, get drawCalls() { return R ? R.drawCalls : 0; } };
})();
