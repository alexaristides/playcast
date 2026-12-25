import { describe, expect, it } from 'vitest';
import { AVATAR_OPTIONS, HAT_OPTIONS, PLAYER_COLORS } from '../../shared/avatars.js';
import { GAME_IDS, GAME_MAP, GAMES } from '../../shared/games.js';
import { nearestTrackS, trackPointAt } from '../../shared/kartTrack.js';
import type { GameId, PlayerInputPacket, PlayerProfile } from '../../shared/types.js';
import { createGame } from '../../server/engine/GameRegistry.js';

function makePlayers(count: number, allBots = false): PlayerProfile[] {
  return Array.from({ length: count }, (_, i) => {
    const col = PLAYER_COLORS[i % PLAYER_COLORS.length];
    return {
      id: `p_${i + 1}`,
      name: `Player ${i + 1}`,
      avatarId: AVATAR_OPTIONS[i % AVATAR_OPTIONS.length].id,
      hatId: HAT_OPTIONS[i % HAT_OPTIONS.length].id,
      color: col.hex,
      colorLight: col.light,
      colorDark: col.dark,
      connected: true,
      isVip: i === 0,
      isBot: allBots ? true : i >= 2, // Mix of real human inputs + bots!
      ready: true,
      sessionScore: 0,
      wins: 0,
      joinedAt: 1000 + i,
    };
  });
}

function realisticInputForGame(gameId: GameId, state: Record<string, unknown>, playerId: string, step: number): PlayerInputPacket | null {
  switch (gameId) {
    case 'bowling':
      if (step % 15 === 2) return { type: 'aim', x: 0.04, spin: 0.1 };
      if (step % 15 === 5) return { type: 'throw', power: 0.9, angle: 0.0, spin: 0.05 };
      return null;
    case 'tennis': {
      const ball = state.ball as { targetPlayerId?: string; inWindow?: boolean } | undefined;
      if (ball?.targetPlayerId === playerId && ball?.inWindow) {
        return { type: 'swing', dir: step % 2 === 0 ? -0.6 : 0.6 };
      }
      return null;
    }
    case 'archery': {
      const target = (state.target as { x: number; y: number }) || { x: 0, y: 0 };
      const wind = (state.wind as { x: number; y: number }) || { x: 0, y: 0 };
      if (step % 12 === 4) {
        return { type: 'shoot', x: target.x - wind.x * 0.85, y: target.y - wind.y, tension: 0.95 };
      }
      return { type: 'aim', x: target.x, y: target.y };
    }
    case 'golf': {
      if (step % 18 === 6) return { type: 'shoot', angle: 0, power: 0.72 };
      return { type: 'aim', angle: 0, power: 0.72 };
    }
    case 'homerun': {
      if (state.inZone) return { type: 'swing' };
      return null;
    }
    case 'floorlava': {
      const grid = (state.grid as string[]) || [];
      const safeId = (state.safeColor as { id?: string } | undefined)?.id;
      const flPlayers = (state.players as Array<{ playerId: string; x: number; y: number }>) || [];
      const me = flPlayers.find((p) => p.playerId === playerId);
      const safeIdx = safeId ? grid.indexOf(safeId) : -1;
      if (me && safeIdx >= 0) {
        const tx = 0.14 + ((safeIdx % 4) + 0.5) * 0.18;
        const ty = 0.16 + (Math.floor(safeIdx / 4) + 0.5) * 0.18;
        const dx = tx - me.x;
        const dy = ty - me.y;
        const len = Math.max(0.01, Math.hypot(dx, dy));
        if (len > 0.03) return { type: 'move', x: dx / len, y: dy / len };
      }
      return step % 12 === 0 ? { type: 'action' } : { type: 'move', x: 0, y: 0 };
    }
    case 'bumper':
    case 'coinrush':
    case 'hotpotato':
    case 'snowball':
      if (step % 10 === 0) return { type: 'action' };
      return { type: 'move', x: Math.cos(step * 0.25), y: Math.sin(step * 0.25) };
    case 'tugofwar':
      if (state.goldenWindow || step % 7 === 0) return { type: 'pull' };
      return null;
    case 'fishing': {
      const anglers = (state.anglers as Array<{ playerId: string; state: string; tension: number }>) || [];
      const me = anglers.find((a) => a.playerId === playerId);
      if (!me) return null;
      if (me.state === 'idle' || me.state === 'bite') return { type: 'action' };
      if (me.state === 'reeling' && me.tension < 70) return { type: 'action' };
      return null;
    }
    case 'rhythm': {
      const notes = (state.notes as Array<{ lane: number; y: number }>) || [];
      const near = notes.find((n) => Math.abs(n.y - 0.84) < 0.08);
      if (near) return { type: 'lane', lane: near.lane };
      return null;
    }
    case 'reflex':
      if (state.duelPhase === 'draw') return { type: 'draw' };
      return null;
    case 'memory':
      if (state.memPhase === 'repeat' && step % 5 === 0) return { type: 'pad', pad: step % 4 };
      return null;
    case 'trivia':
      if (state.quizPhase === 'question' && step % 6 === 0) return { type: 'answer', choice: step % 4 };
      return null;
    case 'sleigh':
      if (step % 12 === 0) return { type: 'turbo' };
      return { type: 'steer', x: Math.sin(step * 0.2) };
    case 'kart': {
      // Steer for a point a little further round the circuit, the way a player watching the TV does.
      const karts = (state.racers as Array<{ playerId: string; x: number; y: number; a: number }>) || [];
      const me = karts.find((k) => k.playerId === playerId);
      if (!me) return null;
      if (step % 25 === 0) return { type: 'turbo' };
      const aim = trackPointAt(nearestTrackS(me.x, me.y) + 90);
      const want = Math.atan2(aim.y - me.y, aim.x - me.x) - me.a;
      const turn = Math.atan2(Math.sin(want), Math.cos(want));
      return { type: 'steer', x: Math.max(-1, Math.min(1, turn * 3)) };
    }
    case 'giftstack': {
      const towers = (state.towers as Array<{ playerId: string; craneX: number }>) || [];
      const mine = towers.find((t) => t.playerId === playerId);
      if (mine && Math.abs(mine.craneX) < 0.14) return { type: 'drop' };
      return null;
    }
    case 'chimney':
      if (step % 10 === 0) return { type: 'drop' };
      return { type: 'steer', x: Math.cos(step * 0.15) };
    case 'cookie': {
      const chefs = (state.chefs as Array<{ playerId: string; order: { shape: number; frosting: number; topping: number } }>) || [];
      const mine = chefs.find((c) => c.playerId === playerId);
      if (mine && step % 8 === 0) {
        return {
          type: 'bake',
          shape: mine.order.shape,
          frosting: mine.order.frosting,
          topping: mine.order.topping,
        };
      }
      return null;
    }
  }
}

describe('All 21 PLAYCAST Games — Catalog & Full 2–8 Player Simulation', () => {
  it('defines exactly 21 distinct 2–8 player games across all 4 categories', () => {
    expect(GAMES.length).toBe(21);
    expect(new Set(GAME_IDS).size).toBe(21);
    for (const g of GAMES) {
      expect(g.minPlayers).toBe(2);
      expect(g.maxPlayers).toBe(8);
      expect(g.howToPlay.length).toBeGreaterThanOrEqual(3);
      expect(GAME_MAP[g.id]).toBeDefined();
    }
  });

  // Test EVERY single player count from 2 up to 8 (both even and odd!)
  const playerCounts = [2, 3, 4, 5, 6, 7, 8];

  for (const gameId of GAME_IDS) {
    describe(`Game: ${gameId} (${GAME_MAP[gameId].title})`, () => {
      for (const count of playerCounts) {
        it(`runs cleanly end-to-end with ${count} players (including fuzz/malformed inputs)`, () => {
          const players = makePlayers(count);
          const game = createGame(gameId, players, { introDuration: 0.2, durationOverride: 18 });
          game.init();

          // Intro phase (advance at 20Hz like real server loop)
          expect(game.phase).toBe('intro');
          for (let i = 0; i < 6; i++) game.step(0.05);
          expect(game.phase).toBe('playing');

          // Fuzz malformed inputs to ensure zero crashes or NaN pollution
          game.handleInput('nonexistent_player', { type: 'action' });
          game.handleInput(players[0].id, { type: 'move', x: Number.NaN, y: Number.POSITIVE_INFINITY });
          game.handleInput(players[0].id, { type: 'throw', power: -999, angle: 999, spin: Number.NaN });
          game.handleInput(players[0].id, { type: 'unknown_packet' });

          // Simulate full match at 20Hz (including watching Simon sequence realistically!)
          let steps = 0;
          const watchedSeq: number[] = [];
          let lastLitPad: number | null = null;
          let lastMemRound = 0;
          while (game.phase === 'playing' && steps < 420) {
            const snap = game.getSnapshot();
            if (gameId === 'memory') {
              const r = Number(snap.state.round ?? 1);
              if (r !== lastMemRound) {
                lastMemRound = r;
                watchedSeq.length = 0;
                lastLitPad = null;
              }
              const lit = (snap.state.litPad as number | null) ?? null;
              if (snap.state.memPhase === 'watch' && lit !== null && lit !== lastLitPad) {
                watchedSeq.push(lit);
              }
              lastLitPad = lit;
            }

            for (const p of players) {
              if (!p.isBot) {
                let pkt: PlayerInputPacket | null = null;
                if (gameId === 'memory' && snap.state.memPhase === 'repeat' && steps % 3 === 0) {
                  const mpList = (snap.state.players as Array<{ playerId: string; progress: number; completedRound: boolean }>) || [];
                  const me = mpList.find((m) => m.playerId === p.id);
                  if (me && !me.completedRound && watchedSeq[me.progress] !== undefined) {
                    pkt = { type: 'pad', pad: watchedSeq[me.progress] };
                  }
                } else if (gameId === 'trivia' && p.id === players[0].id) {
                  // One player knows the answers, so somebody always scores whichever questions are
                  // drawn. (Guessing alone left about one match in 25 with nobody scoring.)
                  const quiz = game as unknown as { questions: Array<{ answer: number }>; qIdx: number };
                  if (snap.state.quizPhase === 'question' && steps % 6 === 0) {
                    pkt = { type: 'answer', choice: quiz.questions[quiz.qIdx].answer };
                  }
                } else {
                  pkt = realisticInputForGame(gameId, snap.state, p.id, steps);
                }
                if (pkt) game.handleInput(p.id, pkt);
              }
            }
            game.step(0.05);
            steps += 1;
          }

          expect(game.phase).toBe('finished');

          // Verify snapshot JSON serializes with zero NaN/Infinity
          const finalSnap = game.getSnapshot();
          const serialized = JSON.stringify(finalSnap);
          expect(serialized).not.toContain('NaN');
          expect(serialized).not.toContain('Infinity');

          // Verify valid rankings and scoring for all N players
          const results = game.getResults();
          expect(results.gameId).toBe(gameId);
          expect(results.entries.length).toBe(count);

          const totalPoints = results.entries.reduce((sum, e) => sum + e.score, 0);
          expect(totalPoints).toBeGreaterThan(0);

          for (const entry of results.entries) {
            expect(entry.rank).toBeGreaterThanOrEqual(1);
            expect(entry.rank).toBeLessThanOrEqual(count);
            expect(Number.isFinite(entry.score)).toBe(true);
            expect(entry.score).toBeGreaterThanOrEqual(0);
            expect(entry.pointsAwarded).toBeGreaterThanOrEqual(1);
            expect(entry.coinsAwarded).toBeGreaterThanOrEqual(2);
            expect(entry.statText.length).toBeGreaterThan(2);
          }
        });
      }
    });
  }
});
