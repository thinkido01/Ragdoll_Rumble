// Ragdoll Rumble server: serves the game, matches players and relays their messages.
// The first player in a room (slot 0) runs the match in their browser.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 3000;
const MAX = 4;          // players per match
const PAGE = path.join(__dirname, 'public', 'index.html');

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  fs.createReadStream(PAGE).pipe(res);
});
const wss = new WebSocketServer({ server, maxPayload: 128 * 1024 });
const rooms = new Map();

const send = (p, m) => p.readyState === 1 && p.send(JSON.stringify(m));
const cleanName = s => String(s || '').replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 12) || 'Player';
const cleanOutfit = o => Object.fromEntries(['skin', 'hair', 'specs', 'top', 'bottom', 'shoes']
  .map(k => [k, Number.isInteger(o?.[k]) && o[k] >= 0 && o[k] < (k === 'specs' ? 3 : 4) ? o[k] : 0]));
const newCode = () => {
  let c;
  do c = Array.from({ length: 5 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.random() * 31 | 0]).join('');
  while (rooms.has(c));
  return c;
};

function lobbyUpdate(room) {
  const players = room.players.map(p => ({ name: p.name, ready: p.ready }));
  const readyCount = players.filter(p => p.ready).length;
  room.players.forEach((p, i) => send(p, {
    t: 'room', code: room.open ? '' : room.code, host: i === 0, slot: i, ready: p.ready, quick: room.open,
    names: room.players.map(q => q.name), players, readyCount,
    countdown: room.countdown, arena: room.arena,
  }));
}

function refreshRoom(room) {
  const allReady = room.players.length >= 2 && room.players.every(p => p.ready);
  if (!allReady) {
    clearInterval(room.timer);
    room.timer = null;
    room.countdown = null;
    lobbyUpdate(room);
    return;
  }
  if (room.timer) {
    lobbyUpdate(room);
    return;
  }
  room.countdown = 20;
  lobbyUpdate(room);
  room.timer = setInterval(() => {
    room.countdown--;
    if (room.countdown <= 0) {
      clearInterval(room.timer);
      room.timer = null;
      start(room, room.arena ?? (Math.random() * 6 | 0));
    } else lobbyUpdate(room);
  }, 1000);
}

function start(room, arena) {
  if (room.started || room.players.length < 2) return;
  clearInterval(room.timer);
  room.started = true;
  const players = room.players.map(p => ({ name: p.name, outfit: p.outfit }));
  room.players.forEach((p, slot) => { p.slot = slot; send(p, { t: 'start', arena, slot, players }); });
}

function join(p, room) {
  p.room = room;
  p.ready = false;
  room.players.push(p);
  refreshRoom(room);
}

function makeRoom(open, arena = null) {
  const room = { code: newCode(), open, players: [], started: false, timer: null, countdown: null, arena };
  rooms.set(room.code, room);
  return room;
}

function leave(p) {
  const room = p.room;
  if (!room) return;
  p.room = null;
  const i = room.players.indexOf(p);
  if (i === 0) {                       // the host left: close the room
    clearInterval(room.timer);
    rooms.delete(room.code);
    room.players.slice(1).forEach(q => { q.room = null; send(q, { t: 'closed' }); });
    return;
  }
  if (room.started) send(room.players[0], { t: 'left', slot: p.slot });
  else {
    room.players.splice(i, 1);
    refreshRoom(room);
  }
}

wss.on('connection', p => {
  p.alive = true;
  p.on('pong', () => (p.alive = true));
  p.on('error', () => {});
  p.on('close', () => leave(p));
  p.on('message', data => {
    let m;
    try { m = JSON.parse(data); } catch { return; }
    if (!m || typeof m !== 'object') return;
    const room = p.room;
    if (!room) {
      p.name = cleanName(m.name);
      p.outfit = cleanOutfit(m.outfit);
      if (m.t === 'quick') {
        if (!Number.isInteger(m.arena) || m.arena < 0 || m.arena >= 6) {
          send(p, { t: 'error', text: 'Choose a map before searching.' });
          return;
        }
        const room = [...rooms.values()].find(r => r.open && !r.started && !r.timer && r.arena === m.arena && r.players.length < MAX);
        join(p, room || makeRoom(true, m.arena));
      }
      if (m.t === 'create') join(p, makeRoom(false));
      if (m.t === 'join') {
        const r = rooms.get(String(m.code).toUpperCase());
        if (r && !r.started && r.players.length < MAX) join(p, r);
        else send(p, { t: 'error', text: 'That room is full, already playing or does not exist.' });
      }
      return;
    }
    const host = room.players[0] === p;
    if (m.t === 'ready' && !room.started && typeof m.ready === 'boolean') {
      p.ready = m.ready;
      refreshRoom(room);
    }
    if (m.t === 'arena' && host && !room.started && Number.isInteger(m.arena) && m.arena >= 0 && m.arena < 6) {
      room.arena = m.arena;
      lobbyUpdate(room);
    }
    if (m.t === 'in' && !host && room.started) send(room.players[0], { ...m, slot: p.slot });
    if ((m.t === 's' || m.t === 'end') && host) room.players.slice(1).forEach(q => {
      // a slow connection skips position updates instead of queueing them and falling further behind
      if (q.room === room && (m.t === 'end' || q.bufferedAmount < 64 * 1024)) send(q, m);
    });
  });
});

// drop connections that stopped answering
setInterval(() => wss.clients.forEach(p => {
  if (!p.alive) return p.terminate();
  p.alive = false;
  p.ping();
}), 15000);

server.listen(PORT, () => console.log(`Ragdoll Rumble is running: http://localhost:${PORT}`));
