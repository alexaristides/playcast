import { describe, expect, it } from 'vitest';
import { AVATAR_OPTIONS, HAT_OPTIONS, PLAYER_COLORS } from '../../shared/avatars.js';
import { CUPS } from '../../shared/cups.js';
import { GAME_IDS } from '../../shared/games.js';
import type { PlayerProfile } from '../../shared/types.js';
import { BoardMode } from '../../server/engine/BoardMode.js';
import { CupMode } from '../../server/engine/CupMode.js';
import { createGame } from '../../server/engine/GameRegistry.js';
import { handleClientEvent } from '../../server/engine/ProtocolHandler.js';
import { RoomManager } from '../../server/engine/RoomManager.js';

function makePlayers(count: number): PlayerProfile[] {
  return Array.from({ length: count }, (_, i) => {
    const c = PLAYER_COLORS[i % PLAYER_COLORS.length];
    return {
      id: `pl_${i + 1}`,
      name: `Family ${i + 1}`,
      avatarId: AVATAR_OPTIONS[i % AVATAR_OPTIONS.length].id,
      hatId: HAT_OPTIONS[i % HAT_OPTIONS.length].id,
      color: c.hex,
      colorLight: c.light,
      colorDark: c.dark,
      connected: true,
      isVip: i === 0,
      isBot: i >= 4,
      ready: true,
      sessionScore: 0,
      wins: 0,
      joinedAt: 100 + i,
    };
  });
}

describe('Party Modes & RoomManager Edge Cases', () => {
  for (const count of [2, 3, 4, 5, 6, 7, 8]) {
    it(`completes a full 5-turn North Pole Christmas Board match with ${count} players`, () => {
      const players = makePlayers(count);
      const board = new BoardMode(players, 5);

      let safety = 0;
      let minigamesPlayed = 0;

      while (board.subPhase !== 'finished' && safety < 5000) {
        safety += 1;

        const active = board.getActiveRollerId();
        if (active) {
          board.rollDice(active);
        }

        const snap = board.getSnapshot();
        if (snap.subPhase === 'star_offer' && snap.pendingStarBuyerId) {
          board.respondStarOffer(snap.pendingStarBuyerId, true);
        }

        const outcome = board.tick(0.5);
        if (outcome.launchMinigame) {
          minigamesPlayed += 1;
          const g = createGame(outcome.launchMinigame, players, { introDuration: 0, durationOverride: 2 });
          g.init();
          g.skipIntro();
          for (let t = 0; t < 50 && g.phase !== 'finished'; t++) g.step(0.05);
          g.forceFinish();
          board.applyMinigameResults(g.getResults());
        }
      }

      expect(board.subPhase).toBe('finished');
      expect(minigamesPlayed).toBe(5);

      const finalResults = board.buildFinalResults();
      expect(finalResults.mode).toBe('board');
      expect(finalResults.standings.length).toBe(count);
      expect(finalResults.awards.length).toBe(3); // 3 Christmas Bonus Stars!
      const totalStars = finalResults.standings.reduce((s, r) => s + r.primaryScore, 0);
      expect(totalStars).toBeGreaterThanOrEqual(3);
    });

    it(`runs a full 5-event Holiday Grand Prix Cup with ${count} players + 1.5x finale multiplier`, () => {
      const players = makePlayers(count);
      const cup = new CupMode(players, { cupId: CUPS[count % CUPS.length].id });

      for (let i = 0; i < 5; i++) {
        const gid = cup.getCurrentGameId();
        const g = createGame(gid, players, { introDuration: 0, durationOverride: 1.5 });
        g.init();
        g.skipIntro();
        for (let t = 0; t < 40 && g.phase !== 'finished'; t++) g.step(0.05);
        g.forceFinish();
        const res = cup.applyGameResults(g.getResults());
        expect(res.finished).toBe(i === 4);
      }

      const podium = cup.buildFinalResults();
      expect(podium.standings.length).toBe(count);
      expect(podium.standings[0].primaryScore).toBeGreaterThan(0);
      expect(podium.awards.length).toBeGreaterThanOrEqual(1);
    });
  }

  it('keeps Rocket Tug-of-War 100% fair on odd player counts (3, 5, 7 players)', () => {
    for (const count of [3, 5, 7]) {
      const players = makePlayers(count).map((p) => ({ ...p, isBot: false }));
      const game = createGame('tugofwar', players, { introDuration: 0, durationOverride: 20 });
      game.init();
      game.skipIntro();
      // Every single player pulls simultaneously -> uneven teams (2v1, 3v2, 4v3) must balance to ropePos === 0!
      for (const p of players) {
        game.handleInput(p.id, { type: 'pull' });
      }
      const snap = game.getSnapshot();
      expect(Math.abs(Number(snap.state.ropePos))).toBeLessThan(0.002);
    }
  });

  it('handles endless Party Shuffle across 22 consecutive games without error', () => {
    const players = makePlayers(4);
    const shuffle = new CupMode(players, { isShuffle: true });
    for (let i = 0; i < 22; i++) {
      const gid = shuffle.getCurrentGameId();
      const g = createGame(gid, players, { introDuration: 0, durationOverride: 0.5 });
      g.init();
      g.forceFinish();
      const res = shuffle.applyGameResults(g.getResults());
      expect(res.finished).toBe(false);
    }
    expect(shuffle.playedGames.length).toBe(22);
    expect(new Set(shuffle.playedGames.slice(0, GAME_IDS.length)).size).toBe(GAME_IDS.length);
  });

  it('enforces 2–8 players, rejects 9th player, handles VIP transfer, reconnect tokens & XSS name sanitization', () => {
    const rm = new RoomManager('http://192.168.1.50:3000', {
      onRoomState: () => {},
      onGameState: () => {},
      onLobbyReaction: () => {},
    });

    const room = rm.createRoom('host_sock');
    expect(room.code).toHaveLength(4);
    expect(room.canStart().ok).toBe(false);

    // Join 1st player with messy XSS-ish name
    const j1 = room.joinPlayer({ socketId: 's1', name: '<script>Santa</script>  ' });
    expect(j1.ok).toBe(true);
    if (!j1.ok) return;
    expect(j1.player.name).not.toContain('<');
    expect(j1.player.isVip).toBe(true);

    // Still cannot start with 1 player
    expect(room.startQuickGame('bowling').ok).toBe(false);

    // Join players 2..8
    const tokens: string[] = [j1.token];
    for (let i = 2; i <= 8; i++) {
      const j = room.joinPlayer({ socketId: `s${i}`, name: `Guest ${i}` });
      expect(j.ok).toBe(true);
      if (j.ok) tokens.push(j.token);
    }
    expect(room.players.length).toBe(8);

    // 9th player must be cleanly rejected
    const j9 = room.joinPlayer({ socketId: 's9', name: 'Latecomer' });
    expect(j9.ok).toBe(false);

    // Disconnect VIP (Player 1) -> VIP must transfer automatically to Player 2!
    room.disconnectSocket('s1');
    const p2 = room.players.find((p) => p.name === 'Guest 2');
    expect(p2?.isVip).toBe(true);

    // Reconnect Player 1 with saved token on a brand new socket
    const recon = room.joinPlayer({ socketId: 's1_new', token: tokens[0] });
    expect(recon.ok).toBe(true);
    if (recon.ok) {
      expect(recon.reconnected).toBe(true);
      expect(recon.player.id).toBe(j1.player.id);
    }
    expect(room.players.length).toBe(8);

    rm.shutdown();
  });

  it('supports 1-Player Solo Practice Mode across ALL 20 games with auto Coach partner, 3-min timer, Restart & clean Coach removal', () => {
    const rm = new RoomManager('https://fun.geniustechnologies.uk', {
      onRoomState: () => {},
      onGameState: () => {},
      onLobbyReaction: () => {},
    });

    const room = rm.createRoom('host_solo');
    // 0 players -> politely blocked
    expect(room.startPracticeGame('tennis').ok).toBe(false);

    // Join 1 single player
    const j1 = room.joinPlayer({ socketId: 'solo_p1', name: 'Alex' });
    expect(j1.ok).toBe(true);
    expect(room.players.length).toBe(1);

    // Competitive Quick Play still requires 2+ players
    expect(room.startQuickGame('tennis').ok).toBe(false);

    // Practice Mode launches immediately with 1 player + auto Practice Coach across ALL 20 games!
    for (const gid of GAME_IDS) {
      const res = room.startPracticeGame(gid);
      expect(res.ok).toBe(true);
      expect(room.mode).toBe('practice');
      expect(room.players.length).toBe(2);
      expect(room.players.some((p) => p.name === 'Practice Coach' && p.isBot)).toBe(true);
      expect(room.activeGame?.getSnapshot().duration).toBe(180);
    }

    // Restart Practice works mid-session
    expect(room.restartPractice().ok).toBe(true);
    expect(room.players.length).toBe(2);

    // Returning to lobby cleans up temporary Practice Coach and keeps stats untouched!
    room.returnToLobby();
    expect(room.phase).toBe('lobby');
    expect(room.players.length).toBe(1);
    expect(room.players[0].name).toBe('Alex');
    expect(room.players[0].sessionScore).toBe(0);
    expect(room.players[0].wins).toBe(0);

    rm.shutdown();
  });

  it('tells an unregistered phone socket to auto-rejoin instead of silently dropping game:input', () => {
    const rm = new RoomManager('https://fun.geniustechnologies.uk', {
      onRoomState: () => {},
      onGameState: () => {},
      onLobbyReaction: () => {},
    });
    const sent: string[] = [];
    handleClientEvent(rm, 'orphan_socket_1', 'game:input', { type: 'answer', choice: 2 }, {
      sendToClient: (ev) => sent.push(ev),
      ack: () => {},
    });
    expect(sent).toContain('session:rejoin_needed');
    rm.shutdown();
  });
});
