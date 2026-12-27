import express from 'express';
import { createServer as createHttpServer } from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import { CH } from './src/game/constants';
import { CombatSim, emptyInput } from './src/game/sim';
import type { ArenaId, CharId, InputKey, InputState, RoomView } from './src/game/types';

interface ConnectedPlayer {
  slot: 0 | 1;
  name: string;
  ws: WebSocket;
  ready: boolean;
  char: CharId | null;
  inp: InputState;
}

interface RoomState {
  id: string;
  isPublic: boolean;
  arena: ArenaId;
  status: 'lobby' | 'playing' | 'ended';
  players: [ConnectedPlayer | null, ConnectedPlayer | null];
  sim: CombatSim | null;
  tickTimer: ReturnType<typeof setInterval> | null;
  rematchVotes: [boolean, boolean];
  lastResult: {
    winnerSlot: 0 | 1 | -1;
    wins: [number, number];
    chars: [CharId, CharId];
  } | null;
}

const INPUT_KEYS: InputKey[] = ['l', 'r', 'u', 'b', 'p', 'k', 's', 'x'];
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const rooms = new Map<string, RoomState>();
const socketMeta = new Map<WebSocket, { roomId: string; slot: 0 | 1 }>();

function makeRoomCode(): string {
  for (let attempt = 0; attempt < 20; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]!;
    }
    if (!rooms.has(code)) return code;
  }
  return `R${Math.floor(100 + Math.random() * 900)}`;
}

function sanitizeName(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim().slice(0, 18);
  return trimmed || fallback;
}

function sanitizeArena(raw: unknown): ArenaId {
  return raw === 'shrine' ? 'shrine' : 'rooftop';
}

function sanitizeInput(raw: unknown): InputState {
  const out = emptyInput();
  if (!raw || typeof raw !== 'object') return out;
  const rec = raw as Record<string, unknown>;
  for (const k of INPUT_KEYS) {
    out[k] = rec[k] ? 1 : 0;
  }
  return out;
}

function pickRandomDistinctChars(): [CharId, CharId] {
  const ids = CH.map((c) => c.id);
  const first = ids[Math.floor(Math.random() * ids.length)]!;
  const rest = ids.filter((id) => id !== first);
  const second = rest[Math.floor(Math.random() * rest.length)] ?? (((first + 1) % CH.length) as CharId);
  return [first, second];
}

function toRoomView(room: RoomState): RoomView {
  return {
    id: room.id,
    isPublic: room.isPublic,
    arena: room.arena,
    status: room.status,
    players: [
      room.players[0]
        ? {
            slot: 0,
            name: room.players[0].name,
            connected: room.players[0].ws.readyState === WebSocket.OPEN,
            ready: room.players[0].ready,
            char: room.players[0].char,
          }
        : null,
      room.players[1]
        ? {
            slot: 1,
            name: room.players[1].name,
            connected: room.players[1].ws.readyState === WebSocket.OPEN,
            ready: room.players[1].ready,
            char: room.players[1].char,
          }
        : null,
    ],
    lastResult: room.lastResult,
  };
}

function sendJson(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(room: RoomState, payload: unknown) {
  for (const p of room.players) {
    if (p) sendJson(p.ws, payload);
  }
}

function stopRoomMatch(room: RoomState) {
  if (room.tickTimer) {
    clearInterval(room.tickTimer);
    room.tickTimer = null;
  }
  room.sim = null;
}

function startRoomMatch(room: RoomState) {
  const p0 = room.players[0];
  const p1 = room.players[1];
  if (!p0 || !p1) return;

  stopRoomMatch(room);
  const chars = pickRandomDistinctChars();
  p0.char = chars[0];
  p1.char = chars[1];
  p0.inp = emptyInput();
  p1.inp = emptyInput();
  room.rematchVotes = [false, false];
  room.lastResult = null;
  room.status = 'playing';

  let finished = false;
  const sim = new CombatSim(
    {
      onMatchEndOnline: (winnerSlot, wins) => {
        finished = true;
        stopRoomMatch(room);
        room.status = 'ended';
        room.lastResult = { winnerSlot, wins, chars };
        p0.ready = false;
        p1.ready = false;
        broadcastRoom(room, {
          type: 'match:end',
          room: toRoomView(room),
          winnerSlot,
          wins,
          chars,
        });
      },
    },
    true,
  );

  sim.arena = room.arena;
  sim.startMatch('online', {
    chars,
    names: [p0.name, p1.name],
  });
  room.sim = sim;

  broadcastRoom(room, {
    type: 'match:start',
    chars,
    arena: room.arena,
    snapshot: sim.exportSnapshot(),
  });

  room.tickTimer = setInterval(() => {
    if (!room.sim || finished) {
      stopRoomMatch(room);
      return;
    }
    const cur0 = room.players[0];
    const cur1 = room.players[1];
    if (!cur0 || !cur1) {
      stopRoomMatch(room);
      return;
    }

    sim.step((a, b) => {
      a.inp = { ...cur0.inp };
      b.inp = { ...cur1.inp };
    });

    if (finished) return;

    const events = sim.flushEvents();
    const hasEvents =
      events.sfx.length > 0 ||
      events.voices.length > 0 ||
      events.sp.length > 0 ||
      events.ghosts.length > 0 ||
      events.portals.length > 0 ||
      events.shat !== null;

    if (sim.F % 2 === 0 || hasEvents || sim.G !== 'fight') {
      broadcastRoom(room, {
        type: 'match:state',
        snapshot: sim.exportSnapshot(),
        events: hasEvents ? events : undefined,
      });
    }
  }, 1000 / 60);
}

function detachPlayer(ws: WebSocket, reasonNotice?: string) {
  const meta = socketMeta.get(ws);
  if (!meta) return;
  socketMeta.delete(ws);

  const room = rooms.get(meta.roomId);
  if (!room) return;

  const leaving = room.players[meta.slot];
  if (!leaving || leaving.ws !== ws) return;

  const wasPlaying = room.status === 'playing' || room.sim !== null;
  stopRoomMatch(room);

  room.players[meta.slot] = null;
  if (meta.slot === 0 && room.players[1]) {
    // Promote guest to host slot 0 so remaining player controls the lobby
    const promoted = room.players[1];
    promoted.slot = 0;
    promoted.ready = false;
    room.players[0] = promoted;
    room.players[1] = null;
    socketMeta.set(promoted.ws, { roomId: room.id, slot: 0 });
  }

  const remaining = room.players[0] || room.players[1];
  if (!remaining) {
    rooms.delete(room.id);
    return;
  }

  remaining.ready = false;
  remaining.char = null;
  room.status = 'lobby';
  room.rematchVotes = [false, false];
  room.lastResult = null;

  sendJson(remaining.ws, {
    type: 'room:joined',
    slot: remaining.slot,
    room: toRoomView(room),
  });
  sendJson(remaining.ws, {
    type: 'room:notice',
    message: reasonNotice ?? (wasPlaying ? 'غادر الخصم أثناء القتال وتمت العودة للغرفة.' : 'غادر الخصم الغرفة.'),
  });
}

async function bootstrap() {
  const app = express();
  const httpServer = createHttpServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws' });

  wss.on('connection', (ws) => {
    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }

      const type = msg.type;

      if (type === 'room:create') {
        detachPlayer(ws);
        const roomId = makeRoomCode();
        const player: ConnectedPlayer = {
          slot: 0,
          name: sanitizeName(msg.name, 'اللاعب 1'),
          ws,
          ready: false,
          char: null,
          inp: emptyInput(),
        };
        const room: RoomState = {
          id: roomId,
          isPublic: Boolean(msg.isPublic),
          arena: sanitizeArena(msg.arena),
          status: 'lobby',
          players: [player, null],
          sim: null,
          tickTimer: null,
          rematchVotes: [false, false],
          lastResult: null,
        };
        rooms.set(roomId, room);
        socketMeta.set(ws, { roomId, slot: 0 });
        sendJson(ws, { type: 'room:joined', slot: 0, room: toRoomView(room) });
        return;
      }

      if (type === 'room:quick') {
        detachPlayer(ws);
        let openRoom: RoomState | undefined;
        for (const r of rooms.values()) {
          if (r.isPublic && r.status === 'lobby' && r.players[0] && !r.players[1]) {
            openRoom = r;
            break;
          }
        }
        if (openRoom) {
          const guest: ConnectedPlayer = {
            slot: 1,
            name: sanitizeName(msg.name, 'اللاعب 2'),
            ws,
            ready: false,
            char: null,
            inp: emptyInput(),
          };
          openRoom.players[1] = guest;
          socketMeta.set(ws, { roomId: openRoom.id, slot: 1 });
          sendJson(ws, { type: 'room:joined', slot: 1, room: toRoomView(openRoom) });
          if (openRoom.players[0]) {
            sendJson(openRoom.players[0].ws, { type: 'room:update', room: toRoomView(openRoom) });
            sendJson(openRoom.players[0].ws, { type: 'room:notice', message: `انضم ${guest.name} إلى الغرفة!` });
          }
          return;
        }

        const roomId = makeRoomCode();
        const host: ConnectedPlayer = {
          slot: 0,
          name: sanitizeName(msg.name, 'مقاتل'),
          ws,
          ready: false,
          char: null,
          inp: emptyInput(),
        };
        const room: RoomState = {
          id: roomId,
          isPublic: true,
          arena: sanitizeArena(msg.arena),
          status: 'lobby',
          players: [host, null],
          sim: null,
          tickTimer: null,
          rematchVotes: [false, false],
          lastResult: null,
        };
        rooms.set(roomId, room);
        socketMeta.set(ws, { roomId, slot: 0 });
        sendJson(ws, { type: 'room:joined', slot: 0, room: toRoomView(room) });
        sendJson(ws, { type: 'room:notice', message: 'تم فتح غرفة عامة، بانتظار خصم أو شارك الرمز.' });
        return;
      }

      if (type === 'room:join') {
        const roomId = typeof msg.roomId === 'string' ? msg.roomId.trim().toUpperCase() : '';
        const room = rooms.get(roomId);
        if (!room) {
          sendJson(ws, { type: 'room:error', message: 'لم يتم العثور على غرفة بهذا الرمز.' });
          return;
        }
        if (room.players[0] && room.players[1]) {
          sendJson(ws, { type: 'room:error', message: 'الغرفة ممتلئة بالفعل.' });
          return;
        }
        if (room.status === 'playing') {
          sendJson(ws, { type: 'room:error', message: 'القتال جارٍ حالياً في هذه الغرفة.' });
          return;
        }

        detachPlayer(ws);
        const slot: 0 | 1 = room.players[0] ? 1 : 0;
        const player: ConnectedPlayer = {
          slot,
          name: sanitizeName(msg.name, slot === 0 ? 'اللاعب 1' : 'اللاعب 2'),
          ws,
          ready: false,
          char: null,
          inp: emptyInput(),
        };
        room.players[slot] = player;
        socketMeta.set(ws, { roomId: room.id, slot });
        sendJson(ws, { type: 'room:joined', slot, room: toRoomView(room) });
        const other = room.players[slot === 0 ? 1 : 0];
        if (other) {
          sendJson(other.ws, { type: 'room:update', room: toRoomView(room) });
          sendJson(other.ws, { type: 'room:notice', message: `انضم ${player.name} إلى الغرفة.` });
        }
        return;
      }

      const meta = socketMeta.get(ws);
      if (!meta) return;
      const room = rooms.get(meta.roomId);
      if (!room) return;
      const player = room.players[meta.slot];
      if (!player) return;

      if (type === 'room:leave') {
        detachPlayer(ws);
        return;
      }

      if (type === 'room:arena') {
        if (meta.slot !== 0 || room.status === 'playing') return;
        room.arena = sanitizeArena(msg.arena);
        broadcastRoom(room, { type: 'room:update', room: toRoomView(room) });
        return;
      }

      if (type === 'room:ready') {
        if (room.status === 'playing') return;
        player.ready = Boolean(msg.ready);
        broadcastRoom(room, { type: 'room:update', room: toRoomView(room) });
        return;
      }

      if (type === 'room:start') {
        if (meta.slot !== 0) return;
        if (!room.players[0] || !room.players[1]) {
          sendJson(ws, { type: 'room:error', message: 'يجب وجود لاعبين اثنين لبدء القتال.' });
          return;
        }
        startRoomMatch(room);
        return;
      }

      if (type === 'room:rematch') {
        if (!room.players[0] || !room.players[1]) return;
        room.rematchVotes[meta.slot] = true;
        if (room.rematchVotes[0] && room.rematchVotes[1]) {
          startRoomMatch(room);
        } else {
          const other = room.players[meta.slot === 0 ? 1 : 0];
          if (other) {
            sendJson(other.ws, { type: 'room:notice', message: `${player.name} يطلب قتالاً جديداً!` });
          }
        }
        return;
      }

      if (type === 'room:input') {
        player.inp = sanitizeInput(msg.inp);
      }
    });

    ws.on('close', () => {
      detachPlayer(ws);
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Nightfight server listening on port ${port}`);
  });
}

bootstrap();
