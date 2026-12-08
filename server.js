'use strict';
// Six Shooter Bar - serwer gry (chińczyk online). Bez zewnętrznych zależności (Node 18+).
// Start: PORT=8080 node server.js

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { EventEmitter } = require('events');

const PORT = parseInt(process.env.PORT || '8080', 10);
const TURN_MS = parseInt(process.env.TURN_MS || '30000', 10); // czas na ruch, potem ruch automatyczny
const AWAY_MS = parseInt(process.env.AWAY_MS || '1200', 10);          // jak szybko gra za rozłączonego gracza
const PASS_MS = parseInt(process.env.PASS_MS || '1300', 10);          // pauza przed oddaniem tury (żeby było widać rzut)
const AUTO_MOVE_MS = parseInt(process.env.AUTO_MOVE_MS || '650', 10); // automatyczny ruch, gdy jest tylko jeden możliwy
const MAX_ROOMS = parseInt(process.env.MAX_ROOMS || '400', 10); // ile osobnych pokoi naraz
const RATE_LIMIT = parseInt(process.env.RATE_LIMIT || '200', 10); // max wiadomości na 5 s od jednego gracza

// ---------------------------------------------------------------- zasady
const COLORS = ['red', 'green', 'yellow', 'blue'];
const SEATS = { 2: [0, 2], 3: [0, 1, 2], 4: [0, 1, 2, 3] };
const START = [0, 13, 26, 39];
const SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
const BASE = -1, LAST_TRACK = 50, HOME = 56;
const HATS = ['none', 'crown', 'cap', 'tophat', 'party', 'cowboy', 'viking', 'santa', 'halo', 'chef', 'beanie'];
const PATS = ['klasyk', 'paski', 'kropki', 'metal', 'neon'];
const EMOTES = ['😂', '😡', '👍', '😱', '🔥', '💀', '😭', '🤡', '😈', '🥶', 'GG', 'Sorry!', 'Szybciej!'];
const HAIRS = ['short', 'afro', 'long', 'braids', 'bun', 'mohawk', 'curly', 'bald'];
const BEARDS = ['none', 'stubble', 'mustache', 'full'];
const OUTFITS = ['tshirt', 'hoodie', 'suit', 'tank', 'flannel', 'leather'];
const SPECIES = ['human', 'cow', 'bull', 'penguin', 'fox', 'mosquito', 'raven', 'crow', 'cat', 'banana', 'frog', 'dog', 'pig', 'genie'];
const BUILDS = ['normal', 'big', 'small', 'giant', 'tall'];
const SCENES = ['slap', 'pee', 'eyes', 'poop', 'fart', 'cake', 'kick', 'headlock', 'dance', 'beer', 'glock', 'sling', 'hand', 'snap', 'leg', 'fork'];
const CHOICE_MS = parseInt(process.env.CHOICE_MS || '8000', 10), RPS_MS = parseInt(process.env.RPS_MS || '10000', 10);
const RPS_ANIM_MS = parseInt(process.env.RPS_ANIM_MS || '2800', 10), DUEL_RETURN_MS = parseInt(process.env.DUEL_RETURN_MS || '1500', 10);
const RPS = ['k', 'p', 'n'], BEATS = { k: 'n', n: 'p', p: 'k' };
const MAX_SPECS = parseInt(process.env.MAX_SPECS || '2', 10);
const GLASS_MS = parseInt(process.env.GLASS_MS || '10000', 10);
const SCENE_MS = parseInt(process.env.SCENE_MS || '6500', 10); // czas scenki bicia, gra stoi
const GESTURES = ['thumb', 'middle', 'point', 'wave', 'peace', 'fist', 'loser', 'watch', 'flour', 'burp', 'spin'];
const GLOVES = ['none', 'bike', 'zupreme', 'abibas'];
const DICES = ['klasyk', 'neon', 'zloto', 'drewno', 'krew', 'kosmos', 'img'];
const EXTRAS = ['none', 'skater', 'svmir', 'anglik', 'gienek', 'wedkarz'];
const EXTRA_SCENES = { skater: 'skate', svmir: 'verse', gienek: 'ball', wedkarz: 'fish' };
const DEF_LOOK = { dice: 'klasyk', extra: 'none', gloves: 'none', hat: 'none', pat: 'klasyk', tone: 1, hair: 'short', hc: 0, beard: 'none', glasses: false, outfit: 'tshirt', oc: -1, species: 'human', build: 'normal' };
function cleanLook(l, old) {
  l = l && typeof l === 'object' ? l : {};
  const o = Object.assign({}, DEF_LOOK, old || {});
  const int = (v, max, d) => (Number.isInteger(v) && v >= 0 && v <= max ? v : d);
  return {
    hat: HATS.includes(l.hat) ? l.hat : o.hat,
    pat: PATS.includes(l.pat) ? l.pat : o.pat,
    tone: int(l.tone, 5, o.tone),
    hair: HAIRS.includes(l.hair) ? l.hair : o.hair,
    hc: int(l.hc, 5, o.hc),
    beard: BEARDS.includes(l.beard) ? l.beard : o.beard,
    glasses: typeof l.glasses === 'boolean' ? l.glasses : o.glasses,
    gloves: GLOVES.includes(l.gloves) ? l.gloves : (o.gloves || 'none'),
    extra: EXTRAS.includes(l.extra) ? l.extra : (o.extra || 'none'),
    dice: DICES.includes(l.dice) ? l.dice : (o.dice || 'klasyk'),
    face: ['idle', 'happy', 'angry', 'sad', 'shock'].includes(l.face) ? l.face : (o.face || 'idle'),
    outfit: OUTFITS.includes(l.outfit) ? l.outfit : o.outfit,
    oc: Number.isInteger(l.oc) && l.oc >= -1 && l.oc <= 7 ? l.oc : o.oc,
    species: SPECIES.includes(l.species) ? l.species : o.species,
    build: BUILDS.includes(l.build) ? l.build : o.build,
  };
}

function absPos(color, p) { return (START[color] + p) % 52; }
function canMove(p, roll) {
  if (p === BASE) return roll === 6;
  if (p === HOME) return false;
  return p + roll <= HOME;
}
function movableTokens(tokens, roll) {
  const out = [];
  tokens.forEach((p, i) => { if (canMove(p, roll)) out.push(i); });
  return out;
}

// ---------------------------------------------------------------- pokoje
const rooms = new Map();
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

function newCode() {
  for (let n = 0; n < 1000; n++) {
    let c = '';
    for (let i = 0; i < 4; i++) c += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)];
    if (!rooms.has(c)) return c;
  }
  throw new Error('no free room code');
}
function cleanName(s) {
  s = String(s || '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 16);
  return s || 'Gracz';
}

// linki zaproszeń: losowy token zamiast kodu pokoju (kodu nie widać w linku)
const INV = new Map();
function newInv(code) { let t; do t = crypto.randomBytes(9).toString('base64url'); while (INV.has(t)); INV.set(t, code); return t; }
function resolveCode(x) { x = String(x || '').trim(); return INV.has(x) ? INV.get(x) : x.toUpperCase(); }
setInterval(() => { for (const [t, c] of INV) if (!rooms.has(c) && !czRooms.has(c) && !hhRooms.has(c)) INV.delete(t); }, 10 * 60000).unref();
function createRoom() {
  stats.roomsCreated++;
  const room = {
    code: newCode(), phase: 'lobby', players: [], hostId: null,
    order: [], turnIdx: 0, tokens: [[], [], [], []],
    dice: null, rolled: false, sixes: 0, tries: 0, movable: [], pendingPass: false, specs: [], places: [], quit: [],
    winner: null, deadline: null, seq: 0, timer: null, lastActive: Date.now(), ev: null,
  };
  rooms.set(room.code, room);
  return room;
}

function player(room, id) { return room.players.find(p => p.id === id); }
function member(room, id) { return player(room, id) || room.specs.find(p => p.id === id); }
function everyone(room) { return room.players.concat(room.specs); }
function currentPlayer(room) { return player(room, room.order[room.turnIdx]); }

function publicState(room) {
  return {
    code: room.code, inv: room.inv, phase: room.phase, hostId: room.hostId,
    players: room.players.map(p => ({ id: p.id, name: p.name, color: p.color, connected: p.connected, look: p.look, ready: !!p.ready })),
    specs: room.specs.filter(p => p.connected).map(p => ({ id: p.id, name: p.name, look: p.look, pos: p.pos || null })),
    order: room.order,
    turn: room.phase === 'playing' ? room.order[room.turnIdx] : null,
    tokens: room.tokens, dice: room.dice, rolled: room.rolled, sixes: room.sixes,
    movable: room.movable, winner: room.winner, places: room.places || [], quit: room.quit || [],
    timeLeft: room.deadline ? Math.max(0, room.deadline - Date.now()) : null,
    busy: Math.max(0, (room.busyUntil || 0) - Date.now()),
    duel: room.duel ? { a: room.duel.a, v: room.duel.v, vColor: room.duel.vColor, stage: room.duel.stage, round: room.duel.round || 0, pa: !!(room.duel.picks && room.duel.picks.a), pv: !!(room.duel.picks && room.duel.picks.v), left: Math.max(0, room.duel.deadline - Date.now()) } : null,
    dunce: room.dunce || null,
    seq: room.seq,
  };
}

function broadcast(room, extra) {
  room.seq++;
  room.lastActive = Date.now();
  const msg = JSON.stringify({ t: 'state', s: publicState(room), ev: room.ev });
  room.ev = null;
  for (const p of everyone(room)) if (p.conn) p.conn.send(msg);
  if (extra) for (const p of everyone(room)) if (p.conn) p.conn.send(JSON.stringify(extra));
}

function startGame(room) {
  // widzowie wchodzą do gry, jeśli są wolne miejsca
  while (room.players.length < 4) {
    const sp = room.specs.find(x => x.connected);
    if (!sp) break;
    room.specs = room.specs.filter(x => x !== sp);
    room.players.push(sp);
  }
  const seated = room.players.slice(0, 4);
  const colors = SEATS[seated.length];
  seated.forEach((p, i) => { p.color = colors[i]; });
  room.order = seated.slice().sort((a, b) => a.color - b.color).map(p => p.id);
  room.tokens = [[], [], [], []];
  for (const c of colors) room.tokens[c] = [BASE, BASE, BASE, BASE];
  room.phase = 'playing'; stats.gamesStarted++;
  room.turnIdx = crypto.randomInt(room.order.length);
  room.dice = null; room.rolled = false; room.sixes = 0; room.tries = 0; room.movable = []; room.pendingPass = false;
  room.winner = null; room.places = []; room.quit = [];
  room.players.forEach(p => { p.ready = false; });
  room.duel = null;
  room.ev = { type: 'start' };
  schedule(room);
  broadcast(room);
}

function isOut(room, id) { return (room.places || []).includes(id) || (room.quit || []).includes(id); }
function activeIds(room) { return room.order.filter(id => !isOut(room, id)); }
// gra trwa, dopóki w grze zostaje więcej niż jedna osoba
function checkEnd(room) {
  const act = activeIds(room);
  if (act.length > 1) return false;
  room.places = room.places.concat(act, room.quit.slice().reverse());
  room.phase = 'over';
  room.winner = room.places[0];
  room.rolled = false; room.movable = []; room.duel = null;
  const last = room.places[room.places.length - 1];
  room.dunce = last !== room.winner ? last : null;
  return true;
}
function passTurn(room) {
  for (let k = 0; k < room.order.length; k++) { room.turnIdx = (room.turnIdx + 1) % room.order.length; if (!isOut(room, room.order[room.turnIdx])) break; }
  room.rolled = false; room.sixes = 0; room.tries = 0; room.movable = []; room.pendingPass = false;
}

function doRoll(room) {
  const cur = currentPlayer(room);
  const roll = crypto.randomInt(1, 7);
  room.dice = roll;
  room.rolled = true;
  room.ev = { type: 'roll', who: cur.id, roll };
  if (roll === 6) room.sixes++;
  if (room.sixes === 3) {
    room.movable = [];
    room.pendingPass = true;
    room.ev.three6 = true;
  } else {
    room.movable = movableTokens(room.tokens[cur.color], roll);
    room.pendingPass = room.movable.length === 0;
    // nikt na planszy: do 3 prób, żeby wyrzucić szóstkę
    const noneOut = room.tokens[cur.color].every(q => q === BASE || q === HOME);
    if (room.pendingPass && noneOut && room.tries < 2) {
      room.tries++;
      room.rolled = false;
      room.pendingPass = false;
      room.ev.retry = 3 - room.tries;
    }
  }
  schedule(room);
  broadcast(room);
}

// animacja bicia: wspólna pula + specjalna animacja postaci (np. deskorolka, „Ile ten wers kosztował?”)
const SCENE_EXTRA_MS = { verse: 2500, ball: 2500, leg: 9000, laser: 2500, pizza: 3000, fish: 4500, fork: 4500, ak: 3500, skate: 4000, beer: 1500, snap: 3200, glock: 2200, sling: 2200 };
function sceneExtra(sc) { return SCENE_EXTRA_MS[sc] || 0; }
function sceneFor(p) {
  if (crypto.randomInt(1000) < 35) return 'ak'; // legendarne MONSTER KILL (~3,5%)
  const list = SCENES.slice(), ex = p && p.look && EXTRA_SCENES[p.look.extra];
  if (ex) list.push(ex, ex);
  if (p && p.look && p.look.species === 'cat') list.push('laser', 'laser');
  if (p && p.look && p.look.species === 'human' && p.look.build === 'giant') list.push('pizza', 'pizza');
  return list[crypto.randomInt(list.length)];
}

function victimsAt(room, color, to) {
  const out = [];
  if (to > LAST_TRACK) return out;
  const a = absPos(color, to);
  if (SAFE.has(a)) return out;
  for (const oc of room.order.map(id => player(room, id).color)) {
    if (oc === color) continue;
    room.tokens[oc].forEach((q, j) => { if (q !== BASE && q <= LAST_TRACK && absPos(oc, q) === a) out.push({ color: oc, token: j }); });
  }
  return out;
}

// ruch gracza: przy biciu najpierw wybór ZBIJ / DAJ SZANSĘ (AFK i automat biją od razu)
function requestMove(room, tokenIdx, auto) {
  const cur = currentPlayer(room);
  const from = room.tokens[cur.color][tokenIdx];
  const to = from === BASE ? 0 : from + room.dice;
  const vics = victimsAt(room, cur.color, to);
  const vp = vics.length ? room.players.find(p => p.color === vics[0].color) : null;
  if (!vics.length || auto || !cur.connected || !vp) return doMove(room, tokenIdx);
  room.duel = { stage: 'choice', a: cur.id, v: vp.id, vColor: vp.color, token: tokenIdx, deadline: Date.now() + CHOICE_MS };
  room.ev = { type: 'capchoice', who: cur.id, color: cur.color, token: tokenIdx, v: vp.id, vColor: vp.color };
  schedule(room);
  broadcast(room);
}

function duelDecide(room, choice) {
  const d = room.duel;
  if (!d || d.stage !== 'choice') return;
  if (choice !== 'szansa') { room.duel = null; return doMove(room, d.token); }
  d.stage = 'rps'; d.round = 1; d.picks = {}; d.deadline = Date.now() + RPS_MS;
  room.ev = { type: 'duel', who: d.a, v: d.v, vColor: d.vColor, token: d.token };
  schedule(room);
  broadcast(room);
}

function duelPick(room, pid, pick) {
  const d = room.duel;
  if (!d || d.stage !== 'rps' || !RPS.includes(pick)) return;
  const k = pid === d.a ? 'a' : pid === d.v ? 'v' : null;
  if (!k || d.picks[k]) return;
  d.picks[k] = pick;
  if (d.picks.a && d.picks.v) duelResolve(room);
  else { room.ev = { type: 'rpspick', who: pid }; broadcast(room); }
}

function duelResolve(room) {
  const d = room.duel;
  if (!d || d.stage !== 'rps') return;
  for (const k of ['a', 'v']) if (!d.picks[k]) d.picks[k] = RPS[crypto.randomInt(3)];
  let res = d.picks.a === d.picks.v ? 'tie' : BEATS[d.picks.a] === d.picks.v ? 'a' : 'v';
  if (res === 'tie' && d.round >= 6) res = crypto.randomInt(2) ? 'a' : 'v';
  room.ev = { type: 'rps', who: d.a, v: d.v, pa: d.picks.a, pv: d.picks.v, res, round: d.round };
  room.busyUntil = Date.now() + RPS_ANIM_MS;
  if (res === 'tie') { d.round++; d.picks = {}; d.deadline = Date.now() + RPS_ANIM_MS + RPS_MS; }
  else { d.stage = 'done'; d.winner = res; d.deadline = Date.now() + RPS_ANIM_MS; }
  schedule(room);
  broadcast(room);
}

function duelFinish(room) {
  const d = room.duel; room.duel = null;
  const scene = sceneFor(player(room, d.winner === 'a' ? d.a : d.v));
  if (d.winner === 'a') return doMove(room, d.token, { scene, duel: true });
  // wygrał bity: pionek zbijającego wraca do bazy, bity daje listwę
  const cur = currentPlayer(room);
  const from = room.tokens[cur.color][d.token];
  room.tokens[cur.color][d.token] = BASE;
  room.ev = { type: 'duellost', who: d.v, loser: d.a, color: cur.color, token: d.token, from, scene };
  room.busyUntil = Date.now() + SCENE_MS + DUEL_RETURN_MS + sceneExtra(scene);
  room.movable = []; room.tries = 0;
  passTurn(room);
  schedule(room);
  broadcast(room);
}

function doMove(room, tokenIdx, opts = {}) {
  const cur = currentPlayer(room);
  const color = cur.color;
  const toks = room.tokens[color];
  const roll = room.dice;
  const from = toks[tokenIdx];
  const to = from === BASE ? 0 : from + roll;
  toks[tokenIdx] = to;
  const captured = [];
  if (to <= LAST_TRACK) {
    const a = absPos(color, to);
    if (!SAFE.has(a)) {
      for (const oc of room.order.map(id => player(room, id).color)) {
        if (oc === color) continue;
        room.tokens[oc].forEach((q, j) => {
          if (q !== BASE && q <= LAST_TRACK && absPos(oc, q) === a) {
            room.tokens[oc][j] = BASE;
            captured.push({ color: oc, token: j });
          }
        });
      }
    }
  }
  const finished = to === HOME;
  room.ev = { type: 'move', who: cur.id, color, token: tokenIdx, from, to, captured, finished };
  if (captured.length) { room.ev.scene = opts.scene || sceneFor(cur); room.busyUntil = Date.now() + SCENE_MS + (opts.duel ? DUEL_RETURN_MS : 0) + sceneExtra(room.ev.scene); if (opts.duel) room.ev.duel = true; }
  room.movable = [];
  room.tries = 0;
  if (toks.every(p => p === HOME)) {
    room.places.push(cur.id);
    room.ev.place = room.places.length;
    if (checkEnd(room)) room.ev.win = true;
    else passTurn(room);
  } else if ((roll === 6 && room.sixes < 3) || captured.length || finished) {
    room.rolled = false; // dodatkowy rzut
    if (roll !== 6) room.sixes = 0;
    room.ev.extra = true;
  } else {
    passTurn(room);
  }
  schedule(room);
  broadcast(room);
}

// Wybór ruchu dla gracza nieobecnego / AFK: bicie > meta > wyjście z bazy > najdalej
function bestMove(room) {
  const cur = currentPlayer(room);
  const toks = room.tokens[cur.color];
  let best = room.movable[0], bestScore = -Infinity;
  for (const i of room.movable) {
    const from = toks[i], to = from === BASE ? 0 : from + room.dice;
    let score = to;
    if (to === HOME) score += 200;
    if (from === BASE) score += 100;
    if (to <= LAST_TRACK) {
      const a = absPos(cur.color, to);
      if (!SAFE.has(a)) {
        for (const id of room.order) {
          const oc = player(room, id).color;
          if (oc !== cur.color && room.tokens[oc].some(q => q !== BASE && q <= LAST_TRACK && absPos(oc, q) === a)) score += 300;
        }
      }
    }
    if (score > bestScore) { bestScore = score; best = i; }
  }
  return best;
}

function schedule(room) {
  clearTimeout(room.timer);
  room.timer = null;
  room.deadline = null;
  if (room.phase !== 'playing') return;
  const busy = (room.busyUntil || 0) - Date.now();
  if (busy > 0) { room.timer = setTimeout(() => { const q = room.queuedMove; room.queuedMove = null;
    if (q && room.phase === 'playing' && room.order[room.turnIdx] === q.pid && room.rolled && !room.duel && room.movable.includes(q.i)) { requestMove(room, q.i, false); return; }
    room.ev = { type: 'wake' }; schedule(room); broadcast(room); }, busy + 20); return; }
  if (room.duel) {
    const d = room.duel, ms = Math.max(0, d.deadline - Date.now());
    if (d.stage === 'choice') room.timer = setTimeout(() => duelDecide(room, 'zbij'), ms);
    else if (d.stage === 'rps') {
      const pa = player(room, d.a), pv = player(room, d.v);
      room.timer = setTimeout(() => duelResolve(room), (pa && pa.connected && pv && pv.connected) ? ms : Math.min(ms, 1500));
    } else room.timer = setTimeout(() => duelFinish(room), ms);
    return;
  }
  const cur = currentPlayer(room);
  const away = !cur.connected;
  if (!room.rolled) {
    const ms = away ? AWAY_MS : TURN_MS;
    if (!away) room.deadline = Date.now() + ms;
    room.timer = setTimeout(() => doRoll(room), ms);
  } else if (room.pendingPass) {
    room.timer = setTimeout(() => { passTurn(room); room.ev = { type: 'pass' }; schedule(room); broadcast(room); }, PASS_MS);
  } else if (room.movable.length === 1) {
    room.timer = setTimeout(() => requestMove(room, room.movable[0], false), AUTO_MOVE_MS);
  } else {
    const ms = away ? AWAY_MS : TURN_MS;
    if (!away) room.deadline = Date.now() + ms;
    room.timer = setTimeout(() => doMove(room, bestMove(room)), ms);
  }
}

// ---------------------------------------------------------------- obsługa wiadomości
function send(conn, obj) { conn.send(JSON.stringify(obj)); }
function err(conn, msg) { send(conn, { t: 'error', msg }); }

function handle(conn, msg) {
  if (!msg || typeof msg !== 'object') return;
  const t = msg.t;
  if (typeof t === 'string' && t.startsWith('cz')) return czHandle(conn, msg);
  if (typeof t === 'string' && t.startsWith('hh')) return hhHandle(conn, msg);

  if (t === 'hello') {
    if (conn.room || conn.czRoom || conn.hhRoom) return;
    let room;
    if (msg.create) {
      // porzucone pokoje (nikt nie jest połączony) nie blokują miejsca
      for (const r of [...rooms.values()]) if (!everyone(r).some(x => x.connected) && !(r.forced && Date.now() - r.forced < 30 * 60 * 1000)) { clearTimeout(r.timer); rooms.delete(r.code); }
      const now = Date.now(), ct = (createTimes.get(conn.ip) || []).filter(t => now - t < 600000); if (ct.length >= 20) return err(conn, 'Za dużo nowych stołów naraz. Odczekaj chwilę.'); ct.push(now); createTimes.set(conn.ip, ct);
      if (rooms.size >= MAX_ROOMS) return err(conn, 'NIE MA WOLNYCH LOBBY');
      room = createRoom();
    } else {
      room = rooms.get(resolveCode(msg.code));
      if (!room) return err(conn, 'Nie ma takiego pokoju. Sprawdź kod.');
    }
    let p = msg.pid && member(room, msg.pid);
    if (p && p.secret === msg.secret) {
      if (p.conn && p.conn !== conn) p.conn.close();
      if (msg.name) p.name = cleanName(msg.name);
      if (msg.skin) p.look = cleanLook(msg.skin, p.look);
    } else {
      p = { id: crypto.randomBytes(6).toString('hex'), secret: crypto.randomBytes(16).toString('hex'), name: cleanName(msg.name), color: null, connected: false, conn: null, lastReact: 0, look: cleanLook(msg.skin) };
      if (room.phase === 'lobby' && room.players.length < 4) {
        room.players.push(p);
        if (!room.hostId) room.hostId = p.id;
      } else {
        if (room.specs.filter(x => x.connected).length >= MAX_SPECS) return err(conn, 'Ten stół ma już ' + MAX_SPECS + ' widzów — więcej się nie zmieści.');
        room.specs.push(p);
      }
    }
    p.conn = conn; p.connected = true;
    conn.room = room; conn.pid = p.id;
    const spec = room.specs.includes(p);
    send(conn, { t: 'welcome', code: room.code, inv: room.inv || (room.inv = newInv(room.code)), pid: p.id, secret: p.secret, spec });
    for (const q of everyone(room)) if (q.diceImg) send(conn, { t: 'diceimg', who: q.id, img: q.diceImg });
    room.ev = { type: 'join', who: p.id };
    if (room.phase === 'playing' && room.order[room.turnIdx] === p.id) schedule(room);
    broadcast(room);
    return;
  }

  const room = conn.room;
  if (!room) return;
  const me = member(room, conn.pid);
  if (!me) return;
  const isSpec = room.specs.includes(me);
  if (isSpec && !['react', 'skin', 'leave', 'look', 'chat', 'gest', 'smoke', 'glass', 'booger', 'pos', 'diceimg'].includes(t)) return;
  if (room.phase === 'lobby' && ['smoke', 'glass', 'booger', 'gest', 'react'].includes(t)) return;

  switch (t) {
    case 'start':
      if (room.phase !== 'lobby' && room.phase !== 'over') return;
      if (me.id !== room.hostId) return err(conn, 'Tylko założyciel pokoju może zacząć grę.');
      if (room.players.length < 2) return err(conn, 'Potrzeba co najmniej 2 graczy.');
      if (room.phase === 'lobby' && room.players.some(p => p.id !== room.hostId && (!p.ready || !p.connected))) return err(conn, 'Nie wszyscy są gotowi.');
      startGame(room);
      break;
    case 'roll':
      if ((room.busyUntil || 0) > Date.now()) return;
      if (room.phase !== 'playing' || room.order[room.turnIdx] !== me.id || room.rolled || room.duel) return;
      doRoll(room);
      break;
    case 'move': {
      const i = msg.token;
      if ((room.busyUntil || 0) > Date.now()) { if (room.order[room.turnIdx] === me.id) room.queuedMove = { pid: me.id, i }; return; } // ruch kliknięty w trakcie animacji wykona się zaraz po niej
      if (room.phase !== 'playing' || room.order[room.turnIdx] !== me.id || !room.rolled) return;
      if (!room.movable.includes(i) || room.duel) return;
      requestMove(room, i, false);
      break;
    }
    case 'surrender': {
      if (room.phase !== 'playing' || isOut(room, me.id) || !room.order.includes(me.id)) return;
      room.quit.push(me.id);
      room.ev = { type: 'surrender', who: me.id };
      if (room.duel && (room.duel.a === me.id || room.duel.v === me.id)) room.duel = null;
      if (!checkEnd(room) && room.order[room.turnIdx] === me.id) passTurn(room);
      schedule(room);
      broadcast(room);
      break;
    }
    case 'capdecide':
      if (!room.duel || room.duel.a !== me.id) return;
      duelDecide(room, msg.v === 'szansa' ? 'szansa' : 'zbij');
      break;
    case 'devbots': case 'devscene': {
      if (!ADMIN_KEY || typeof msg.key !== 'string' || msg.key.length !== ADMIN_KEY.length || !crypto.timingSafeEqual(Buffer.from(msg.key), Buffer.from(ADMIN_KEY))) return err(conn, 'Zły klucz dev.');
      if (t === 'devbots') {
        if (room.phase !== 'lobby') return;
        const looks = Array.isArray(msg.looks) ? msg.looks.slice(0, 3) : [];
        while (room.players.length < 4) { const i = room.players.length;
          room.players.push({ id: 'bot' + i + crypto.randomBytes(3).toString('hex'), secret: crypto.randomBytes(8).toString('hex'), name: 'Bot ' + i, color: null, connected: false, conn: null, bot: true, lastReact: 0, look: cleanLook(looks[i - 1] || {}) }); }
        startGame(room); return;
      }
      if (room.phase !== 'playing') return;
      let vic = room.players.find(x => x.bot && x.color != null && (!msg.vic || x.id === msg.vic)) || room.players.find(x => x.id !== me.id);
      if (!vic) return;
      const att = msg.asVic ? vic : me; if (msg.asVic) vic = me; // podgląd z perspektywy bitego
      { const me = att;
      const sc = SCENES.includes(msg.scene) || Object.values(EXTRA_SCENES).includes(msg.scene) || ['laser', 'pizza', 'ak'].includes(msg.scene) ? msg.scene : 'slap';
      const pos = 4, abs = (START[me.color] + pos) % 52, vrel = (abs - START[vic.color] + 52) % 52;
      room.tokens[me.color][0] = pos; room.tokens[vic.color][0] = BASE;
      room.ev = { type: 'move', who: me.id, color: me.color, token: 0, from: pos, to: pos, captured: [{ color: vic.color, token: 0 }], scene: sc, dev: true };
      if (room.rolled && room.dice) room.movable = movableTokens(room.tokens[currentPlayer(room).color], room.dice); room.queuedMove = null;
      room.busyUntil = Date.now() + SCENE_MS + sceneExtra(sc);
      broadcast(room); return; }
    }
    case 'dbgset': if (process.env.TEST_HOOKS === '1' && Array.isArray(msg.tokens)) { room.tokens = msg.tokens; broadcast(room); } break;
    case 'rps':
      duelPick(room, me.id, String(msg.v || ''));
      break;
    case 'diceimg': {
      const img = String(msg.img || '');
      if (!/^data:image\/jpeg;base64,[A-Za-z0-9+\/=]+$/.test(img) || img.length > 24000) return err(conn, 'Zdjęcie kostki jest za duże albo w złym formacie.');
      me.diceImg = img;
      const out = JSON.stringify({ t: 'diceimg', who: me.id, img });
      for (const p of everyone(room)) if (p.conn) p.conn.send(out);
      break;
    }
    case 'ready':
      if (room.phase !== 'lobby' && room.phase !== 'over') return;
      me.ready = !!msg.v;
      room.ev = { type: 'ready', who: me.id };
      broadcast(room);
      break;
    case 'glass': case 'booger': {
      const tgt = member(room, String(msg.target || ''));
      if (!tgt || tgt === me || !tgt.connected) return;
      const now = Date.now(), key = t === 'glass' ? 'lastGlass' : 'lastBooger';
      if (now - (me[key] || 0) < GLASS_MS) return;
      me[key] = now;
      for (const p of everyone(room)) if (p.conn) send(p.conn, { t, who: me.id, target: tgt.id });
      break;
    }
    case 'pos': {
      if (!isSpec) return;
      const now = Date.now();
      if (now - (me.lastPos || 0) < 70) return;
      me.lastPos = now;
      const num = (v, a, b) => Math.max(a, Math.min(b, Number(v) || 0));
      me.pos = { x: Math.round(num(msg.x, -4.7, 4.7) * 1000) / 1000, z: Math.round(num(msg.z, -4.7, 4.7) * 1000) / 1000, y: Math.round(num(msg.y, -10, 10) * 1000) / 1000, p: Math.round(num(msg.p, -1.4, 1) * 1000) / 1000 };
      const out = JSON.stringify(Object.assign({ t: 'pos', who: me.id }, me.pos));
      for (const p of everyone(room)) if (p.conn && p !== me) p.conn.send(out);
      break;
    }
    case 'skin':
      me.look = cleanLook(msg.look, me.look);
      room.ev = { type: 'skin', who: me.id };
      broadcast(room);
      break;
    case 'look': {
      // ruch głowy: przekazujemy innym, najwyżej ~12 razy na sekundę
      const now = Date.now();
      if (now - (me.lastLook || 0) < 80) return;
      me.lastLook = now;
      const y = Math.max(-2, Math.min(2, Number(msg.y) || 0)), pt = Math.max(-1.3, Math.min(1.7, Number(msg.p) || 0));
      const out = JSON.stringify({ t: 'look', who: me.id, y: Math.round(y * 1000) / 1000, p: Math.round(pt * 1000) / 1000 });
      for (const p of everyone(room)) if (p.conn && p !== me) p.conn.send(out);
      break;
    }
    case 'gest': {
      if (!GESTURES.includes(msg.g) || (msg.g === 'watch' && (!me.look || me.look.extra !== 'svmir')) || (msg.g === 'flour' && (!me.look || me.look.extra !== 'anglik')) || (msg.g === 'burp' && (!me.look || me.look.species !== 'pig')) || (msg.g === 'spin' && (!me.look || me.look.extra !== 'gienek'))) return;
      const now = Date.now();
      if (now - me.lastReact < 1500) return;
      me.lastReact = now;
      for (const p of everyone(room)) if (p.conn) send(p.conn, { t: 'gest', who: me.id, g: msg.g });
      break;
    }
    case 'chat': {
      const text = String(msg.text || '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 140);
      if (!text) return;
      const now = Date.now();
      me.chatTimes = (me.chatTimes || []).filter(x => now - x < 10000);
      if (me.chatTimes.length >= 6) return;
      me.chatTimes.push(now);
      for (const p of everyone(room)) if (p.conn) send(p.conn, { t: 'chat', who: me.id, name: me.name, text });
      break;
    }
    case 'smoke': {
      const now = Date.now();
      if (now - (me.lastSmoke || 0) < 5000) return;
      me.lastSmoke = now;
      for (const p of everyone(room)) if (p.conn) send(p.conn, { t: 'smoke', who: me.id });
      break;
    }
    case 'react': {
      if (!EMOTES.includes(msg.r)) return;
      const now = Date.now();
      if (now - me.lastReact < 1500) return;
      me.lastReact = now;
      for (const p of everyone(room)) if (p.conn) send(p.conn, { t: 'react', who: me.id, r: msg.r, name: me.name });
      break;
    }
    case 'leave':
      leave(conn, true);
      break;
  }
}

function leave(conn, explicit) {
  const room = conn.room;
  if (!room) return;
  const p = member(room, conn.pid);
  conn.room = null;
  if (!p || p.conn !== conn) return;
  p.conn = null; p.connected = false;
  if (room.specs.includes(p)) {
    room.specs = room.specs.filter(x => x !== p);
    room.ev = { type: 'specleft', who: p.id };
    broadcast(room);
    return;
  }
  if (room.phase === 'lobby' && explicit) {
    room.players = room.players.filter(x => x !== p);
  }
  if (room.hostId === p.id) {
    const next = room.players.find(x => x.connected) || room.players.find(x => x !== p);
    room.hostId = next ? next.id : null;
  }
  if (room.players.length === 0 && room.specs.length === 0) { clearTimeout(room.timer); rooms.delete(room.code); return; }
  room.ev = { type: 'left', who: p.id };
  if (room.phase === 'playing' && room.order[room.turnIdx] === p.id) schedule(room);
  broadcast(room);
}

setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    const anyone = everyone(room).some(p => p.connected);
    if (!anyone && now - room.lastActive > 15 * 60 * 1000) { clearTimeout(room.timer); rooms.delete(room.code); }
  }
}, 60 * 1000).unref();


// ================================================================ CZÓŁKO
// Każdy gracz ma hasło nad swoją kamerką, widzą je wszyscy oprócz niego. Zgaduje się wpisując odpowiedź (serwer sprawdza).
const CZ_DECKS = {
  streamerzy: ['Izak', 'Pago', 'Rybson', 'Kubon', 'Xayoo', 'Gucio', 'Lord Kruszwil', 'Diables', 'Overpow', 'Nervarien', 'Rock', 'Mandzio', 'Remsua', 'Kasix', 'Natsu', 'Delordione', 'Boxdel', 'Dubiel', 'Friz', 'Budda', 'Książulo', 'Blowek', 'Rezigiusz', 'Jdabrowsky', 'Kamerzysta', 'Japczan', 'Multi', 'Wardęga', 'xQc', 'Ninja', 'Pokimane', 'Kai Cenat', 'IShowSpeed', 'MrBeast', 'Ibai', 'TheGrefg', 'Shroud', 'Asmongold', 'Ludwig', 'Valkyrae', 'Tyler1', 'PewDiePie', 'Markiplier', 'Dream', 'Technoblade', 'Sodapoppin', 'HasanAbi', 'Summit1g', 'Tfue', 'GothamChess'],
  influencerzy: ['Wersow', 'Maffashion', 'Julia Wieniawa', 'Mata', 'Quebonafide', 'Taco Hemingway', 'Doda', 'Kuba Wojewódzki', 'Robert Lewandowski', 'Anna Lewandowska', 'Małgorzata Rozenek', 'Margaret', 'Sanah', 'Dawid Podsiadło', 'Ewa Chodakowska', 'Marcin Najman', 'Mariusz Pudzianowski', 'Iga Świątek', 'Kim Kardashian', 'Kylie Jenner', 'Khaby Lame', 'Charli DAmelio', 'Logan Paul', 'Jake Paul', 'KSI', 'Cristiano Ronaldo', 'Leo Messi', 'Taylor Swift', 'Billie Eilish', 'Selena Gomez', 'Ariana Grande', 'Dwayne Johnson', 'Elon Musk', 'Mark Zuckerberg', 'Snoop Dogg', 'Eminem', 'Rihanna', 'Shakira', 'Zlatan Ibrahimović', 'Gordon Ramsay', 'Bear Grylls', 'Keanu Reeves', 'Jason Statham', 'Johnny Depp', 'Kylian Mbappé', 'Neymar', 'Conor McGregor', 'Wojciech Szczęsny', 'Adam Małysz', 'Krzysztof Gonciarz'],
  muzycy: ['Sanah', 'Taco Hemingway', 'Quebonafide', 'Mata', 'Doda', 'Kazik', 'Krzysztof Krawczyk', 'Zenek Martyniuk', 'Maryla Rodowicz', 'Ralph Kaminski', 'Sobel', 'Białas', 'Pezet', 'Tede', 'Peja', 'Kękę', 'Young Leosia', 'Daria Zawiałow', 'Michał Szpak', 'Edyta Górniak', 'Kayah', 'Lady Pank', 'Perfect', 'Dżem', 'Kult', 'Myslovitz', 'Ich Troje', 'Akcent', 'Dawid Podsiadło', 'Michael Jackson', 'Freddie Mercury', 'Elvis Presley', 'Madonna', 'Beyoncé', 'Rihanna', 'Eminem', 'Drake', 'The Weeknd', 'Ed Sheeran', 'Adele', 'Lady Gaga', 'Bruno Mars', 'Justin Bieber', 'Dua Lipa', 'Billie Eilish', 'Taylor Swift', 'Travis Scott', '50 Cent', 'Snoop Dogg', 'Metallica', 'AC/DC', 'Queen', 'The Beatles', 'Rammstein', 'Linkin Park', 'Nirvana'],
  sportowcy: ['Robert Lewandowski', 'Iga Świątek', 'Adam Małysz', 'Kamil Stoch', 'Mariusz Pudzianowski', 'Robert Kubica', 'Wojciech Szczęsny', 'Jakub Błaszczykowski', 'Zbigniew Boniek', 'Agnieszka Radwańska', 'Hubert Hurkacz', 'Anita Włodarczyk', 'Otylia Jędrzejczak', 'Justyna Kowalczyk', 'Andrzej Gołota', 'Tomasz Adamek', 'Mamed Chalidow', 'Jan Błachowicz', 'Bartosz Kurek', 'Marcin Gortat', 'Jeremy Sochan', 'Cristiano Ronaldo', 'Leo Messi', 'Neymar', 'Kylian Mbappé', 'Erling Haaland', 'Zlatan Ibrahimović', 'Michael Jordan', 'LeBron James', 'Kobe Bryant', 'Stephen Curry', 'Usain Bolt', 'Roger Federer', 'Rafael Nadal', 'Novak Djoković', 'Serena Williams', 'Lewis Hamilton', 'Max Verstappen', 'Michael Schumacher', 'Conor McGregor', 'Mike Tyson', 'Muhammad Ali', 'Tiger Woods', 'Michael Phelps', 'Valentino Rossi', 'Ronaldinho', 'Zinedine Zidane', 'Pelé', 'Diego Maradona'],
  gry: ['Mario', 'Luigi', 'Bowser', 'Yoshi', 'Wario', 'Sonic', 'Pac-Man', 'Lara Croft', 'Kratos', 'Geralt', 'Ciri', 'Yennefer', 'Jaskier', 'Master Chief', 'Creeper', 'Link', 'Zelda', 'Pikachu', 'Kirby', 'Donkey Kong', 'Crash Bandicoot', 'Spyro', 'Solid Snake', 'CJ', 'Niko Bellic', 'Trevor', 'Arthur Morgan', 'Ezio', 'Doomguy', 'Gordon Freeman', 'Ellie', 'Joel', 'Nathan Drake', 'Aloy', 'Cloud', 'Sephiroth', 'Agent 47', 'Sam Fisher', 'Tracer', 'Leon Kennedy', 'Jill Valentine', 'Freddy Fazbear', 'Sackboy', 'Rayman', 'Steve z Minecrafta', 'Impostor z Among Us', 'Johnny Silverhand', 'V z Cyberpunka'],
  zwierzeta: ['Żyrafa', 'Słoń', 'Pingwin', 'Kangur', 'Krokodyl', 'Flaming', 'Leniwiec', 'Ośmiornica', 'Jeż', 'Bóbr', 'Wiewiórka', 'Lama', 'Panda', 'Koala', 'Delfin', 'Rekin', 'Pawian', 'Goryl', 'Zebra', 'Hipopotam', 'Nosorożec', 'Wielbłąd', 'Struś', 'Paw', 'Papuga', 'Sowa', 'Nietoperz', 'Kret', 'Ślimak', 'Mrówkojad', 'Chomik', 'Świnka morska', 'Kameleon', 'Żółw', 'Meduza', 'Homar', 'Foka', 'Mors', 'Niedźwiedź polarny', 'Szop pracz', 'Dzik', 'Łoś', 'Żubr', 'Komar', 'Biedronka', 'Pszczoła', 'Wąż', 'Tukan', 'Pelikan', 'Kapibara'],
  zawody: ['Strażak', 'Policjant', 'Lekarz', 'Dentysta', 'Piekarz', 'Kucharz', 'Kelner', 'Barman', 'Hydraulik', 'Elektryk', 'Mechanik', 'Pilot', 'Stewardesa', 'Kierowca autobusu', 'Taksówkarz', 'Listonosz', 'Kurier', 'Nauczyciel', 'Ksiądz', 'Prawnik', 'Sędzia', 'Programista', 'Youtuber', 'Fryzjer', 'Kosmonauta', 'Rolnik', 'Weterynarz', 'Ratownik', 'Żołnierz', 'Detektyw', 'Kasjer', 'Ochroniarz', 'Śmieciarz', 'Kominiarz', 'Magik', 'Klaun', 'Górnik', 'Malarz', 'Fotograf', 'Dziennikarz', 'Polityk', 'DJ', 'Tatuażysta', 'Florysta', 'Archeolog', 'Ogrodnik', 'Pszczelarz', 'Ratownik medyczny', 'Kaskader', 'Influencer'],
  historia: ['Mikołaj Kopernik', 'Maria Skłodowska-Curie', 'Fryderyk Chopin', 'Jan Paweł II', 'Lech Wałęsa', 'Józef Piłsudski', 'Adam Mickiewicz', 'Henryk Sienkiewicz', 'Tadeusz Kościuszko', 'Mieszko I', 'Bolesław Chrobry', 'Kazimierz Wielki', 'Jan III Sobieski', 'Napoleon', 'Juliusz Cezar', 'Kleopatra', 'Aleksander Wielki', 'Albert Einstein', 'Isaac Newton', 'Leonardo da Vinci', 'William Szekspir', 'Mozart', 'Beethoven', 'Krzysztof Kolumb', 'Neil Armstrong', 'Jurij Gagarin', 'Martin Luther King', 'Abraham Lincoln', 'George Washington', 'Winston Churchill', 'Królowa Elżbieta II', 'Steve Jobs', 'Bill Gates', 'Nikola Tesla', 'Thomas Edison', 'Charles Darwin', 'Pitagoras', 'Sokrates', 'Tutanchamon', 'Smok Wawelski', 'Pan Twardowski', 'Janosik', 'Kopciuszek'],
  bajki: ['Shrek', 'Osioł', 'Fiona', 'Kot w butach', 'Kubuś Puchatek', 'Prosiaczek', 'Kłapouchy', 'Myszka Miki', 'Kaczor Donald', 'SpongeBob', 'Patryk Rozgwiazda', 'Skalmar', 'Pikachu', 'Elsa', 'Olaf', 'Simba', 'Timon', 'Pumba', 'Nemo', 'Dory', 'Buzz Astral', 'Chudy', 'Zygzak McQueen', 'Harry Potter', 'Hermiona', 'Voldemort', 'Gandalf', 'Frodo', 'Gollum', 'Darth Vader', 'Yoda', 'Batman', 'Joker', 'Spider-Man', 'Iron Man', 'Hulk', 'Thor', 'Thanos', 'Jack Sparrow', 'Rambo', 'Rocky', 'Terminator', 'James Bond', 'Indiana Jones', 'Forrest Gump', 'Kevin sam w domu', 'Gargamel', 'Smerfetka', 'Bolek', 'Lolek', 'Reksio', 'Krecik', 'Pszczółka Maja', 'Scooby-Doo', 'Garfield', 'Minionek', 'Gru', 'Mario', 'Sonic', 'Kopciuszek', 'Czerwony Kapturek', 'Pinokio', 'Piotruś Pan', 'Kapitan Hak', 'Aladyn', 'Dżin', 'Mulan', 'Król Julian', 'Alvin', 'Wall-E'],
};
CZ_DECKS.mix = [...new Set(Object.values(CZ_DECKS).flat())];
const CZ_DECK_NAMES = { streamerzy: 'Streamerzy', influencerzy: 'Gwiazdy i influencerzy', bajki: 'Bajki i filmy', muzycy: 'Muzycy', sportowcy: 'Sportowcy', gry: 'Postacie z gier', zwierzeta: 'Zwierzęta', zawody: 'Zawody', historia: 'Historia', wlasne: 'Własne hasło gracza' };
const CZ_WORD_DECK = {}; for (const [d, ws] of Object.entries(CZ_DECKS)) if (d !== 'mix') for (const w of ws) if (!CZ_WORD_DECK[w]) CZ_WORD_DECK[w] = d;
function czPattern(w) { return String(w).split(/\s+/).map((part, i) => [...part].map((ch, j) => /[\p{L}\p{N}]/u.test(ch) ? (i === 0 && j === 0 ? ch.toUpperCase() : '_') : ch).join(' ')).join('   '); }
const CZ_CATS = Object.keys(CZ_DECKS).filter(d => d !== 'mix'), CZ_DECK_IDS = [...CZ_CATS, 'wlasne'];
const czHasCustom = room => room.decks.includes('wlasne');
function czBase(room) { // pula haseł: wybrane talie (+ własne hasła graczy)
  const seen = new Set(), out = czHasCustom(room) ? room.allCustom.slice() : [];
  for (const d of room.decks) if (CZ_DECKS[d] && d !== 'mix') for (const w of CZ_DECKS[d]) if (!seen.has(w)) { seen.add(w); out.push({ w, author: null }); }
  return out;
}
const CZ_LINES = ['Podobno zna odpowiedź, zanim padnie pytanie. Podobno.',
  'Ma plan. Plan jeszcze o tym nie wie.',
  'Twierdzi, że gra pierwszy raz. Nie wierzymy.',
  'Legenda głosi, że nigdy nie pasuje.',
  'Specjalista od pytania: a czy to jest człowiek?',
  'Kamerka włączona, mózg się jeszcze ładuje.',
  'Jest tu po punkty, zostaje dla atmosfery.',
  'Ulubione pytanie: czy jestem sławny?',
  'Najszybsze palce po tej stronie Wisły.',
  'Mówi, że gra dla zabawy. Oczy mówią co innego.',
  'Faworyt bukmacherów. Bukmacherzy często się mylą.',
  'Wierzy w siebie. To już połowa sukcesu.',
  'Gra zawsze fair. No, prawie zawsze.',
  'Ten notatnik będzie miał więcej stron niż Pan Tadeusz.',
  'Czoło gotowe, ego jeszcze większe.',
  'Zgaduje szybciej, niż myśli. Czasem to widać.',
  'Ekspert od strzelania na ślepo.',
  'Przygotowania trwały całe życie. Albo pięć minut.',
  'Ten uśmiech mówi: mam strategię. Nie ma.',
  'Postrach wszystkich haseł z kategorii zwierzęta.',
  'Plotka głosi: Kapibara w dwie sekundy.',
  'Najgłośniej na Discordzie, najciszej przy zgadywaniu.',
  'Mistrz pytań, na które nikt nie zna odpowiedzi.',
  'Dzisiaj nie ma litości. Dla siebie też nie.',
  'Wejście smoka. Zobaczymy wyjście.',
  'Czoło szerokie, szanse jeszcze szersze.',
  'Uwaga, czyta z ruchu warg.',
  'Dobry humor jest. Punkty będą później.',
  'Pytanie numer jeden: czy to jedzenie? Zawsze.',
  'Internet działa, intuicja jeszcze się łączy.',
  'Tu nie ma przypadków. Są tylko szczęśliwe strzały.',
  'Mistrzostwo świata w mówieniu: czekaj, czekaj, wiem!',
  'Zna wszystkich streamerów. Nawet tych, których nie ma.',
  'Gra na czuja. Czuj jeszcze nie przyszedł.',
  'Jeden rzut oka i nic. Ale za to z klasą.',
  'Ma szczęście w grach. W tej zobaczymy.',
  'Potrafi zapytać o kolor przy haśle Napoleon.',
  'Kawa wypita, czoło rozgrzane.',
  'Nocny marek, dzienny zgadywacz.',
  'Słynie z pytania: a czy to się je?',
  'Jeśli ktoś tu oszukuje, to na pewno nie ta osoba. Chyba.',
  'Wygrana? Zawsze. Skromność? Nigdy.',
  'Mózg operacji. Operacja jeszcze się nie zaczęła.',
  'Uwaga: potrafi zgadywać jedno hasło przez pół godziny.',
  'W tej rundzie gra o honor. I o punkty. Głównie o punkty.',
  'Mówi mało, zgaduje dużo. Albo odwrotnie.',
  'Detektyw amator, gracz zawodowiec.',
  'Pierwsze pytanie zawsze to samo: czy jestem z bajki?',
  'Za tym spojrzeniem kryje się geniusz. Albo głód.',
  'Zna odpowiedź. Nie zna pytania.',
  'Szybkość jak Wi-Fi w akademiku. Czyli różnie.',
  'Taktyka: pytać aż do skutku.',
  'Ma alibi na każdą przegraną.',
  'Ćwiczenia przed lustrem były. Lustro nie pomogło.',
  'Jedno spojrzenie wystarczy, żeby wiedzieć: będzie chaos.',
  'Przybywa z daleka. Z drugiego pokoju.',
  'Gra po raz setny, emocje jak za pierwszym razem.',
  'Ulubiona kategoria: wszystkie, w których wygrywa.',
  'Mistrz blefu i szybkich ripost.',
  'Shrek czy Hulk? Dla tego gracza to ta sama osoba.',
  'Najkrótsze pytania, najdłuższe namysły.',
  'Jeszcze nie zgaduje, a już się cieszy.',
  'Ma rękę do haseł. Głowę zobaczymy.',
  'Na liczniku zero punktów i sto procent pewności siebie.',
  'Do zwycięstwa brakuje tylko punktów.',
  'Fan teorii spiskowych: każde hasło to Elon Musk.',
  'Tryb turbo włączony. Hamulce wyłączone.',
  'Pytania zadaje jak prokurator.',
  'Spokój mnicha, refleks kota.',
  'Ostatnia nadzieja drużyny. Drużyny nie ma.',
  'Tajna broń: pytanie, czy to jest większe od chlebaka.',
  'Kiedy nie wie, pyta. Kiedy wie, też pyta.',
  'Czoło jak billboard: wszyscy widzą, tylko nie właściciel.',
  'Ma na koncie same zwycięstwa. W innych grach.',
  'Strateg z pasją do chaosu.',
  'Najbardziej podejrzana osoba w tym lobby.',
  'Pytania przygotowane na kartce. Kartka zginęła.',
  'Wejście jak na gali UFC. Forma jak na rozgrzewce.',
  'Kocha punkty bardziej niż pizzę. Prawie.',
  'Kamera kocha tę twarz. Hasła trochę mniej.',
  'Pewność siebie: sto. Wiedza: ładuje się.',
  'Bohater tego wieczoru. Przynajmniej we własnej głowie.',
  'Kto pyta, nie błądzi. Kto pyta za dużo, traci kolejkę.',
  'Zgaduje z prędkością światła. Światło jest dziś zmęczone.',
  'Nikt tak pięknie nie myli Mozarta z Beethovenem.',
  'Królestwo za podpowiedź!',
  'Szczęśliwe skarpetki założone. Podobno to wystarczy.',
  'Uwaga: śmieje się, zanim zgadnie.',
  'Zna każdą postać z gier. Z gier sprzed piętnastu lat.',
  'Gracz, którego boją się nawet hasła.',
  'Pod presją działa najlepiej. Presja jeszcze nie dotarła.',
  'Bez kawy nie zgaduje. Z kawą też nie, ale szybciej.',
  'Mistrz drugiego miejsca. Dzisiaj celuje wyżej.',
  'Pięć prób, jedno hasło, zero wstydu.',
  'Forma życia. Życie jeszcze o tym nie wie.',
  'Patrzy w kamerkę jak w duszę haseł.',
  'Pytanie za sto punktów: czy w ogóle słucha?',
  'Zawsze zgaduje ostatnie hasło. Dosłownie ostatnie.',
  'Wie wszystko o influencerach. Niestety.',
  'Ambicje ogromne, litości brak.',
  'Tutaj kończy się żart, a zaczyna rywalizacja.',
  'Jeśli przegra, to przez lagi.',
  'Mikrofon gotowy, wymówki też.',
  'Od dziś tytuł: mistrz czoła. Do odwołania.',
  'Prawdziwa legenda tego serwera.',
  'Najlepsze pytania przychodzą o trzeciej w nocy.',
  'Kiedy zgaduje, ziemia drży. Albo stół.',
  'Więcej pomysłów niż punktów.',
  'Tutaj nikt nie jest bezpieczny. Szczególnie hasła.',
  'Potrafi spasować z godnością.',
  'Talent wrodzony, trening żaden.',
  'Ma teorię na każde hasło. Teorie są błędne.',
  'Ta kamerka widziała już niejedną porażkę.',
  'Zgaduje sercem, nie głową. Wyniki to potwierdzają.',
  'Czarny koń dzisiejszego wieczoru. Bardzo czarny.',
  'Liczy na farta. Fart liczy na kogoś innego.',
  'Przyjaciel wszystkich, wróg każdego hasła.'];
const CZ_INTRO_HEAD = 4600, CZ_INTRO_PER = 4300, CZ_INTRO_TAIL = 3000;
const czRooms = new Map();
// dane do serwera TURN (coturn z use-auth-secret): login ważny 12 h
function czIce(pid) {
  const list = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
  const sec = process.env.TURN_SECRET, host = process.env.TURN_HOST;
  if (sec && host) {
    const username = Math.floor(Date.now() / 1000 + 12 * 3600) + ':' + pid;
    const credential = crypto.createHmac('sha1', sec).update(username).digest('base64');
    list.push({ urls: ['turn:' + host + ':3478?transport=udp', 'turn:' + host + ':3478?transport=tcp'], username, credential });
  }
  return list;
}
const CZ_MAX = 8, CZ_MAX_SPEC = 6;
const czHintMs = room => process.env.CZ_HINT_MS ? +process.env.CZ_HINT_MS : Math.max(0, room.hintMin) * 60000;
// podsumowanie po grze: historia haseł i nagrody
function czSummary(room) {
  const ps = room.players.filter(p => !p.spec && p.hist), all = ps.flatMap(p => p.hist.map(h => Object.assign({ who: p.id }, h)));
  const awards = [];
  const fast = all.filter(h => h.res === 'got').sort((a, b) => a.secs - b.secs)[0];
  if (fast) awards.push({ ic: '⚡', name: 'Błyskawica', who: fast.who, txt: fast.w + ' w ' + fast.secs + ' s' });
  const slow = all.slice().sort((a, b) => b.secs - a.secs)[0];
  if (slow && slow.secs >= 60) awards.push({ ic: '🐢', name: 'Najdłuższa męka', who: slow.who, txt: slow.w + ' · ' + Math.floor(slow.secs / 60) + ' min ' + (slow.secs % 60) + ' s' });
  const by = (f) => ps.map(p => ({ p, v: f(p) })).sort((a, b) => b.v - a.v)[0];
  const miss = by(p => p.missTotal || 0); if (miss && miss.v > 0) awards.push({ ic: '💀', name: 'Król pudeł', who: miss.p.id, txt: miss.v + ' ' + (miss.v === 1 ? 'pudło' : miss.v < 5 ? 'pudła' : 'pudeł') });
  const got = by(p => p.got || 0); if (got && got.v > 0) awards.push({ ic: '🎯', name: 'Snajper', who: got.p.id, txt: 'zgadnięte hasła: ' + got.v });
  const sk = by(p => p.hist.filter(h => h.res === 'skip' || h.res === 'fail').length); if (sk && sk.v > 1) awards.push({ ic: '🏳️', name: 'Mistrz pasowania', who: sk.p.id, txt: sk.v + ' razy' });
  return { awards, hist: ps.map(p => ({ id: p.id, list: p.hist })) };
}
function czHist(room, p, res) { if (!p.word || p.spec) return; (p.hist = p.hist || []).push({ w: p.word, res, secs: Math.max(0, Math.round((Date.now() - p.since) / 1000)), tries: p.tries || 0, hint: !!p.hintUsed }); }
function czCode() { for (let n = 0; n < 1000; n++) { let c = ''; for (let i = 0; i < 4; i++) c += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]; if (!czRooms.has(c) && !rooms.has(c)) return c; } throw new Error('no code'); }
function czNorm(s) {
  const map = { ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z' };
  return String(s || '').toLowerCase().replace(/[ąćęłńóśźż]/g, ch => map[ch]).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '');
}
function czLev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const cur = [i]; for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return prev[b.length];
}
function czMatch(guess, word) {
  const g = czNorm(guess), w = czNorm(word);
  if (!g || !w) return false;
  if (g === w) return true;
  // jedna literówka (przy krótkich hasłach tylko dokładnie)
  if (w.length >= 4 && czLev(g, w) <= 1) return true;
  // samo nazwisko / samo imię przy hasłach dwuczłonowych, np. "Lewandowski"
  const parts = String(word).split(/\s+/).map(czNorm).filter(x => x.length >= 4);
  if (parts.length > 1 && parts.some(p => p === g || (p.length >= 5 && czLev(g, p) <= 1))) return true;
  return false;
}
function czClean(s, n) { return String(s || '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, n); }
function czMember(room, id) { return room.players.find(p => p.id === id); }
function czSend(p, obj) { if (p.conn) send(p.conn, obj); }
function czState(room, me) {
  return {
    t: 'czstate', code: room.code, inv: room.inv, phase: room.phase, hostId: room.hostId, me: me.id,
    decks: room.decks, minutes: room.minutes, askSec: room.askSec, triesSet: room.tries, hintMin: room.hintMin, askerId: room.order[room.askIdx] || null,
    askerUntil: room.askUntil ? Math.max(0, room.askUntil - Date.now()) : 0, intro: room.intro !== false,
    introLeft: room.introUntil ? Math.max(0, room.introUntil - Date.now()) : 0, introTotal: room.introMs || 0, introLines: room.introUntil > Date.now() ? room.introLines : null,
    endsIn: room.endAt ? Math.max(0, room.endAt - Date.now()) : 0,
    players: room.players.map(p => ({ id: p.id, name: p.name, connected: p.connected, score: p.score, got: p.got, cam: !!p.cam, av: p.avatar ? p.avv : 0,
      spec: !!p.spec, word: p.id === me.id ? null : p.word, wrote: p.custom ? p.custom.length : 0, ready: !!p.ready, wn: p.wn || 0, tries: p.tries || 0, hint: !!p.hintUsed })),
    maxTries: room.tries || 0, hintOff: room.hintMin < 0, hintIn: me.word && !me.hintUsed && room.hintMin >= 0 ? Math.max(0, (me.since || 0) + czHintMs(room) - Date.now()) : 0,
    summary: room.phase === 'podium' ? czSummary(room) : null,
    myCustom: me.custom || [],
  };
}
function czBroadcast(room) { room.lastActive = Date.now(); for (const p of room.players) czSend(p, czState(room, p)); }
function czEvent(room, ev) { for (const p of room.players) czSend(p, Object.assign({ t: 'czev' }, ev)); }
function czDraw(room, p) {
  const taken = new Set(room.players.filter(q => q !== p && q.word).map(q => czNorm(q.word)));
  let pool = room.pool.filter(x => x.author !== p.id && !taken.has(czNorm(x.w)));
  if (!pool.length) { // pula się skończyła: dobieramy nową talię (przy własnych hasłach: od nowa z tych samych)
    room.pool = czBase(room);
    pool = room.pool.filter(x => x.author !== p.id && !taken.has(czNorm(x.w)));
    if (!pool.length) pool = CZ_DECKS.bajki.map(w => ({ w, author: null })).filter(x => !taken.has(czNorm(x.w)));
  }
  const pick = pool[crypto.randomInt(pool.length)];
  room.pool = room.pool.filter(x => x !== pick);
  p.word = pick.w; p.since = Date.now(); p.tries = 0; p.wn = (p.wn || 0) + 1; p.hintUsed = false; p.wdeck = pick.author ? 'wlasne' : (CZ_WORD_DECK[pick.w] || 'bajki');
}
function czNextAsker(room, step) {
  const live = room.order.filter(id => { const p = czMember(room, id); return p && p.connected && !p.spec; });
  if (!live.length) return;
  let i = room.askIdx;
  for (let n = 0; n < room.order.length; n++) { i = (i + (step || 1) + room.order.length) % room.order.length; const p = czMember(room, room.order[i]); if (p && p.connected && !p.spec) break; }
  room.askIdx = i; clearTimeout(room.askTimer);
  const ms = (room.askSec || 0) * 1000; room.askUntil = ms ? Date.now() + ms : 0;
  if (ms) room.askTimer = setTimeout(() => { if (room.phase === 'playing') { czNextAsker(room); czBroadcast(room); } }, ms);
}
function czStart(room) {
  room.phase = 'playing'; stats.gamesStarted++;
  room.allCustom = czHasCustom(room) ? room.players.filter(p => p.ready).flatMap(p => (p.custom || []).map(w => ({ w, author: p.id }))) : [];
  room.pool = czBase(room);
  for (const p of room.players) { p.spec = false; p.score = 0; p.got = 0; p.word = null; p.hist = []; p.missTotal = 0; }
  for (const p of room.players) czDraw(room, p);
  room.order = room.players.map(p => p.id); room.askIdx = -1; czNextAsker(room);
  // przywitanie prowadzącego: zegar gry rusza dopiero po nim
  const live = room.players.filter(p => p.connected), lines = CZ_LINES.slice().sort(() => Math.random() - .5);
  room.introMs = room.intro === false ? 0 : CZ_INTRO_HEAD + CZ_INTRO_PER * live.length + CZ_INTRO_TAIL;
  room.introUntil = Date.now() + room.introMs; room.introLines = live.map((p, i) => ({ id: p.id, line: lines[i % lines.length] }));
  if (room.askUntil) { room.askUntil += room.introMs; clearTimeout(room.askTimer); room.askTimer = setTimeout(() => { if (room.phase === 'playing') { czNextAsker(room); czBroadcast(room); } }, room.askSec * 1000 + room.introMs); }
  for (const p of room.players) p.since = Date.now() + room.introMs;
  room.endAt = Date.now() + room.introMs + room.minutes * 60000;
  clearTimeout(room.endTimer); room.endTimer = setTimeout(() => czEnd(room), room.introMs + room.minutes * 60000);
  czBroadcast(room);
}
function czEnd(room) {
  if (room.phase !== 'playing') return;
  for (const p of room.players) czHist(room, p, 'end');
  clearTimeout(room.askTimer); clearTimeout(room.endTimer);
  room.phase = 'podium'; room.endAt = 0; room.askUntil = 0; room.introUntil = 0;
  czBroadcast(room);
}
function czLeave(conn, explicit) {
  const room = conn.czRoom; if (!room) return;
  const p = czMember(room, conn.pid); conn.czRoom = null;
  if (!p || p.conn !== conn) return;
  p.conn = null; p.connected = false;
  if (explicit && room.phase !== 'playing') room.players = room.players.filter(x => x !== p);
  if (room.hostId === p.id) { const n = room.players.find(x => x.connected); room.hostId = n ? n.id : (room.players[0] || {}).id || null; }
  if (!room.players.some(x => x.connected) && (explicit || !room.players.length)) {
    if (!room.players.length) { clearTimeout(room.askTimer); clearTimeout(room.endTimer); czRooms.delete(room.code); return; }
  }
  if (room.phase === 'playing' && room.order[room.askIdx] === p.id) czNextAsker(room);
  czEvent(room, { k: 'left', who: p.id });
  czBroadcast(room);
}
function czHandle(conn, msg) {
  const t = msg.t;
  if (t === 'czhello') {
    if (conn.czRoom || conn.room) return;
    let room;
    if (msg.create) {
      for (const r of [...czRooms.values()]) if (!r.players.some(x => x.connected)) { clearTimeout(r.askTimer); clearTimeout(r.endTimer); czRooms.delete(r.code); }
      const now = Date.now(), ct = (createTimes.get(conn.ip) || []).filter(x => now - x < 600000); if (ct.length >= 20) return err(conn, 'Za dużo nowych pokoi naraz. Odczekaj chwilę.'); ct.push(now); createTimes.set(conn.ip, ct);
      if (czRooms.size + rooms.size >= MAX_ROOMS) return err(conn, 'NIE MA WOLNYCH LOBBY');
      stats.roomsCreated++;
      room = { code: czCode(), phase: 'lobby', players: [], hostId: null, decks: CZ_CATS.slice(), minutes: 15, askSec: 30, tries: 5, hintMin: 10, order: [], askIdx: 0, askUntil: 0, endAt: 0, pool: [], allCustom: [], lastActive: Date.now() };
      room.inv = newInv(room.code); czRooms.set(room.code, room);
    } else {
      room = czRooms.get(resolveCode(msg.code));
      if (!room) return err(conn, 'Nie ma takiego pokoju. Sprawdź kod.');
    }
    if (room.banned && (room.banned.has(conn.ip) || room.banned.has(msg.pid))) return err(conn, 'Host wyrzucił cię z tego pokoju.');
    let p = msg.pid && czMember(room, msg.pid);
    if (p && p.secret === msg.secret) { if (p.conn && p.conn !== conn) p.conn.close(); if (msg.name) p.name = cleanName(msg.name); }
    else {
      const spec = room.phase === 'playing', nPl = room.players.filter(x => !x.spec).length, nSp = room.players.filter(x => x.spec).length;
      if (!spec && nPl >= CZ_MAX) return err(conn, 'Ten pokój jest pełny (max ' + CZ_MAX + ' graczy).');
      if (spec && nSp >= CZ_MAX_SPEC) return err(conn, 'Za dużo widzów w tym pokoju.');
      p = { id: crypto.randomBytes(6).toString('hex'), secret: crypto.randomBytes(16).toString('hex'), name: cleanName(msg.name), score: 0, got: 0, word: null, custom: [], spec, hist: [] };
      room.players.push(p);
    }
    if (!room.hostId || !czMember(room, room.hostId)) room.hostId = p.id;
    p.ip = conn.ip;
    p.conn = conn; p.connected = true; conn.czRoom = room; conn.pid = p.id;
    send(conn, { t: 'czwelcome', code: room.code, inv: room.inv, pid: p.id, secret: p.secret, ice: czIce(p.id) });
    for (const q of room.players) if (q.avatar) send(conn, { t: 'czev', k: 'avatar', who: q.id, img: q.avatar, v: q.avv });
    czEvent(room, { k: 'join', who: p.id });
    czBroadcast(room);
    return;
  }
  const room = conn.czRoom; if (!room) return;
  const me = czMember(room, conn.pid); if (!me) return;
  const host = room.hostId === me.id;
  switch (t) {
    case 'czset':
      if (!host || room.phase !== 'lobby') return;
      if (Array.isArray(msg.decks)) { const d = [...new Set(msg.decks.filter(x => CZ_DECK_IDS.includes(x)))]; if (d.length) room.decks = d; }
      if ([5, 10, 15, 30, 45, 60].includes(msg.minutes)) room.minutes = msg.minutes;
      if (typeof msg.intro === 'boolean') room.intro = msg.intro;
      if ([0, 20, 30, 45, 60].includes(msg.askSec)) room.askSec = msg.askSec;
      if ([0, 3, 5, 7].includes(msg.tries)) room.tries = msg.tries;
      if ([-1, 0, 5, 10, 15].includes(msg.hintMin)) room.hintMin = msg.hintMin;
      czBroadcast(room); break;
    case 'czstart':
      if (!host || room.phase !== 'lobby' || room.players.filter(p => p.connected).length < 2) return;
      if (czHasCustom(room)) { room.phase = 'write'; for (const p of room.players) { p.custom = []; p.ready = false; } czBroadcast(room); }
      else czStart(room);
      break;
    case 'czwrite': {
      if (room.phase !== 'write' || !Array.isArray(msg.words)) return;
      const seen = new Set(), w = msg.words.map(x => czClean(x, 32)).filter(x => { const n = czNorm(x); if (n.length < 2 || seen.has(n)) return false; seen.add(n); return true; }).slice(0, 40);
      if (w.length < 1) return err(conn, 'Dodaj przynajmniej jedno hasło.');
      me.custom = w; me.ready = true; czBroadcast(room);
      if (room.players.filter(p => p.connected).every(p => p.ready)) czStart(room);
      break;
    }
    case 'czunready': if (room.phase === 'write') { me.ready = false; czBroadcast(room); } break;
    case 'czforce': // host startuje, choć nie wszyscy wpisali hasła
      if (!host || room.phase !== 'write') return;
      if (room.players.filter(p => p.ready).flatMap(p => p.custom || []).length < 2) return err(conn, 'Za mało haseł — niech ktoś coś wpisze i da Gotowe.');
      czStart(room); break;
    case 'czguess': {
      if (room.phase !== 'playing' || !me.word || me.spec || room.introUntil > Date.now()) return;
      const now = Date.now(); if (now - (me.lastGuess || 0) < 700) return; me.lastGuess = now;
      const g = czClean(msg.text, 40); if (!g) return;
      if (czMatch(g, me.word)) {
        const dt = now - me.since, pts = dt < 60000 ? 3 : dt < 120000 ? 2 : 1;
        me.score += pts; me.got++; czHist(room, me, 'got');
        const word = me.word; czDraw(room, me);
        czEvent(room, { k: 'got', who: me.id, word, pts, secs: Math.round(dt / 1000) });
        czBroadcast(room);
      } else {
        me.tries = (me.tries || 0) + 1; me.missTotal = (me.missTotal || 0) + 1;
        if (room.tries && me.tries >= room.tries) { // limit pudeł: -1 pkt i automatyczny pas
          czHist(room, me, 'fail'); const word = me.word; me.score -= 1; czDraw(room, me);
          czEvent(room, { k: 'fail', who: me.id, word, text: g, n: room.tries }); czBroadcast(room);
        } else { send(conn, { t: 'czev', k: 'miss', text: g, left: room.tries ? room.tries - me.tries : null }); czBroadcast(room); }
      }
      break;
    }
    case 'czskip': {
      if (room.phase !== 'playing' || !me.word || me.spec || room.introUntil > Date.now()) return;
      czHist(room, me, 'skip'); const word = me.word; czDraw(room, me);
      czEvent(room, { k: 'skip', who: me.id, word }); czBroadcast(room); break;
    }
    case 'cznext':
      if (room.phase !== 'playing' || (room.order[room.askIdx] !== me.id && !host) || room.introUntil > Date.now()) return;
      czNextAsker(room); czBroadcast(room); break;
    case 'czend': if (host && room.phase === 'playing') czEnd(room); break;
    case 'czagain':
      if (!host || room.phase !== 'podium') return;
      room.phase = 'lobby'; room.players = room.players.filter(p => p.connected); for (const p of room.players) { p.spec = false; p.score = 0; p.got = 0; p.word = null; p.custom = []; p.hist = []; p.missTotal = 0; }
      czBroadcast(room); break;
    case 'czsig': { // sygnalizacja WebRTC: przekazujemy ofertę/odpowiedź do wskazanego gracza
      const to = czMember(room, msg.to); if (!to || to === me || !msg.data || typeof msg.data !== 'object') return;
      const s = JSON.stringify(msg.data); if (s.length > 20000) return;
      czSend(to, { t: 'czsig', from: me.id, data: msg.data }); break;
    }
    case 'czreact': { const now = Date.now(); if (now - (me.lastReact || 0) < 600) return; me.lastReact = now; const e = czClean(msg.e, 4); if (e) czEvent(room, { k: 'react', who: me.id, e }); break; }
    case 'czhint': { // jednorazowa podpowiedź do bieżącego hasła, tylko w swojej kolejce
      if (room.phase !== 'playing' || !me.word || me.hintUsed || room.order[room.askIdx] !== me.id || room.introUntil > Date.now()) return;
      if (room.hintMin < 0) return;
      if (Date.now() - me.since < czHintMs(room)) return err(conn, 'Podpowiedź jeszcze niedostępna.');
      me.hintUsed = true;
      czEvent(room, { k: 'hint', who: me.id, cat: CZ_DECK_NAMES[me.wdeck] || 'Różne', pattern: czPattern(me.word), words: me.word.trim().split(/\s+/).length, letters: me.word.replace(/[^\p{L}\p{N}]/gu, '').length });
      czBroadcast(room); break;
    }
    case 'czcam': me.cam = !!msg.on; czBroadcast(room); break;
    case 'czhost': { const to = czMember(room, msg.id); if (!host || !to || to === me || !to.connected) return; room.hostId = to.id; czEvent(room, { k: 'host', who: to.id }); czBroadcast(room); break; }
    case 'czkick': {
      const v = czMember(room, msg.id); if (!host || !v || v === me) return;
      (room.banned = room.banned || new Set()).add(v.id); if (v.ip) room.banned.add(v.ip);
      const askId = room.order[room.askIdx];
      room.players = room.players.filter(x => x !== v); room.order = room.order.filter(id => id !== v.id);
      if (v.conn) { send(v.conn, { t: 'czkicked' }); const c = v.conn; v.conn = null; c.czRoom = null; setTimeout(() => { try { c.close(); } catch (e) { } }, 300); }
      if (room.phase === 'playing') { if (askId === v.id) { room.askIdx = Math.max(-1, room.askIdx - 1); czNextAsker(room); } else room.askIdx = Math.max(0, room.order.indexOf(askId)); }
      czEvent(room, { k: 'kick', who: v.id, name: v.name }); czBroadcast(room); break;
    }
    case 'czavatar': { // grafika zamiast kamerki (mały JPEG/PNG/WEBP jako data URL)
      const now = Date.now(); if (now - (me.lastAv || 0) < 2500) return; me.lastAv = now;
      if (msg.img === null) { me.avatar = null; me.avv = (me.avv || 0) + 1; czEvent(room, { k: 'avatar', who: me.id, img: null, v: me.avv }); czBroadcast(room); break; }
      const img = String(msg.img || '');
      if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(img) || img.length > 60000) return err(conn, 'Ta grafika jest za duża albo w złym formacie.');
      me.avatar = img; me.avv = (me.avv || 0) + 1;
      czEvent(room, { k: 'avatar', who: me.id, img, v: me.avv }); czBroadcast(room); break;
    }
    case 'czleave': czLeave(conn, true); break;
  }
}
setInterval(() => { const now = Date.now(); for (const r of czRooms.values()) if (!r.players.some(p => p.connected) && now - r.lastActive > 10 * 60 * 1000) { clearTimeout(r.askTimer); clearTimeout(r.endTimer); czRooms.delete(r.code); } }, 60000).unref();


// ================================================================ HAUNTED HOUSE (prototyp)
// Serwer pilnuje pokoju, ról, rund, punktów, łapania/zabijania, butelek, bezpieczników i zdarzeń; pozycje tylko przekazuje dalej.
const hhRooms = new Map();
const HH_MAX = 7, HH_CHARGE_MS = 6000, HH_STUN_MS = 3000, HH_TOSS_STUN_MS = 5000, HH_KILL_MS = 5000, HH_DOWN_MS = 20000, HH_REVIVE_MS = 3000;
// butelki i miejsca na bezpieczniki (x, y, z w metrach; y = poziom podłogi)
const HH_BOTTLES = [[4.5, 0, 4.2], [20.5, 0, 3.4], [33, 0, 5], [6, 0, 15.5], [22.5, 0, 13], [35, 0, 15], [24.5, 0, 21.5], [33.5, 0, 25],
  [5, -4.5, 5], [27, -4.5, 15], [9, -4.5, 23], [6, 4.5, 5], [30, 4.5, 4], [20, 4.5, 15], [9, 4.5, 23], [14, 9, 9], [30, 9, 10]];
// bezpieczniki leżą na meblach (stoły, skrzynie, pianina, kominek, łóżka), nie na podłodze
const HH_FUSE_SPOTS = [[23, -3.7, 7], [34.7, -3.62, 7], [8.7, -3.62, 17], [12.7, -3.62, 25], [35, 0.81, 3], [5, 0.81, 13], [19, 0.81, 23], [24.7, 0.88, 13],
  [36.7, 0.88, 21], [16.7, 0.88, 3], [31.5, 1.29, 20.34], [11.2, 1.46, 12.32], [35, 5.31, 7], [30.7, 5.38, 13], [11, 5.05, 25.4], [9, 5.05, 15.4], [25.5, 5.79, 12.34],
  [4.7, 9.88, 3], [32.7, 9.88, 7], [6.7, 9.88, 11]];
const HH_GATE = [21, 0, 35.2], HH_GATE_MS = 30000, HH_MASH = 20;
const HH_FUSEBOX = [23.2, 0, 25.2], HH_DOORS = 31;
// postacie ocalałych (każda ma 3 perki — opisy w lobby): gamer=Julian, medic=Ola, elec=Marek, runner=Zuza
const HH_CHARS = ['gamer', 'medic', 'elec', 'runner', 'andrzej'];
const hhChar = x => HH_CHARS.includes(x) ? x : 'runner';
// ataki ducha w stylu DBD: zdrowy → ranny → złapany; cooldowny po trafieniu / pudle / puszczeniu ofiary
// skrzynie do przeszukania (te same pozycje są w haunted.html)
const HH_CHESTS = [[29, -4.5, 7], [13, -4.5, 19], [25, -4.5, 25.3], [9, 0, 7.3], [33, 0, 9.4], [17, 0, 25.3], [25, 0, 17.3], [13, 4.5, 17.3], [37, 4.5, 25.3], [21, 4.5, 21], [35, 9, 9], [3, 9, 7]];
const HH_ITEMS = ['medkit', 'battery', 'bottle', 'medkit', 'nvg', 'bottle', 'battery', 'empty', 'medkit', 'bottle', 'nvg', 'battery'];
const HH_BLIND_CD = 25000, HH_TELE_CD = 30000, HH_TRAP_CD = 6000, HH_SEARCH_MS = 2500;
const HH_HUNT_MS = 240000, HH_PAGES = 5, HH_SLAM_CD = 12000;
const HH_TUG = 14;
const HH_HIT_CD = 2700, HH_MISS_CD = 1600, HH_RELEASE_CD = 5000, HH_REVEAL_MS = 900, HH_HEAL_MS = 8000;
function hhMember(room, id) { return room.players.find(p => p.id === id); }
function hhState(room) {
  const now = Date.now();
  return { t: 'hhstate', code: room.code, inv: room.inv, phase: room.phase, hostId: room.hostId, ghostId: room.ghostId, winner: room.winner || null,
    rounds: room.rounds || 5, roundMin: room.roundMin || 5, roundNo: room.roundNo || 0, scores: room.scores || {}, last: room.lastRound || null, nextIn: room.nextAt ? Math.max(0, room.nextAt - now) : 0,
    endsIn: room.endAt ? Math.max(0, room.endAt - now) : 0, stunIn: room.stunUntil ? Math.max(0, room.stunUntil - now) : 0,
    held: room.held || null, tug: room.held ? (room.tug || 0) / HH_TUG : 0, mash: 0, gateProg: Math.min(1, (room.gateProg || 0) / HH_GATE_MS), gateOpen: !!room.gateOpen, killIn: room.held && room.killStart ? room.killProg || 0 : 0, exitOpen: !!room.exitOpen, fusesIn: room.fusesIn || 0,
    bottles: (room.bottles || []).map(b => ({ id: b.id, p: b.p, holder: b.holder || null, gone: !!b.gone })),
    hunt: !!room.hunt, fusesOn: !!room.fusesOn, huntIn: room.hunt ? 0 : Math.max(0, (room.huntAt || 0) - now), pagesIn: room.pagesIn || 0, slamIn: room.slamAt > now ? room.slamAt - now : 0,
    chests: (room.chests || []).map(c => ({ id: c.id, p: c.p, open: !!c.open, prog: c.prog ? c.prog / HH_SEARCH_MS : 0 })),
    traps: (room.traps || []).map(t => ({ id: t.id, p: t.p })), blindIn: room.blindAt > now ? room.blindAt - now : 0, teleIn: room.teleAt > now ? room.teleAt - now : 0, trapIn: room.trapAt > now ? room.trapAt - now : 0,
    pages: (room.pages || []).map(f => ({ id: f.id, p: f.p, got: !!f.got })),
    fuses: (room.fuses || []).map(f => ({ id: f.id, p: f.p, holder: f.holder || null, used: !!f.used })),
    players: room.players.map(p => ({ id: p.id, name: p.name, connected: p.connected, slot: p.slot, st: p.st || 'free', skin: hhChar(p.skin), hurt: !!p.hurt, item: p.item || null, nvg: !!p.nvg, mic: !!p.mic, heal: p.healProg ? p.healProg / (p.healNeed || HH_HEAL_MS) : 0, selfUsed: !!p.selfUsed,
      downIn: p.st === 'down' ? Math.max(0, p.downUntil - now) : 0, stunIn: p.stunUntil > now ? p.stunUntil - now : 0, rev: p.revProg ? p.revProg / (p.revNeed || HH_REVIVE_MS) : 0 })), atkIn: (() => { const g = hhMember(room, room.ghostId); return g && g.atkReady > now ? g.atkReady - now : 0; })() };
}
function hhBroadcast(room, obj) { room.lastActive = Date.now(); for (const p of room.players) if (p.conn) send(p.conn, obj || hhState(room)); }
function hhEv(room, ev) { hhBroadcast(room, Object.assign({ t: 'hhev' }, ev)); }
const hhSurv = room => room.players.filter(p => p.id !== room.ghostId && p.st !== 'spec');
function hhEnd(room, why) {
  if (room.phase !== 'play') return; clearTimeout(room.endTimer); clearTimeout(room.evTimer); clearTimeout(room.huntTimer);
  const sc = room.scores = room.scores || {}, add = (id, n) => { sc[id] = (sc[id] || 0) + n; }, g = room.ghostId;
  for (const p of hhSurv(room)) { if (p.st === 'down' || p.st === 'held') { p.st = 'dead'; add(g, 3); } if (p.st === 'free' && p.connected) add(p.id, 1); }
  const esc = hhSurv(room).filter(p => p.st === 'escaped').length, dead = hhSurv(room).filter(p => p.st === 'dead').length;
  const winner = esc > 0 ? 'survivors' : (hhSurv(room).some(p => p.st === 'free' && p.connected) ? 'survivors' : 'ghost');
  if (winner === 'ghost') add(g, 3);
  room.lastRound = { no: room.roundNo, winner, ghost: g, kills: dead, escaped: esc };
  room.winner = winner; room.endAt = 0; room.stunUntil = 0; room.held = null;
  if (room.roundNo >= (room.rounds || 5)) { room.phase = 'end'; room.nextAt = 0; hhBroadcast(room); return; }
  room.phase = 'roundEnd'; room.nextAt = Date.now() + 8000; hhBroadcast(room);
  clearTimeout(room.nextTimer); room.nextTimer = setTimeout(() => { if (room.phase === 'roundEnd') hhRound(room); }, 8000);
}
function hhCheck(room) {
  if (room.phase !== 'play') return;
  const g = hhMember(room, room.ghostId); if (!g || !g.connected) return hhEnd(room, 'ghostleft');
  const alive = hhSurv(room).filter(p => p.connected && (p.st === 'free' || p.st === 'down' || p.st === 'held'));
  if (!alive.length) hhEnd(room, 'done');
}
function hhRelease(room, why) { room.tug = 0; const v = room.held && hhMember(room, room.held); const g = hhMember(room, room.ghostId); if (g && v) g.atkReady = Date.now() + HH_RELEASE_CD; room.held = null; room.killProg = 0; room.killStart = 0; if (v && v.st === 'held') v.st = 'free'; return v; }
function hhEvents(room) { // losowe wydarzenia co 40–75 s
  clearTimeout(room.evTimer); room.evTimer = setTimeout(() => {
    if (room.phase !== 'play') return;
    const k = ['blackout', 'doors', 'tvs', 'lights'][crypto.randomInt(4)], ev = { k: 'event', e: k, ms: k === 'blackout' ? 8000 : k === 'doors' ? 7000 : 6000 };
    if (k === 'doors') { const s = new Set(); while (s.size < 4) s.add(crypto.randomInt(HH_DOORS)); ev.doors = [...s]; }
    hhEv(room, ev); hhEvents(room);
  }, 40000 + crypto.randomInt(35000));
}
function hhRound(room, forcedGhost) {
  room.players = room.players.filter(p => p.connected); if (room.players.length < 2) { room.phase = 'end'; hhBroadcast(room); return; }
  room.ghostCount = room.ghostCount || {};
  let g = forcedGhost && hhMember(room, forcedGhost);
  if (!g) { const min = Math.min(...room.players.map(p => room.ghostCount[p.id] || 0)), pool = room.players.filter(p => (room.ghostCount[p.id] || 0) === min && p.id !== room.ghostId); const pl = pool.length ? pool : room.players; g = pl[crypto.randomInt(pl.length)]; }
  room.ghostId = g.id; room.ghostCount[g.id] = (room.ghostCount[g.id] || 0) + 1; room.roundNo = (room.roundNo || 0) + 1;
  let s = 0; for (const p of room.players) { Object.assign(p, { st: 'free', shieldUsed: false, item: null, nvg: false, escUntil: 0, hurt: false, healProg: 0, atkReady: 0, revealAt: 0, pos: null, inv: false, charge: 0, lastPos: 0, stunUntil: 0, downUntil: 0, revProg: 0, hide: false, slot: p.id === room.ghostId ? -1 : s++ }); }
  const ms = 30 * 60000; // runda bez limitu czasu (bezpiecznik: 30 min)
  room.phase = 'play'; room.winner = null; room.endAt = Date.now() + ms; room.stunUntil = 0; room.nextAt = 0; room.held = null; room.mash = 0; room.gateProg = 0; room.gateOpen = false; room.killProg = 0; room.exitOpen = false; room.fusesIn = 0;
  room.bottles = HH_BOTTLES.map((b, i) => ({ id: i, p: b.slice(), holder: null, gone: false }));
  // faza 1 (śledztwo): duch nie może atakować, ocaleni zbierają strony pamiętnika; faza 2 (polowanie): bezpieczniki, brama, ataki
  const spots = HH_FUSE_SPOTS.slice().sort(() => Math.random() - .5); room.pages = spots.slice(0, HH_PAGES).map((p, i) => ({ id: i, p: p.slice(), got: false })); room.spare = spots.slice(HH_PAGES);
  const items = HH_ITEMS.slice().sort(() => Math.random() - .5); room.chests = HH_CHESTS.map((p, i) => ({ id: i, p: p.slice(), open: false, item: items[i], prog: 0 }));
  room.traps = []; room.trapSeq = 0; room.blindAt = 0; room.teleAt = 0; room.trapAt = 0;
  room.fuses = []; room.hunt = false; room.fusesOn = false; room.pagesIn = 0; room.slamAt = 0; const ns = hhSurv(room).length, huntMs = +process.env.HH_PHASE1_MS || Math.max(120000, 200000 - (ns - 1) * 15000); room.huntAt = Date.now() + huntMs; // ~3 min, krócej przy większej liczbie ocalałych
  clearTimeout(room.huntTimer); room.huntTimer = setTimeout(() => hhHunt(room, 'time'), huntMs);
  clearTimeout(room.endTimer); room.endTimer = setTimeout(() => hhEnd(room, 'time'), ms);
  hhEvents(room); hhBroadcast(room);
}
function hhHunt(room, why) { // polowanie zaczyna się po czasie albo po stronach; bezpieczniki pojawiają się dopiero po zebraniu wszystkich stron
  if (room.phase !== 'play') return;
  if (!room.hunt) { clearTimeout(room.huntTimer); room.hunt = true; hhEv(room, { k: 'hunt', why }); }
  if ((room.pagesIn || 0) >= HH_PAGES && !room.fusesOn) { room.fusesOn = true; room.fuses = (room.spare || HH_FUSE_SPOTS).slice(0, 3).map((p, i) => ({ id: i, p: p.slice(), holder: null, used: false })); if (why === 'pages' && room.hunt) hhEv(room, { k: 'fuseson' }); }
  hhBroadcast(room);
}
function hhLeave(conn) {
  const room = conn.hhRoom; if (!room) return; conn.hhRoom = null;
  const p = hhMember(room, conn.pid); if (!p || p.conn !== conn) return;
  p.conn = null; p.connected = false;
  if (room.held === p.id || p.id === room.ghostId) hhRelease(room);
  if (room.phase === 'lobby' || room.phase === 'end') room.players = room.players.filter(x => x !== p);
  if (room.hostId === p.id) { const c = room.players.filter(x => x.connected); const n = c.length ? c[crypto.randomInt(c.length)] : null; room.hostId = n ? n.id : null; if (n) hhEv(room, { k: 'newhost', who: n.id }); } // losowy nowy host
  if (!room.players.some(x => x.connected)) { clearTimeout(room.endTimer); clearTimeout(room.nextTimer); clearTimeout(room.evTimer); clearTimeout(room.huntTimer); hhRooms.delete(room.code); return; }
  hhCheck(room); hhBroadcast(room);
}
const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
setInterval(() => { // leżący: po 20 s nie do uratowania
  const now = Date.now();
  for (const room of hhRooms.values()) { if (room.phase !== 'play') continue; let ch = false;
    for (const p of room.players) { if (p.st === 'down' && now > p.downUntil) { p.st = 'dead'; ch = true; room.scores = room.scores || {}; room.scores[room.ghostId] = (room.scores[room.ghostId] || 0) + 3; hhEv(room, { k: 'dead', who: p.id }); }
      if (p.revAt && now - p.revAt > 900 && p.revProg) { p.revProg = 0; p.revAt = 0; ch = true; }
      if (p.healAt && now - p.healAt > 900 && p.healProg) { p.healProg = 0; p.healAt = 0; ch = true; } }
    if (ch) { hhBroadcast(room); hhCheck(room); } }
}, 400).unref();
function hhHandle(conn, msg) {
  const t = msg.t;
  if (t === 'hhhello') {
    if (conn.hhRoom || conn.room || conn.czRoom) return;
    let room;
    if (msg.create) {
      if (hhRooms.size + czRooms.size + rooms.size >= MAX_ROOMS) return err(conn, 'NIE MA WOLNYCH LOBBY');
      let code; do { code = ''; for (let i = 0; i < 4; i++) code += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]; } while (hhRooms.has(code) || rooms.has(code) || czRooms.has(code));
      room = { code, phase: 'lobby', players: [], hostId: null, ghostId: null, endAt: 0, lastActive: Date.now(), rounds: 5, roundMin: 5 }; room.inv = newInv(code); hhRooms.set(code, room); stats.roomsCreated++;
    } else {
      room = hhRooms.get(resolveCode(msg.code));
      if (!room) return err(conn, 'Nie ma takiego pokoju.');
    }
    let p = msg.pid && hhMember(room, msg.pid);
    if (p && p.secret === msg.secret) { if (p.conn && p.conn !== conn) p.conn.close(); }
    else {
      if (room.players.filter(x => x.connected).length >= HH_MAX) return err(conn, 'Pokój pełny (1 duch + 6 osób).');
      // dołączenie w trakcie meczu: ogląda do następnej rundy
      p = { id: crypto.randomBytes(6).toString('hex'), secret: crypto.randomBytes(16).toString('hex'), name: cleanName(msg.name), slot: room.players.length, st: room.phase === 'lobby' ? 'free' : 'spec', skin: hhChar(msg.skin) };
      room.players.push(p);
    }
    if (!room.hostId || !hhMember(room, room.hostId)) room.hostId = p.id;
    p.conn = conn; p.connected = true; conn.hhRoom = room; conn.pid = p.id;
    send(conn, { t: 'hhwelcome', code: room.code, inv: room.inv, pid: p.id, secret: p.secret, ice: czIce(p.id) });
    hhBroadcast(room); return;
  }
  const room = conn.hhRoom; if (!room) return;
  const me = hhMember(room, conn.pid); if (!me) return;
  const host = room.hostId === me.id, now = Date.now(), play = room.phase === 'play', isG = me.id === room.ghostId;
  const ghost = () => hhMember(room, room.ghostId);
  switch (t) {
    case 'hhghost': { if (!host || room.phase !== 'lobby') return; const g = hhMember(room, msg.id); room.ghostId = g && room.ghostId !== g.id ? g.id : null; hhBroadcast(room); break; }
    case 'hhset': if (host && room.phase === 'lobby') { if ([1, 3, 5, 7, 10].includes(msg.rounds)) room.rounds = msg.rounds; if ([2, 3, 5, 7, 10].includes(msg.roundMin)) room.roundMin = msg.roundMin; hhBroadcast(room); } break;
    case 'hhstart': {
      if (!host || room.phase !== 'lobby' || room.players.filter(p => p.connected).length < 2) return;
      room.scores = {}; room.ghostCount = {}; room.roundNo = 0; for (const p of room.players) p.selfUsed = false; const chosen = room.ghostId; room.ghostId = null;
      hhRound(room, chosen); break;
    }
    case 'hhpos': {
      if (!play || !Array.isArray(msg.p) || msg.p.length !== 3 || !msg.p.every(Number.isFinite)) return;
      if (isG) {
        if (me.inv && !msg.inv) me.revealAt = now;
        if (msg.inv && me.lastPos) me.charge = Math.min(HH_CHARGE_MS, (me.charge || 0) + Math.min(500, now - me.lastPos));
        me.up = Array.isArray(msg.u) ? msg.u : [0, 1, 0];
        const onF = me.up[1] > .9; if (onF && !me.wasFloor) me.groundSince = now; me.wasFloor = onF;
      } else if (me.st !== 'free') { if (me.st !== 'escaped') return; }
      me.lastPos = now; me.pos = msg.p; me.inv = !!msg.inv; me.hide = !!msg.hide;
      // ucieczka: wyjście przez otwarte drzwi frontowe (poza domem na południu)
      if (!isG && me.st === 'free' && room.gateOpen && msg.p[2] > 36.4 && Math.abs(msg.p[0] - 21) < 2.5 && Math.abs(msg.p[1]) < 1) {
        me.st = 'escaped'; room.scores = room.scores || {}; room.scores[me.id] = (room.scores[me.id] || 0) + 5;
        for (const b of room.fuses || []) if (b.holder === me.id) b.holder = null;
        hhEv(room, { k: 'escaped', who: me.id }); hhBroadcast(room); hhCheck(room); return;
      }
      const out = { t: 'hhpos', id: me.id, p: msg.p, u: msg.u, f: msg.f, pt: +msg.pt || 0, inv: !!msg.inv, fl: !!msg.fl, cr: !!msg.cr, sr: !!msg.sr, va: !!msg.va, gt: !!msg.gt, hl: !!msg.hl, rv: !!msg.rv, cl: msg.cl === 1 ? 1 : msg.cl === -1 ? -1 : 0, ds: !!msg.ds, hide: !!msg.hide, mv: +msg.mv || 0, ts: !!msg.ts };
      for (const q of room.players) if (q !== me && q.conn) send(q.conn, out);
      break;
    }
    case 'hhattack': { // atak ducha: pudło / zranienie / złapanie rannego (albo schowanego w szafie)
      if (!play || !isG || !me.pos || room.held || room.stunUntil > now || me.inv || now < (me.atkReady || 0)) return;
      if (!room.hunt) return send(conn, { t: 'hhev', k: 'nohunt' });
      if (now - (me.revealAt || 0) < HH_REVEAL_MS) return send(conn, { t: 'hhev', k: 'reveal' });
      if (!me.up || me.up[1] < .9) return send(conn, { t: 'hhev', k: 'noground' });
      if (now - (me.groundSince || 0) < 1500) return;
      const v = msg.id && hhMember(room, msg.id);
      if (!v || v.st !== 'free' || !v.pos || v.id === me.id || d3(v.pos, me.pos) > (v.hide ? 1.9 : 2.8)) { me.atkReady = now + HH_MISS_CD; hhEv(room, { k: 'miss', at: me.pos }); hhBroadcast(room); return; }
      if (!v.hurt && !v.hide && v.skin === 'andrzej' && !v.shieldUsed) { v.shieldUsed = true; me.atkReady = now + HH_HIT_CD; hhEv(room, { k: 'shield', who: v.id, at: v.pos }); hhBroadcast(room); return; } // Twardy kark
      if (v.hurt && !v.hide && (v.escUntil || 0) > now) { me.atkReady = now + HH_HIT_CD; hhEv(room, { k: 'shrug', who: v.id, at: v.pos }); hhBroadcast(room); return; } // po wyrwaniu się chwilę nie da się go złapać
      if (!v.hurt && !v.hide) { v.hurt = true; v.healProg = 0; me.atkReady = now + HH_HIT_CD; hhEv(room, { k: 'hit', who: v.id, at: v.pos }); hhBroadcast(room); return; }
      v.st = 'held'; v.hurt = true; room.held = v.id; room.tug = 0; room.mash = 0; room.mashKey = ''; room.killProg = 0; room.killStart = now; room.killAt = 0; me.inv = false;
      for (const b of room.bottles || []) if (b.holder === v.id) { b.holder = null; b.p = v.pos.slice(); }
      for (const b of room.fuses || []) if (b.holder === v.id) { b.holder = null; b.p = [v.pos[0], v.pos[1] + .02, v.pos[2]]; }
      hhEv(room, { k: 'grab', who: v.id }); hhBroadcast(room); break;
    }
    case 'hhpage': { // strona pamiętnika (faza 1)
      if (!play || isG || me.st !== 'free' || !me.pos || (room.pagesIn || 0) >= HH_PAGES) return; const f = (room.pages || []).find(x => x.id === msg.id); if (!f || f.got || d3(f.p, me.pos) > 2.4) return;
      f.got = true; room.pagesIn = (room.pagesIn || 0) + 1; room.scores = room.scores || {}; room.scores[me.id] = (room.scores[me.id] || 0) + 1;
      hhEv(room, { k: 'page', who: me.id, n: room.pagesIn }); if (room.pagesIn >= HH_PAGES) hhHunt(room, 'pages'); else hhBroadcast(room); break;
    }
    case 'hhslam': { // duch zatrzaskuje drzwi (blokują ocalałych 8 s)
      if (!play || !isG || !Number.isInteger(msg.i) || msg.i < 0 || msg.i >= HH_DOORS || (room.slamAt || 0) > now) return;
      room.slamAt = now + HH_SLAM_CD; hhEv(room, { k: 'slam', i: msg.i, ms: 8000 }); hhBroadcast(room); break;
    }
    case 'hhsearch': { // przeszukiwanie skrzyni: trzymanie E 2,5 s
      if (!play || isG || me.st !== 'free' || !me.pos) return; const c = (room.chests || []).find(x => x.id === msg.id); if (!c || c.open || d3(c.p, me.pos) > 2) return;
      { const gap = c.at && now - c.at < 900 ? now - c.at : 100; c.prog = Math.min(HH_SEARCH_MS, (c.prog || 0) + gap); c.at = now; } // postęp zostaje
      if (c.prog >= HH_SEARCH_MS) { c.open = true; c.prog = 0; let it = c.item;
        if (it === 'bottle') { if ((room.bottles || []).some(b => b.holder === me.id)) it = 'battery'; else { const id = 100 + c.id; room.bottles.push({ id, p: c.p.slice(), holder: me.id, gone: false, temp: true }); } }
        if (it === 'nvg' && me.nvg) it = 'battery';
        if (it === 'nvg') me.nvg = true;
        if (it === 'medkit' || it === 'battery') me.item = it;
        hhEv(room, { k: 'found', who: me.id, item: it, chest: c.id }); }
      hhBroadcast(room); break;
    }
    case 'hhuse': { // użycie przedmiotu (Q): apteczka leczy ranę, bateria ładuje latarkę
      if (!play || isG || me.st !== 'free' || !me.item) return;
      if (me.item === 'medkit') { if (!me.hurt) return send(conn, { t: 'hhev', k: 'nohurt' }); me.hurt = false; me.healProg = 0; }
      hhEv(room, { k: 'used', who: me.id, item: me.item }); me.item = null; hhBroadcast(room); break;
    }
    case 'hhblind': { // duch gasi latarkę ocalałemu na 6 s
      if (!play || !isG || (room.blindAt || 0) > now || !me.pos) return; const v = hhMember(room, msg.id); if (!v || v.st !== 'free' || !v.pos || d3(v.pos, me.pos) > 18) return;
      room.blindAt = now + HH_BLIND_CD; hhEv(room, { k: 'flashout', who: v.id, ms: 6000 }); hhBroadcast(room); break;
    }
    case 'hhtele': { // teleport ducha pod lampę
      if (!play || !isG || (room.teleAt || 0) > now || room.held || !Array.isArray(msg.to) || !msg.to.every(Number.isFinite)) return;
      room.teleAt = now + HH_TELE_CD; hhEv(room, { k: 'tele', from: me.pos, to: msg.to }); hhBroadcast(room); break;
    }
    case 'hhtrap': { // pułapka na podłodze (max 2)
      if (!play || !isG || (room.trapAt || 0) > now || !Array.isArray(msg.p) || !msg.p.every(Number.isFinite) || !room.hunt) return;
      room.trapAt = now + HH_TRAP_CD; room.traps = (room.traps || []).concat([{ id: ++room.trapSeq, p: msg.p }]).slice(-2); hhEv(room, { k: 'trapset' }); hhBroadcast(room); break;
    }
    case 'hhsprung': { // ocalały wszedł w pułapkę
      if (!play || isG || me.st !== 'free') return; const tr = (room.traps || []).find(x => x.id === msg.id); const mp = Array.isArray(msg.p) && msg.p.length === 3 && msg.p.every(Number.isFinite) && me.pos && d3(msg.p, me.pos) < 6 ? msg.p : me.pos; if (!tr || !mp || d3(tr.p, mp) > 1.5) return;
      room.traps = room.traps.filter(x => x !== tr); me.stunUntil = now + 3000; hhEv(room, { k: 'trapped', who: me.id, at: tr.p }); hhBroadcast(room); break;
    }
    case 'hhsig': { // sygnalizacja czatu głosowego (WebRTC)
      const to = hhMember(room, msg.to); if (!to || to === me || !to.conn || !msg.data || typeof msg.data !== 'object') return;
      if (JSON.stringify(msg.data).length > 20000) return; send(to.conn, { t: 'hhsig', from: me.id, data: msg.data }); break;
    }
    case 'hhmic': me.mic = !!msg.on; hhBroadcast(room); break;
    case 'hhvault': { // przeskok przez okno: głośny, duch słyszy
      if (!play || isG || me.st !== 'free' || !Array.isArray(msg.p) || !msg.p.every(Number.isFinite)) return; if (now - (me.vaultAt || 0) < 400) return; me.vaultAt = now;
      hhEv(room, { k: 'vault', who: me.id, at: msg.p.slice(0, 3) }); break;
    }
    case 'hhheal': { // opatrywanie rannego: trzymanie E (8 s, ratowniczka 4 s)
      if (!play || isG || me.st !== 'free' || !me.pos) return; const v = hhMember(room, msg.id); if (!v || v === me || v.st !== 'free' || !v.hurt || !v.pos || d3(v.pos, me.pos) > 2.2) return;
      v.healNeed = me.skin === 'medic' ? HH_HEAL_MS / 2 : HH_HEAL_MS;
      { const gap = v.healAt && now - v.healAt < 900 ? now - v.healAt : 100; v.healProg = Math.min(v.healNeed, (v.healProg || 0) + gap); v.healAt = now; } // postęp zostaje
      if (v.healProg >= v.healNeed) { v.hurt = false; v.healProg = 0; room.scores = room.scores || {}; room.scores[me.id] = (room.scores[me.id] || 0) + 1; hhEv(room, { k: 'healed', who: v.id, by: me.id }); }
      hhBroadcast(room); break;
    }
    case 'hhselfrev': { // perk ratowniczki: raz na mecz wstaje sama
      if (!play || me.st !== 'down' || me.skin !== 'medic' || me.selfUsed || now - (me.downAt || 0) < 2000) return;
      me.st = 'free'; me.selfUsed = true; me.revProg = 0; hhEv(room, { k: 'revived', who: me.id, by: me.id }); hhBroadcast(room); break;
    }
    case 'hhkill': { // przeciąganie liny: duch klika LPM (+1), ofiara A/D na przemian (−1); kto pierwszy dobije do końca
      if (!play || !isG || !room.held || room.stunUntil > now || now - (room.killAt || 0) < 60) return; room.killAt = now;
      room.tug = (room.tug || 0) + 1; if (room.tug >= HH_TUG) { const v = hhMember(room, room.held); room.held = null; room.tug = 0;
        if (v) { v.pos = msg.p && msg.p.every(Number.isFinite) ? msg.p : v.pos;
          const helpers = hhSurv(room).filter(p => p !== v && p.connected && p.st === 'free');
          if (!helpers.length && v.skin === 'medic' && !v.selfUsed) { v.selfUsed = true; v.st = 'free'; hhEv(room, { k: 'downed', who: v.id, at: v.pos }); hhEv(room, { k: 'revived', who: v.id, by: v.id, auto: true }); } // ostatnia: Adrenalina od razu
          else if (!helpers.length) { v.st = 'dead'; room.scores = room.scores || {}; room.scores[room.ghostId] = (room.scores[room.ghostId] || 0) + 3; hhEv(room, { k: 'downed', who: v.id, at: v.pos }); hhEv(room, { k: 'dead', who: v.id, last: true }); } // ostatni: nikt nie podniesie
          else { v.st = 'down'; v.downAt = now; v.downUntil = now + (v.skin === 'medic' ? 30000 : HH_DOWN_MS); hhEv(room, { k: 'downed', who: v.id, at: v.pos }); } } }
      hhBroadcast(room); hhCheck(room); break;
    }
    case 'hhmash': {
      if (!play || room.held !== me.id || (msg.k !== 'a' && msg.k !== 'd') || msg.k === room.mashKey || now - (room.mashAt || 0) < 55) return;
      room.mashKey = msg.k; room.mashAt = now; room.tug = (room.tug || 0) - (me.skin === 'gamer' ? 1.4 : 1);
      if (room.tug <= -HH_TUG) { const v = hhRelease(room); room.stunUntil = now + 2000; const g = hhMember(room, room.ghostId); if (g) g.atkReady = now + 9000; if (v) { v.escUntil = now + 15000; hhEv(room, { k: 'breakfree', who: v.id }); } }
      hhBroadcast(room); break;
    }
    case 'hhgate': { // otwieranie bramy na podwórku: trzymanie LPM (30 s, postęp zostaje)
      if (!play || isG || me.st !== 'free' || !room.exitOpen || room.gateOpen || !me.pos || d3([22.95, 0, 34.95], me.pos) > 2.2) return;
      const gap = (me.gateAt && now - me.gateAt < 1500 ? Math.min(400, now - me.gateAt) : 100) * (me.skin === 'elec' ? 2 : 1); me.gateAt = now;
      room.gateProg = Math.min(HH_GATE_MS, (room.gateProg || 0) + gap);
      if (room.gateProg >= HH_GATE_MS) { room.gateOpen = true; hhEv(room, { k: 'gateopen', who: me.id }); }
      hhBroadcast(room); break;
    }
    case 'hhdrop': { if (!play || !isG || !room.held) return; const v = hhRelease(room); if (v) { v.pos = msg.p; hhEv(room, { k: 'drop', who: v.id, at: msg.p }); } hhBroadcast(room); break; }
    case 'hhtoss': { // rzut ofiarą przez pokój
      if (!play || !isG || !room.held || !Array.isArray(msg.d) || !msg.d.every(Number.isFinite)) return;
      const v = hhRelease(room); if (!v) return; v.stunUntil = now + 6500;
      hhEv(room, { k: 'toss', who: v.id, o: msg.o, d: msg.d }); hhBroadcast(room); break;
    }
    case 'hhland': { // rzucony gracz wylądował (liczy jego przeglądarka); trafiony też ogłuszony
      if (!play || me.st !== 'free') return; me.stunUntil = now + HH_TOSS_STUN_MS; if (Array.isArray(msg.p)) me.pos = msg.p;
      const hit = msg.hit && hhMember(room, msg.hit); if (hit && hit !== me && hit.st === 'free' && hit.id !== room.ghostId) hit.stunUntil = now + HH_TOSS_STUN_MS;
      hhEv(room, { k: 'landed', who: me.id, hit: hit ? hit.id : null, at: msg.p }); hhBroadcast(room); break;
    }
    case 'hhrevive': { // podnoszenie leżącego: trzymanie E 3 s
      if (!play || isG || me.st !== 'free' || !me.pos) return; const v = hhMember(room, msg.id); if (!v || v.st !== 'down' || !v.pos) return;
      if (d3(v.pos, me.pos) > 2.2) return;
      v.revNeed = me.skin === 'medic' ? HH_REVIVE_MS / 2 : HH_REVIVE_MS;
      { const gap = v.revAt ? now - v.revAt : 0; v.revProg = gap > 900 ? 0 : Math.min(v.revNeed, (v.revProg || 0) + gap); v.revAt = now; }
      if (v.revProg >= v.revNeed) { v.st = 'free'; v.revProg = 0; v.stunUntil = 0; room.scores = room.scores || {}; room.scores[me.id] = (room.scores[me.id] || 0) + 2; hhEv(room, { k: 'revived', who: v.id, by: me.id }); }
      hhBroadcast(room); break;
    }
    case 'hhpick': { // butelka
      if (!play || isG || me.st !== 'free' || !me.pos) return;
      if ((room.bottles || []).some(b => b.holder === me.id)) return;
      const b = (room.bottles || []).find(x => x.id === msg.id); if (!b || b.gone || b.holder || d3(b.p, me.pos) > 2.4) return;
      b.holder = me.id; hhBroadcast(room); break;
    }
    case 'hhthrow': {
      const b = (room.bottles || []).find(x => x.holder === me.id); if (!b || !play) return;
      if (!Array.isArray(msg.o) || !Array.isArray(msg.d) || ![...msg.o, ...msg.d].every(Number.isFinite)) return;
      b.holder = null; b.gone = true; me.lastThrow = now; me.throwO = msg.o;
      if (b.temp) room.bottles = room.bottles.filter(x => x !== b);
      else setTimeout(() => { b.gone = false; b.p = HH_BOTTLES[b.id].slice(); if (room.phase === 'play') hhBroadcast(room); }, 25000);
      hhEv(room, { k: 'throw', by: me.id, o: msg.o, d: msg.d }); hhBroadcast(room); break;
    }
    case 'hhhit': { // butelka trafiła widocznego ducha: 3 s ogłuszenia (bez przedłużania); upuszcza ofiarę
      const g = ghost();
      if (!play || !g || !g.pos || g.inv || now - (me.lastThrow || 0) > 3500 || room.stunUntil > now) return;
      if (d3(g.pos, me.throwO) > 24) return;
      const sms = me.skin === 'runner' ? 4000 : HH_STUN_MS; room.stunUntil = now + sms; me.lastThrow = 0; room.scores = room.scores || {}; room.scores[me.id] = (room.scores[me.id] || 0) + 1;
      const v = hhRelease(room); if (v) v.pos = g.pos.slice();
      hhEv(room, { k: 'stun', by: me.id, ms: sms, at: msg.at, freed: v ? v.id : null }); hhBroadcast(room); break;
    }
    case 'hhfuse': { // podnieś bezpiecznik
      if (!play || isG || me.st !== 'free' || !me.pos) return;
      if ((room.fuses || []).filter(f => f.holder === me.id).length >= (me.skin === 'elec' ? 2 : 1)) return;
      const f = (room.fuses || []).find(x => x.id === msg.id); if (!f || f.used || f.holder || d3(f.p, me.pos) > 2.4) return;
      f.holder = me.id; hhEv(room, { k: 'fusepick', who: me.id }); hhBroadcast(room); break;
    }
    case 'hhinsert': { // włóż bezpiecznik do skrzynki przy drzwiach
      if (!play || isG || me.st !== 'free' || !me.pos) return; const f = (room.fuses || []).find(x => x.holder === me.id); if (!f) return;
      if (d3(HH_FUSEBOX, me.pos) > 2.6) return;
      f.holder = null; f.used = true; room.fusesIn = (room.fusesIn || 0) + 1; room.scores = room.scores || {}; room.scores[me.id] = (room.scores[me.id] || 0) + 1;
      if (room.fusesIn >= 3) room.exitOpen = true;
      hhEv(room, { k: room.exitOpen ? 'exitopen' : 'fusein', who: me.id, n: room.fusesIn }); hhBroadcast(room); break;
    }
    case 'hhskin': if (room.phase === 'lobby' || room.phase === 'end') { me.skin = hhChar(msg.skin); hhBroadcast(room); } break;
    case 'hhagain': if (room.phase === 'end') { for (const q of room.players) q.st = 'free'; room.phase = 'lobby'; room.ghostId = null; room.roundNo = 0; room.scores = {}; room.players = room.players.filter(p => p.connected); hhBroadcast(room); } break;
    case 'hhleave': hhLeave(conn); break;
  }
}
setInterval(() => { const now = Date.now(); for (const r of hhRooms.values()) if (!r.players.some(p => p.connected) && now - r.lastActive > 10 * 60000) hhRooms.delete(r.code); }, 60000).unref();

// ---------------------------------------------------------------- minimalny WebSocket (RFC 6455)
const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_FRAME = 64 * 1024;

class WsConn extends EventEmitter {
  constructor(socket) {
    super();
    this.socket = socket; this.buf = Buffer.alloc(0); this.frags = null;
    this.open = true; this.alive = true; this.msgTimes = [];
    socket.setNoDelay(true);
    socket.on('data', d => this._data(d));
    socket.on('close', () => this._closed());
    socket.on('error', () => this._closed());
  }
  _closed() { if (!this.open) return; this.open = false; this.emit('close'); }
  _frame(op, payload) {
    const len = payload.length;
    let head;
    if (len < 126) head = Buffer.from([0x80 | op, len]);
    else if (len < 65536) { head = Buffer.alloc(4); head[0] = 0x80 | op; head[1] = 126; head.writeUInt16BE(len, 2); }
    else { head = Buffer.alloc(10); head[0] = 0x80 | op; head[1] = 127; head.writeBigUInt64BE(BigInt(len), 2); }
    return Buffer.concat([head, payload]);
  }
  send(str) { if (this.open) this.socket.write(this._frame(1, Buffer.from(str))); }
  ping() { if (this.open) this.socket.write(this._frame(9, Buffer.alloc(0))); }
  close() {
    if (!this.open) return;
    try { this.socket.write(this._frame(8, Buffer.alloc(0))); } catch (e) {}
    this.socket.end();
    setTimeout(() => this.socket.destroy(), 1000).unref();
    this._closed();
  }
  _data(d) {
    this.buf = Buffer.concat([this.buf, d]);
    for (;;) {
      const b = this.buf;
      if (b.length < 2) return;
      const fin = (b[0] & 0x80) !== 0, op = b[0] & 0x0f, masked = (b[1] & 0x80) !== 0;
      let len = b[1] & 0x7f, off = 2;
      if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (b.length < 10) return; const big = b.readBigUInt64BE(2); if (big > BigInt(MAX_FRAME)) return this.close(); len = Number(big); off = 10; }
      if (len > MAX_FRAME) return this.close();
      const need = off + (masked ? 4 : 0) + len;
      if (b.length < need) return;
      let payload;
      if (masked) {
        const mask = b.subarray(off, off + 4);
        payload = Buffer.allocUnsafe(len);
        for (let i = 0; i < len; i++) payload[i] = b[off + 4 + i] ^ mask[i & 3];
      } else payload = Buffer.from(b.subarray(off, off + len));
      this.buf = b.subarray(need);
      if (op === 0x8) return this.close();
      if (op === 0x9) { if (this.open) this.socket.write(this._frame(0xA, payload)); continue; }
      if (op === 0xA) { this.alive = true; continue; }
      if (op === 0x1 || op === 0x0) {
        if (op === 0x1) this.frags = [payload]; else if (this.frags) this.frags.push(payload); else continue;
        if (this.frags.reduce((s, x) => s + x.length, 0) > MAX_FRAME) return this.close();
        if (fin) { const text = Buffer.concat(this.frags).toString('utf8'); this.frags = null; this._message(text); }
      }
    }
  }
  _message(text) {
    const now = Date.now();
    this.msgTimes = this.msgTimes.filter(x => now - x < 5000);
    this.msgTimes.push(now);
    if (this.msgTimes.length > RATE_LIMIT) return this.close();
    let msg;
    try { msg = JSON.parse(text); } catch (e) { return; }
    this.emit('message', msg);
  }
}

// ---------------------------------------------------------------- HTTP
const PUBLIC = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon' };

// ---------------------------------------------------------------- statystyki + panel admina
const STATS_FILE = path.join(__dirname, 'stats.json');
const ADMIN_KEY = process.env.ADMIN_KEY || '';
let stats = { visits: 0, uniqueToday: 0, day: '', roomsCreated: 0, gamesStarted: 0, peakRooms: 0, peakPlayers: 0, since: Date.now() };
try { stats = Object.assign(stats, JSON.parse(fs.readFileSync(STATS_FILE, 'utf8'))); } catch (e) { }
let seenToday = new Set();
function saveStats() { try { fs.writeFileSync(STATS_FILE, JSON.stringify(stats)); } catch (e) { } }
setInterval(saveStats, 60000).unref();
process.on('uncaughtException', e => { if (!server.listening || (e && (e.code === 'EADDRINUSE' || e.syscall === 'listen'))) { console.error(e); process.exit(1); } console.error('BŁĄD (serwer działa dalej):', e && e.stack || e); });
process.on('SIGTERM', () => { saveStats(); process.exit(0); }); process.on('SIGINT', () => { saveStats(); process.exit(0); });
function clientIp(req) { return String(req.headers['cf-connecting-ip'] || req.socket.remoteAddress || '').slice(0, 64); }
function countVisit(req) {
  const day = new Date().toISOString().slice(0, 10); if (stats.day !== day) { stats.day = day; stats.uniqueToday = 0; seenToday = new Set(); }
  stats.visits++; const h = crypto.createHash('sha256').update(clientIp(req) + day).digest('hex').slice(0, 16); if (!seenToday.has(h)) { seenToday.add(h); stats.uniqueToday++; }
}
function liveNumbers() {
  let players = 0, specs = 0, playing = 0;
  for (const r of rooms.values()) { players += r.players.filter(p => p.connected).length; specs += r.specs.filter(p => p.connected).length; if (r.phase === 'playing') playing++; }
  stats.peakRooms = Math.max(stats.peakRooms, rooms.size); stats.peakPlayers = Math.max(stats.peakPlayers, players + specs);
  for (const r of czRooms.values()) { players += r.players.filter(p => p.connected).length; if (r.phase === 'playing') playing++; }
  return { activeRooms: rooms.size + czRooms.size, playingRooms: playing, players, specs, connections: conns.size };
}
const adminFails = new Map();
function adminAuth(req) {
  const ip = clientIp(req), f = adminFails.get(ip) || { n: 0, t: 0 };
  if (f.n >= 5 && Date.now() - f.t < 15 * 60 * 1000) return 'blocked';
  const m = /^Basic (.+)$/.exec(req.headers.authorization || ''); let ok = false;
  if (m && ADMIN_KEY) { const [u, pw] = Buffer.from(m[1], 'base64').toString().split(':'); const a = Buffer.from(String(pw || '')), b = Buffer.from(ADMIN_KEY); ok = u === 'admin' && a.length === b.length && crypto.timingSafeEqual(a, b); }
  if (ok) { adminFails.delete(ip); return 'ok'; }
  if (m) adminFails.set(ip, { n: f.n + 1, t: Date.now() });
  return 'no';
}
function adminPage(res) {
  const L = liveNumbers(), up = Math.round(process.uptime() / 60), mem = Math.round(process.memoryUsage().rss / 1048576);
  const row = (k, v) => `<tr><td>${k}</td><td><b>${v}</b></td></tr>`;
  res.writeHead(200, Object.assign({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, SEC_HEADERS));
  res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="refresh" content="15"><title>Panel admina · Six Shooter Bar</title>
<style>body{font:16px system-ui;background:#0f0b14;color:#f5f5f5;padding:24px}h1{color:#ff4fd8;font-size:22px}table{border-collapse:collapse;min-width:320px}td{padding:8px 14px;border-bottom:1px solid #2a2233}td:last-child{text-align:right;color:#ffd34d}small{color:#888}</style>
<h1>Six Shooter Bar · panel admina</h1><table>
${row('Odwiedziny strony (łącznie)', stats.visits)}${row('Unikalni dziś', stats.uniqueToday)}
${row('Aktywne lobby teraz', L.activeRooms)}${row('W tym trwające gry', L.playingRooms)}${row('Lobby stworzone łącznie', stats.roomsCreated)}${row('Rozpoczęte gry łącznie', stats.gamesStarted)}
${row('Gracze online', L.players)}${row('Widzowie online', L.specs)}${row('Rekord: lobby naraz', stats.peakRooms)}${row('Rekord: osób naraz', stats.peakPlayers)}
${row('Limit lobby', MAX_ROOMS)}${row('Serwer działa od', up + ' min')}${row('Pamięć serwera', mem + ' MB')}</table>
<p><a href="/admin?force=1" style="display:inline-block;margin-top:14px;padding:12px 18px;background:#53fc18;color:#0a0a0a;border-radius:10px;font-weight:900;text-decoration:none">➕ Force lobby (poza limitem)</a></p><p><small>Liczone od ${new Date(stats.since).toLocaleString('pl-PL')}. Odświeża się co 15 s.</small></p>`);
}
const SEC_HEADERS = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()', 'X-Frame-Options': 'SAMEORIGIN' };

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/admin') {
    const a = adminAuth(req);
    if (a === 'ok' && url.searchParams.get('force') === '1') {
      const r = createRoom(); r.forced = Date.now(); r.inv = r.inv || newInv(r.code); const link = 'https://' + (req.headers.host || 'sixshooterbar.pl') + '/?i=' + r.inv;
      res.writeHead(200, Object.assign({ 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }, SEC_HEADERS));
      return res.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Lobby stworzone</title><style>body{font:16px system-ui;background:#0f0b14;color:#f5f5f5;padding:24px}h1{color:#53fc18}code{font-size:40px;color:#ffd34d;letter-spacing:6px}a{color:#ff4fd8}input{width:100%;max-width:520px;padding:10px;font-size:15px;background:#1a1222;color:#fff;border:1px solid #444;border-radius:8px}</style>
<h1>✅ Lobby stworzone (poza limitem)</h1><p>Kod: <code>${r.code}</code></p><p>Link dla streamera:</p><input readonly value="${link}" onclick="this.select()"><p>Lobby czeka 30 minut, aż ktoś do niego wejdzie.</p><p><a href="${link}" target="_blank">Otwórz lobby</a> · <a href="/admin">← panel</a> · <a href="/admin?force=1">Stwórz kolejne</a></p>`);
    }
    if (a === 'ok') return adminPage(res);
    if (a === 'blocked') { res.writeHead(429, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Za dużo prób. Spróbuj za 15 minut.'); }
    res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="admin", charset="UTF-8"', 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Brak dostępu');
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  if (url.pathname === '/api/hh-rooms') { // lista otwartych pokoi Haunted House (bez kodów — dołącza się tokenem)
    const list = [...hhRooms.values()].filter(r => r.players.some(p => p.connected)).map(r => { const h = hhMember(r, r.hostId); return { inv: r.inv, host: h ? h.name : '?', n: r.players.filter(p => p.connected).length, max: HH_MAX, phase: r.phase, round: r.roundNo || 0, rounds: r.rounds || 5 }; });
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); return res.end(JSON.stringify(list)); }
  if (url.pathname === '/health') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end('ok rooms=' + rooms.size + ' czolko=' + czRooms.size); }
  let file = url.pathname === '/' ? 'index.html' : url.pathname === '/czolko' ? 'czolko.html' : url.pathname === '/hh' ? 'haunted.html' : url.pathname.slice(1);
  const full = path.join(PUBLIC, path.normalize(file).replace(/^(\.\.[\/\\])+/, ''));
  if (!full.startsWith(PUBLIC)) { res.writeHead(403); return res.end(); }
  fs.readFile(full, (e, data) => {
    if (e) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('404'); }
    const type = TYPES[path.extname(full)] || 'application/octet-stream';
    // index.html: dopisujemy wersję do skryptów i obrazków, żeby przeglądarka zawsze brała świeże pliki po aktualizacji
    if (['index.html', 'czolko.html', 'haunted.html'].includes(path.basename(full))) {
      countVisit(req);
      let html = data.toString('utf8');
      if (path.basename(full) === 'index.html' && !url.searchParams.has('r') && !url.searchParams.has('i')) html = html
        .replace(/<meta property="og:title" content="[^"]*">/, '<meta property="og:title" content="🕹️ Six Shooter Bar – gry ze znajomymi w przeglądarce">')
        .replace(/<meta property="og:description" content="[^"]*">/, '<meta property="og:description" content="Chińczyk 3D w barze, Czółko na kamerkach i kolejne gry w drodze. Wbijaj ze znajomymi — za darmo, w przeglądarce, bez instalowania.">')
        .replace(/<meta name="description" content="[^"]*">/, '<meta name="description" content="Six Shooter Bar: gry ze znajomymi w przeglądarce — Chińczyk 3D w barze, Czółko na kamerkach i więcej. Za darmo, bez instalowania.">')
        .replace(/<meta property="og:image" content="[^"]*">/, '<meta property="og:image" content="https://sixshooterbar.pl/og-hub.jpg">');
      html = html.replace(/(src|href)="([\w.-]+\.(?:js|jpg|png))"/g, (m, attr, f) => { try { return `${attr}="${f}?v=${Math.floor(fs.statSync(path.join(PUBLIC, f)).mtimeMs)}"`; } catch (e2) { return m; } });
      data = Buffer.from(html);
    }
    const gz = /text|javascript|svg/.test(type) && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    const head = Object.assign({ 'Content-Type': type, 'Cache-Control': 'no-cache' }, SEC_HEADERS);
    if (!gz) { res.writeHead(200, head); return res.end(data); }
    zlib.gzip(data, (e2, z) => { if (e2) { res.writeHead(200, head); return res.end(data); } head['Content-Encoding'] = 'gzip'; res.writeHead(200, head); res.end(z); });
  });
});

server.on('upgrade', (req, socket) => {
  const key = req.headers['sec-websocket-key'];
  const url = new URL(req.url, 'http://x');
  if (url.pathname !== '/ws' || !key || String(req.headers.upgrade).toLowerCase() !== 'websocket') { socket.destroy(); return; }
  const accept = crypto.createHash('sha1').update(key + WS_GUID).digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  const ip = clientIp(req); if ((ipConns.get(ip) || 0) >= 16) { socket.destroy(); return; }
  const conn = new WsConn(socket); conn.ip = ip; ipConns.set(ip, (ipConns.get(ip) || 0) + 1);
  conns.add(conn);
  conn.on('message', m => { try { handle(conn, m); } catch (e) { console.error('handle error', e); } });
  conn.on('close', () => { conns.delete(conn); const n = (ipConns.get(conn.ip) || 1) - 1; if (n > 0) ipConns.set(conn.ip, n); else ipConns.delete(conn.ip); leave(conn, false); czLeave(conn, false); hhLeave(conn); });
});

const conns = new Set(), ipConns = new Map(), createTimes = new Map();
setInterval(() => { const now = Date.now(); for (const [k, v] of createTimes) if (!v.some(t => now - t < 600000)) createTimes.delete(k); }, 600000).unref();
setInterval(() => {
  for (const c of conns) { if (!c.alive) { c.close(); continue; } c.alive = false; c.ping(); }
}, 25000).unref();

server.listen(PORT, () => console.log(`Six Shooter Bar działa na porcie ${PORT}`));

module.exports = { canMove, absPos, START, SAFE };
