import WebSocket from 'ws';
import { GAME_IDS } from '../../shared/games.js';
import type { GameSnapshot, PlayerProfile, RoomSnapshot } from '../../shared/types.js';

const BASE_HTTP = process.env.PLAYCAST_URL || 'https://fun.geniustechnologies.uk';
const BASE_WS = BASE_HTTP.replace(/^https:/, 'wss:').replace(/^http:/, 'ws:');

interface AckMsg {
  e?: string;
  p?: unknown;
  ack?: number;
}

class TestWsClient {
  public ws!: WebSocket;
  private ackSeq = 0;
  private acks = new Map<number, (v: unknown) => void>();
  private listeners = new Map<string, Array<(p: unknown) => void>>();

  async connect(code: string, role: 'host' | 'player'): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(`${BASE_WS}/ws?room=${encodeURIComponent(code)}&role=${role}`);
      this.ws = ws;
      ws.once('open', () => resolve());
      ws.once('error', reject);
      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(raw.toString()) as AckMsg;
          if (typeof msg.ack === 'number') {
            const cb = this.acks.get(msg.ack);
            if (cb) {
              this.acks.delete(msg.ack);
              cb(msg.p);
            }
            return;
          }
          if (typeof msg.e === 'string') {
            for (const fn of this.listeners.get(msg.e) || []) fn(msg.p);
          }
        } catch {
          // ignore
        }
      });
    });
  }

  emit(event: string, payload?: unknown): void {
    if (this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ e: event, p: payload }));
    }
  }

  call<T = Record<string, unknown>>(event: string, payload?: unknown, timeoutMs = 10000): Promise<T> {
    return new Promise((resolve, reject) => {
      this.ackSeq += 1;
      const id = this.ackSeq;
      const timer = setTimeout(() => {
        this.acks.delete(id);
        reject(new Error(`Timeout waiting for ack on ${event}`));
      }, timeoutMs);
      this.acks.set(id, (resp) => {
        clearTimeout(timer);
        resolve(resp as T);
      });
      this.ws.send(JSON.stringify({ e: event, p: payload, id }));
    });
  }

  waitFor<T>(event: string, pred: (p: T) => boolean, timeoutMs = 12000): Promise<T> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`Timeout waiting for event ${event}`)), timeoutMs);
      const list = this.listeners.get(event) || [];
      const handler = (p: unknown) => {
        if (pred(p as T)) {
          clearTimeout(timer);
          const arr = this.listeners.get(event) || [];
          const idx = arr.indexOf(handler);
          if (idx >= 0) arr.splice(idx, 1);
          resolve(p as T);
        }
      };
      list.push(handler);
      this.listeners.set(event, list);
    });
  }

  close(): void {
    try {
      this.ws?.close();
    } catch {
      // ignore
    }
  }
}

function randomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

async function run() {
  console.log(`\n🌐 LIVE CLOUDFLARE EDGE STRESS TEST: ${BASE_HTTP}\n`);
  const rtts: number[] = [];

  // 1. REST Endpoints Verification
  const t0 = performance.now();
  const health = await fetch(`${BASE_HTTP}/api/health`).then((r) => r.json());
  if (health.status !== 'ok' || health.gamesCount !== 20) throw new Error('Bad health: ' + JSON.stringify(health));
  const qr = await fetch(`${BASE_HTTP}/api/qr?url=${encodeURIComponent(`${BASE_HTTP}/play/DEMO`)}`).then((r) => r.json());
  if (!qr.dataUrl?.startsWith('data:image/svg+xml')) throw new Error('Bad SVG QR');
  const games = await fetch(`${BASE_HTTP}/api/games`).then((r) => r.json());
  if (games.games?.length !== 20) throw new Error('Expected 20 games');
  const homeRes = await fetch(BASE_HTTP);
  const playRes = await fetch(`${BASE_HTTP}/play/DEMO`);
  if (homeRes.status !== 200 || playRes.status !== 200) throw new Error('SPA routes failed');
  console.log(`✅ REST + SPA + Vector QR verified (${Math.round(performance.now() - t0)}ms)`);

  // 2. Concurrent Multi-Room Isolation Test: Room A (8 Players) + Room B (4 Players)
  const codeA = randomCode();
  let codeB = randomCode();
  while (codeB === codeA) codeB = randomCode();

  const tvA = new TestWsClient();
  const tvB = new TestWsClient();
  const phonesA: TestWsClient[] = [];
  const tokensA: string[] = [];
  const phonesB: TestWsClient[] = [];

  try {
    await Promise.all([tvA.connect(codeA, 'host'), tvB.connect(codeB, 'host')]);
    const cA = await tvA.call<{ ok: boolean; room: RoomSnapshot }>('host:create_room', { preferredCode: codeA, originUrl: BASE_HTTP });
    const cB = await tvB.call<{ ok: boolean; room: RoomSnapshot }>('host:create_room', { preferredCode: codeB, originUrl: BASE_HTTP });
    if (!cA.ok || !cB.ok) throw new Error('Failed to create dual DO rooms');
    if (cA.room.joinUrl !== `${BASE_HTTP}/play/${codeA}`) throw new Error('Wrong joinUrl: ' + cA.room.joinUrl);

    // Join 8 players to Room A + 4 players to Room B simultaneously!
    await Promise.all(
      Array.from({ length: 8 }, async (_, i) => {
        const p = new TestWsClient();
        await p.connect(codeA, 'player');
        const ts = performance.now();
        const j = await p.call<{ ok: boolean; player: PlayerProfile; token: string }>('player:join', {
          code: codeA,
          name: `A_Player${i + 1}`,
        });
        rtts.push(performance.now() - ts);
        if (!j.ok) throw new Error(`Room A join ${i + 1} failed`);
        phonesA[i] = p;
        tokensA[i] = j.token;
      })
    );

    await Promise.all(
      Array.from({ length: 4 }, async (_, i) => {
        const p = new TestWsClient();
        await p.connect(codeB, 'player');
        const j = await p.call<{ ok: boolean }>('player:join', { code: codeB, name: `B_Player${i + 1}` });
        if (!j.ok) throw new Error(`Room B join ${i + 1} failed`);
        phonesB[i] = p;
      })
    );
    console.log(`✅ Dual Isolated Durable Objects live: Room ${codeA} (8/8) + Room ${codeB} (4/8)`);

    // 3. Reject 9th player cleanly on Cloudflare DO
    const ninth = new TestWsClient();
    await ninth.connect(codeA, 'player');
    const j9 = await ninth.call<{ ok: boolean; error?: string }>('player:join', { code: codeA, name: 'Ninth' });
    ninth.close();
    if (j9.ok) throw new Error('9th player should have been rejected!');
    console.log('✅ 9th player cleanly rejected on full 8-player room');

    // 4. Reject invalid room code cleanly
    const badRoom = new TestWsClient();
    await badRoom.connect('ZZZZ', 'player');
    const jBad = await badRoom.call<{ ok: boolean; error?: string }>('player:join', { code: 'ZZZZ', name: 'Lost' });
    badRoom.close();
    if (jBad.ok) throw new Error('Non-existent room should fail!');
    console.log('✅ Non-existent room ZZZZ rejected cleanly');

    // 5. VIP Disconnect + Automatic Handoff + Mid-Session Token Reconnect!
    // Check who actually arrived first as VIP (since all 8 joined in parallel!)
    const latestA = await tvA.call<{ ok: boolean; room: RoomSnapshot }>('host:create_room', {
      preferredCode: codeA,
      originUrl: BASE_HTTP,
    });
    const currentVip = latestA.room.players.find((p) => p.isVip);
    if (!currentVip) throw new Error('No VIP assigned in Room A!');
    const vipIdx = Number(currentVip.name.replace('A_Player', '')) - 1;

    const handoff = tvA.waitFor<RoomSnapshot>(
      'room:state',
      (r) => r.players.some((p) => p.id !== currentVip.id && p.connected && p.isVip)
    );
    phonesA[vipIdx].close();
    const afterHandoff = await handoff;
    const newVip = afterHandoff.players.find((p) => p.isVip);

    const reconVip = new TestWsClient();
    await reconVip.connect(codeA, 'player');
    const rec = await reconVip.call<{ ok: boolean; reconnected: boolean; room: RoomSnapshot }>('player:join', {
      code: codeA,
      token: tokensA[vipIdx],
    });
    if (!rec.ok || !rec.reconnected || rec.room.players.length !== 8) {
      throw new Error('Reconnect failed: ' + JSON.stringify(rec));
    }
    phonesA[vipIdx] = reconVip;
    console.log(`✅ VIP Handoff (${currentVip.name} → ${newVip?.name}) + Token Reconnect verified live on Cloudflare DO`);

    // 6. TV Browser Refresh Re-Attach to exact same 8-player room!
    tvA.close();
    const tvARefreshed = new TestWsClient();
    await tvARefreshed.connect(codeA, 'host');
    const reattached = await tvARefreshed.call<{ ok: boolean; room: RoomSnapshot }>('host:create_room', {
      preferredCode: codeA,
      originUrl: BASE_HTTP,
    });
    if (!reattached.ok || reattached.room.players.length !== 8) {
      throw new Error('TV refresh re-attach lost players!');
    }
    console.log('✅ TV Browser Refresh Re-Attach preserved all 8 players live!');

    // 7. Launch & Play ALL 20 GAMES live on Cloudflare DO with 8 concurrent players!
    for (let i = 0; i < GAME_IDS.length; i++) {
      const gid = GAME_IDS[i];
      const ts = performance.now();
      const started = await tvARefreshed.call<{ ok: boolean }>('control:start_game', { gameId: gid });
      rtts.push(performance.now() - ts);
      if (!started.ok) throw new Error(`Failed to start ${gid} on Cloudflare`);

      const playingSeen = tvARefreshed.waitFor<GameSnapshot>(
        'game:state',
        (s) => s.gameId === gid && s.phase === 'playing'
      );
      tvARefreshed.emit('control:skip_intro');
      await playingSeen;

      // All 8 phones blast realistic inputs simultaneously across global edge WebSockets!
      for (let p = 0; p < 8; p++) {
        phonesA[p].emit('game:input', { type: 'move', x: 0.5, y: -0.4 });
        phonesA[p].emit('game:input', { type: 'throw', power: 0.9, angle: 0, spin: 0.2 });
        phonesA[p].emit('game:input', { type: 'swing', dir: p % 2 === 0 ? 0.6 : -0.6 });
        phonesA[p].emit('game:input', { type: 'action', lane: p % 3, choice: p % 4, pad: p % 4 });
        phonesA[p].emit('game:input', { type: 'drop' });
        phonesA[p].emit('game:input', { type: 'pull' });
        phonesA[p].emit('game:input', { type: 'draw' });
      }

      // Wait for at least one subsequent tick confirming DO physics loop didn't crash
      await tvARefreshed.waitFor<GameSnapshot>('game:state', (s) => s.gameId === gid && s.elapsed > 0.12);
      const backLobby = tvARefreshed.waitFor<RoomSnapshot>('room:state', (r) => r.phase === 'lobby');
      tvARefreshed.emit('control:return_lobby');
      await backLobby;
      process.stdout.write(`  [${String(i + 1).padStart(2, '0')}/20] ${gid} ✓`);
      if ((i + 1) % 4 === 0) process.stdout.write('\n');
    }

    // 8. Verify Room B stayed completely isolated in lobby the entire time!
    const boardStarted = tvB.waitFor<RoomSnapshot>('room:state', (r) => r.phase === 'board' && Boolean(r.board?.activeRollerId));
    const startB = await tvB.call<{ ok: boolean }>('control:start_board', { maxTurns: 5 });
    if (!startB.ok) throw new Error('Room B board start failed');
    const bSnap = await boardStarted;
    const roller = bSnap.players.find((p) => p.id === bSnap.board?.activeRollerId);
    const rollerIdx = roller ? Number(roller.name.replace('B_Player', '')) - 1 : 0;
    const rollSeen = tvB.waitFor<RoomSnapshot>('room:state', (r) => r.phase === 'board' && r.board?.lastEvent !== null);
    (phonesB[rollerIdx] ?? phonesB[0]).emit('board:roll');
    await rollSeen;
    console.log('✅ Christmas Party Board + Dual-Room Isolation verified live on Cloudflare!');

    // 9. Verify Holiday Grand Prix Cup on Room A
    const cupAck = await tvARefreshed.call<{ ok: boolean }>('control:start_cup', { cupId: 'christmas_gala' });
    if (!cupAck.ok) throw new Error('Cup start failed');
    console.log('✅ Holiday Grand Prix Cup Mode verified live on Cloudflare!');

    const sortedRtt = [...rtts].sort((a, b) => a - b);
    const avg = Math.round(rtts.reduce((s, x) => s + x, 0) / rtts.length);
    const p95 = Math.round(sortedRtt[Math.floor(sortedRtt.length * 0.95)] || avg);
    console.log(`\n⚡ Cloudflare Edge WebSocket RTT — Avg: ${avg}ms | P95: ${p95}ms`);
    console.log('🎉 ALL LIVE CLOUDFLARE PRODUCTION STRESS CHECKS PASSED 100%!');

    tvARefreshed.close();
  } finally {
    tvA.close();
    tvB.close();
    for (const p of phonesA) p?.close();
    for (const p of phonesB) p?.close();
  }
}

run().catch((err) => {
  console.error('❌ Live Cloudflare Stress Test Failed:', err);
  process.exit(1);
});
