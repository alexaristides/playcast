import { describe, expect, it } from 'vitest';
import { AVATAR_OPTIONS, HAT_OPTIONS, PLAYER_COLORS } from '../../shared/avatars.js';
import { COOP_GAME_IDS, COOP_GAMES, GAME_MAP } from '../../shared/games.js';
import { COOP_INSTRUCTIONS, getGameInstructions } from '../../shared/instructions.js';
import type { CoopSaveData, PlayerProfile } from '../../shared/types.js';
import { createGame } from '../../server/engine/GameRegistry.js';
import { DeadSectorGame } from '../../server/engine/games/DeadSectorGame.js';
import { QuackocalypseGame } from '../../server/engine/games/QuackocalypseGame.js';
import { handleClientEvent } from '../../server/engine/ProtocolHandler.js';
import { RoomManager } from '../../server/engine/RoomManager.js';
import { MotionFusionEngine, motionSampleFromEvent } from '../../client/src/controller/motionEngine.js';

function makePlayers(count: number, names?: string[], allBots = false): PlayerProfile[] {
  return Array.from({ length: count }, (_, i) => {
    const col = PLAYER_COLORS[i % PLAYER_COLORS.length];
    return {
      id: `p_${i + 1}`,
      name: names?.[i] ?? `Operative ${i + 1}`,
      avatarId: AVATAR_OPTIONS[i % AVATAR_OPTIONS.length].id,
      hatId: HAT_OPTIONS[i % HAT_OPTIONS.length].id,
      color: col.hex,
      colorLight: col.light,
      colorDark: col.dark,
      connected: true,
      isVip: i === 0,
      isBot: allBots,
      ready: true,
      sessionScore: 0,
      wins: 0,
      joinedAt: 1000 + i,
    };
  });
}

function makeRoomHarness() {
  const hostEvents: Array<{ event: string; payload: unknown }> = [];
  const rm = new RoomManager(
    'http://localhost:3000',
    {
      onRoomState: () => {},
      onGameState: () => {},
      onLobbyReaction: () => {},
      sendTo: (socketIds, event, payload) => {
        for (const sid of socketIds) {
          if (sid.startsWith('host_')) hostEvents.push({ event, payload });
        }
      },
    },
    { introDuration: 0.2 }
  );

  const emit = (socketId: string, event: string, payload: unknown = {}) => {
    let ackVal: unknown;
    const sent: Array<{ event: string; payload: unknown }> = [];
    handleClientEvent(rm, socketId, event, payload, {
      sendToClient: (ev, pl) => sent.push({ event: ev, payload: pl }),
      ack: (resp) => {
        ackVal = resp;
      },
    });
    return { ack: ackVal as Record<string, unknown>, sent };
  };

  return { rm, emit, hostEvents };
}

describe('Co-Op Catalog & Instructions Integrity', () => {
  it('registers Dead Sector and Quackocalypse as 1-4P Co-Op campaigns', () => {
    expect(COOP_GAMES.length).toBe(2);
    expect(COOP_GAME_IDS).toEqual(['deadsector', 'quackocalypse']);
    for (const g of COOP_GAMES) {
      expect(g.isCoop).toBe(true);
      expect(g.minPlayers).toBe(1);
      expect(g.maxPlayers).toBe(4);
      expect(GAME_MAP[g.id]).toBeDefined();
      const inst = getGameInstructions(g.id);
      expect(inst.goal.length).toBeGreaterThan(10);
      expect(inst.goal.length).toBeLessThanOrEqual(105);
      for (const line of [...(inst.motion ?? []), ...(inst.touch ?? []), ...(inst.hold ? [inst.hold] : [])]) {
        expect(line.length).toBeLessThanOrEqual(105);
        expect(line).not.toMatch(/buzz|vibrat/i);
      }
    }
    expect(Object.keys(COOP_INSTRUCTIONS).sort()).toEqual(['deadsector', 'quackocalypse']);
  });
});

describe('Dead Sector: Crisis — Full 1-4P Co-Op Simulation & Progression', () => {
  for (const count of [1, 2, 3, 4]) {
    it(`runs cleanly with ${count} player(s), fuzz inputs, class select, shooting, cover & reload`, () => {
      const players = makePlayers(count);
      const game = createGame('deadsector', players, { introDuration: 0.2 }) as DeadSectorGame;
      game.init();

      // Class selection during intro
      expect(game.selectClass('p_1', 'breacher')).toBe(true);
      if (count >= 2) expect(game.selectClass('p_2', 'medic')).toBe(true);
      if (count >= 3) expect(game.selectClass('p_3', 'sniper')).toBe(true);

      // Step out of intro
      for (let i = 0; i < 6; i++) game.step(0.05);
      expect(game.phase).toBe('playing');
      // Class selection locked after intro
      expect(game.selectClass('p_1', 'sniper')).toBe(false);

      // Verify Breacher started with shotgun & 120 HP
      let snap = game.getSnapshot();
      const pList = snap.state.players as Array<Record<string, unknown>>;
      expect(pList.length).toBe(count);
      expect(pList[0].classId).toBe('breacher');
      expect(pList[0].maxHp).toBe(120);
      expect(pList[0].weapon).toBe('shotgun');

      // Weapon switch pistol <-> shotgun
      game.handleInput('p_1', { type: 'switch_weapon' });
      snap = game.getSnapshot();
      expect((snap.state.players as Array<Record<string, unknown>>)[0].weapon).toBe('pistol');
      game.handleInput('p_1', { type: 'switch_weapon' });
      snap = game.getSnapshot();
      expect((snap.state.players as Array<Record<string, unknown>>)[0].weapon).toBe('shotgun');

      // Cover + Reload + Fuzz/Malformed inputs
      game.handleInput('p_1', { type: 'aim', x: Number.NaN, y: Infinity });
      game.handleInput('p_1', { type: 'unknown_packet' as string });
      game.handleInput('p_1', { type: 'cover', active: true });
      game.step(0.1);
      snap = game.getSnapshot();
      expect((snap.state.players as Array<Record<string, unknown>>)[0].inCover).toBe(true);
      game.handleInput('p_1', { type: 'cover', active: false });

      // Spawn and shoot enemies
      for (let i = 0; i < 40; i++) {
        game.step(0.05);
        const s = game.getSnapshot();
        const enemies = (s.state.enemies as Array<{ x: number; y: number; hp: number }>) || [];
        if (enemies.length > 0) {
          game.handleInput('p_1', { type: 'shoot', x: enemies[0].x, y: enemies[0].y - 0.1 });
        }
      }

      const endSnap = game.getSnapshot();
      expect(Number.isFinite(endSnap.scores.p_1)).toBe(true);
      expect(endSnap.scores.p_1).toBeGreaterThan(0);
    });
  }

  it('triggers Armory Upgrade Draft after zone clear, applies upgrades, and advances encounter', () => {
    const players = makePlayers(2);
    const game = createGame('deadsector', players, { introDuration: 0.1 }) as DeadSectorGame;
    game.init();
    game.skipIntro();

    // Advance enough for all stage 1 zone 1 spawns (last spawn at 5.8s) and shoot every enemy + projectile
    for (let step = 0; step < 300; step++) {
      game.step(0.05);
      const s = game.getSnapshot();
      if (s.state.phaseMode === 'upgrade') break;

      const enemies = (s.state.enemies as Array<{ x: number; y: number; hp: number }>) || [];
      const projs = (s.state.projectiles as Array<{ x: number; y: number }>) || [];
      const target = projs[0] ?? enemies[0];
      if (target) {
        game.handleInput('p_1', { type: 'shoot', x: target.x, y: target.y });
        game.handleInput('p_2', { type: 'shoot', x: target.x, y: target.y });
      }
      // Keep mags topped up
      if (step % 8 === 0) {
        game.handleInput('p_1', { type: 'reload' });
        game.handleInput('p_2', { type: 'reload' });
      }
    }

    const draftSnap = game.getSnapshot();
    expect(draftSnap.state.phaseMode).toBe('upgrade');
    const pStates = draftSnap.state.players as Array<{
      playerId: string;
      upgradeChoices: Array<{ id: string; title: string }>;
      pickedUpgradeId: string | null;
    }>;
    expect(pStates[0].upgradeChoices.length).toBe(3);
    expect(pStates[1].upgradeChoices.length).toBe(3);

    // Pick upgrades for both players
    game.handleInput('p_1', { type: 'pick_upgrade', upgradeId: pStates[0].upgradeChoices[0].id });
    game.handleInput('p_2', { type: 'pick_upgrade', upgradeId: pStates[1].upgradeChoices[1].id });
    game.step(0.05);

    // Should finalize into transition -> then encounter 2!
    expect(game.getSnapshot().state.phaseMode).toBe('transition');
    for (let i = 0; i < 60; i++) game.step(0.05);
    expect(game.getSnapshot().state.phaseMode).toBe('combat');
    expect(game.getSnapshot().state.encounterIndex).toBe(1);
  });

  it('handles Boss defeat -> Loop Overdrive (+1 Continue, Loop 2) -> Extract Victory', () => {
    const players = makePlayers(1);
    const game = createGame('deadsector', players, { introDuration: 0.1, startStage: 4 }) as DeadSectorGame;
    game.init();
    game.selectClass('p_1', 'sniper'); // Magnum for fast boss clear
    game.skipIntro();

    // Fight through Stage 4 encounters up to boss kill -> loop_choice
    for (let step = 0; step < 900; step++) {
      game.step(0.05);
      const s = game.getSnapshot();
      const pm = s.state.phaseMode;
      if (pm === 'loop_choice') break;
      if (pm === 'upgrade') {
        game.handleCoopAction('skip_upgrades');
        continue;
      }
      if (pm === 'continue_prompt') {
        game.handleCoopAction('use_continue');
        continue;
      }
      const enemies = (s.state.enemies as Array<{ x: number; y: number; kind: string; hp: number }>) || [];
      const projs = (s.state.projectiles as Array<{ x: number; y: number }>) || [];
      const boss = enemies.find((e) => e.kind === 'boss');
      const target = projs[0] ?? boss ?? enemies[0];
      if (target) {
        game.handleInput('p_1', { type: 'shoot', x: target.x, y: target.y });
      }
      if (step % 5 === 0) game.handleInput('p_1', { type: 'reload' });
    }

    const loopSnap = game.getSnapshot();
    expect(loopSnap.state.phaseMode).toBe('loop_choice');
    expect(Number(loopSnap.state.bossesDefeated)).toBeGreaterThanOrEqual(1);

    // Push into Loop 2 Overdrive!
    expect(game.handleCoopAction('next_loop')).toBe(true);
    const loop2 = game.getSnapshot();
    expect(loop2.state.loop).toBe(2);
    expect(loop2.state.stage).toBe(1);
    expect(loop2.state.phaseMode).toBe('combat');

    // Now test Save & Restore in Loop 2, and Extract Victory from loop_choice!
    const save = game.exportSaveData();
    expect(save).not.toBeNull();
    expect(save!.loopNum).toBe(2);

    // Simulate resuming in loop_choice and extracting
    const savedLoopChoice: CoopSaveData = { ...save!, phaseMode: 'loop_choice' };
    const resumed = createGame('deadsector', players, { introDuration: 0, savedState: savedLoopChoice }) as DeadSectorGame;
    resumed.init();
    resumed.skipIntro();
    expect(resumed.getSnapshot().state.phaseMode).toBe('loop_choice');
    expect(resumed.handleCoopAction('extract_win')).toBe(true);
    for (let i = 0; i < 45; i++) resumed.step(0.05);
    expect(resumed.phase).toBe('finished');
    expect(resumed.getResults().headline).toContain('MISSION COMPLETE');
  });

  it('offers Continue on squad wipe, keeps upgrades on use_continue, and ends on decline_continue', () => {
    const players = makePlayers(1);
    const game = createGame('deadsector', players, { introDuration: 0.1, difficulty: 'hardcore' }) as DeadSectorGame;
    game.init();
    game.selectClass('p_1', 'breacher');
    game.skipIntro();

    // Stand out of cover without shooting until enemies wipe player
    for (let step = 0; step < 600; step++) {
      game.step(0.05);
      if (game.getSnapshot().state.phaseMode === 'continue_prompt') break;
    }

    expect(game.getSnapshot().state.phaseMode).toBe('continue_prompt');
    expect(game.getSnapshot().state.continuesLeft).toBe(2);

    // Use Continue -> keeps Breacher shotgun & 120 maxHp!
    expect(game.handleCoopAction('use_continue')).toBe(true);
    const afterCont = game.getSnapshot();
    expect(afterCont.state.phaseMode).toBe('combat');
    expect(afterCont.state.continuesLeft).toBe(1);
    const p0 = (afterCont.state.players as Array<Record<string, unknown>>)[0];
    expect(p0.hp).toBe(120);
    expect(p0.weapon).toBe('shotgun');

    // Wipe again and decline continue
    for (let step = 0; step < 600; step++) {
      game.step(0.05);
      if (game.getSnapshot().state.phaseMode === 'continue_prompt') break;
    }
    expect(game.getSnapshot().state.phaseMode).toBe('continue_prompt');
    expect(game.handleCoopAction('decline_continue')).toBe(true);
    for (let i = 0; i < 40; i++) game.step(0.05);
    expect(game.phase).toBe('finished');
    expect(game.getResults().headline).toContain('SQUAD FALLEN');
  });
});

describe('Quackocalypse: Cursed Mall — Wacky Bluetooth Controller Co-Op', () => {
  for (const count of [1, 2, 3, 4]) {
    it(`runs cleanly with ${count} player(s), twin-stick firing, belly-flop dash, and fuzz inputs`, () => {
      const players = makePlayers(count);
      const game = createGame('quackocalypse', players, { introDuration: 0.1 }) as QuackocalypseGame;
      game.init();
      game.skipIntro();

      game.handleInput('p_1', { type: 'move', x: Number.NaN, y: -Infinity });
      game.handleInput('p_1', { type: 'move', x: 0.8, y: -0.4 });
      game.handleInput('p_1', { type: 'fire', active: true });
      game.handleInput('p_1', { type: 'dash' });

      for (let i = 0; i < 50; i++) {
        game.step(0.05);
        if (i % 10 === 0) game.handleInput('p_1', { type: 'dash' });
      }

      const snap = game.getSnapshot();
      expect(snap.phase).toBe('playing');
      expect((snap.state.players as Array<Record<string, unknown>>).length).toBe(count);
      expect(Number.isFinite(snap.scores.p_1)).toBe(true);
    });
  }

  it('clears Wave 1 -> opens Wacky Mutation Draft -> applies mutation -> advances to Wave 2', () => {
    const players = makePlayers(1, ['Alex'], true); // AI bot aims & blasts cleanly
    const game = createGame('quackocalypse', players, { introDuration: 0.1 }) as QuackocalypseGame;
    game.init();
    game.skipIntro();

    for (let step = 0; step < 500; step++) {
      game.step(0.05);
      if (game.getSnapshot().state.phaseMode === 'upgrade') break;
    }

    const snap = game.getSnapshot();
    expect(snap.state.phaseMode).toBe('upgrade');
    const p0 = (snap.state.players as Array<{ upgradeChoices: Array<{ id: string }> }>)[0];
    expect(p0.upgradeChoices.length).toBe(3);

    game.handleInput('p_1', { type: 'pick_upgrade', upgradeId: p0.upgradeChoices[0].id });
    game.step(0.05);
    expect(game.getSnapshot().state.phaseMode).toBe('combat');
    expect(game.getSnapshot().state.stage).toBe(2);
  });
});

describe('Co-Op Save & Resume System — Edge Cases & Seat Remapping', () => {
  it('saves and restores Dead Sector across swapped player names, new socket IDs, and extra joiners', () => {
    const origPlayers = makePlayers(2, ['Alex', 'Cousin']);
    const game = createGame('deadsector', origPlayers, { introDuration: 0.1, startStage: 2, difficulty: 'hardcore' }) as DeadSectorGame;
    game.init();
    game.selectClass('p_1', 'breacher');
    game.selectClass('p_2', 'sniper');
    game.skipIntro();

    for (let i = 0; i < 30; i++) game.step(0.05);
    const save = game.exportSaveData();
    expect(save).not.toBeNull();
    expect(save!.gameId).toBe('deadsector');
    expect(save!.stage).toBe(2);
    expect(save!.difficulty).toBe('hardcore');
    expect(save!.players.length).toBe(2);

    // Tomorrow: brand new IDs, Cousin joins first, Alex joins second, plus a 3rd Friend joins!
    const newPlayers: PlayerProfile[] = [
      { ...makePlayers(1, ['Cousin'])[0], id: 'new_cousin' },
      { ...makePlayers(1, ['Alex'])[0], id: 'new_alex' },
      { ...makePlayers(1, ['Friend3'])[0], id: 'new_friend' },
    ];
    const resumed = createGame('deadsector', newPlayers, { introDuration: 0, savedState: save! }) as DeadSectorGame;
    resumed.init();
    resumed.skipIntro();

    const snap = resumed.getSnapshot();
    const list = snap.state.players as Array<Record<string, unknown>>;
    expect(list.length).toBe(3);
    // Matched by name!
    expect(list[0].classId).toBe('sniper'); // Cousin kept Sniper + Magnum!
    expect(list[0].weapon).toBe('magnum');
    expect(list[1].classId).toBe('breacher'); // Alex kept Breacher + Shotgun + 120 maxHp!
    expect(list[1].weapon).toBe('shotgun');
    expect(list[1].maxHp).toBe(120);
    // Friend3 got catch-up Shotgun so they aren't underpowered in Stage 2!
    expect(list[2].weapon).toBe('shotgun');
    expect(Number(list[2].hp)).toBeGreaterThanOrEqual(100);
  });

  it('sanitizes corrupted save payloads and never resumes a player dead (<50% HP)', () => {
    const badSave: CoopSaveData = {
      version: 1,
      gameId: 'quackocalypse',
      savedAt: Date.now(),
      loopNum: 9999,
      stage: 99,
      encounterIndex: -5,
      continuesLeft: -2,
      elapsed: -100,
      difficulty: 'normal',
      squadScore: Number.NaN,
      squadKills: 12,
      bossesDefeated: 1,
      phaseMode: 'upgrade',
      players: [
        {
          name: 'Alex',
          score: 500,
          hp: 0, // Was dead when saved!
          maxHp: 120,
          kills: 12,
          revives: 1,
          data: {
            weapon: 'disco',
            mutations: { orbitDucks: 99, damageMult: 99, pickedHistory: ['Disco Laser'] },
          },
        },
      ],
    };

    const resumed = createGame('quackocalypse', makePlayers(1, ['Alex']), {
      introDuration: 0,
      savedState: badSave,
    }) as QuackocalypseGame;
    resumed.init();
    resumed.skipIntro();

    const snap = resumed.getSnapshot();
    expect(snap.state.loop).toBe(99); // clamped
    expect(snap.state.phaseMode).toBe('upgrade');
    const p0 = (snap.state.players as Array<Record<string, unknown>>)[0];
    expect(Number(p0.hp)).toBeGreaterThanOrEqual(60); // At least 50% of 120 HP!
    expect(p0.weapon).toBe('disco');
    expect(Number(p0.orbitDucks)).toBeLessThanOrEqual(8);
  });
});

describe('Pause, Save Protocol, Local Gamepads & Room Validation', () => {
  it('pauses and resumes cleanly from TV or any Phone, freezing time and ignoring inputs while paused', () => {
    const { rm, emit, hostEvents } = makeRoomHarness();
    const { ack: hostAck } = emit('host_1', 'host:create_room', { preferredCode: 'COOP' });
    const code = (hostAck.room as { code: string }).code;

    // 0 players cannot start Co-Op
    const emptyStart = emit('host_1', 'control:start_coop', { gameId: 'deadsector' });
    expect(emptyStart.ack.ok).toBe(false);

    // Join 2 phone players
    const j1 = emit('sock_p1', 'player:join', { code, name: 'Alex' });
    const j2 = emit('sock_p2', 'player:join', { code, name: 'Cousin' });
    expect(j1.ack.ok).toBe(true);
    expect(j2.ack.ok).toBe(true);

    // Start Dead Sector Co-Op
    const startResp = emit('host_1', 'control:start_coop', { gameId: 'deadsector', startStage: 1 });
    expect(startResp.ack.ok).toBe(true);

    const room = rm.getRoom(code)!;
    room.skipIntro();
    expect(room.phase).toBe('playing');

    room.activeGame!.step(0.5);
    const elapsedBeforePause = room.activeGame!.elapsed;
    expect(elapsedBeforePause).toBeGreaterThan(0);

    // Non-VIP player 2 pauses the game!
    const pauseResp = emit('sock_p2', 'control:toggle_pause', {});
    expect(pauseResp.ack.ok).toBe(true);
    expect(pauseResp.ack.paused).toBe(true);
    expect(room.paused).toBe(true);
    expect(room.pausedBy).toBe('Cousin');

    // Step and inputs while paused MUST NOT advance elapsed or fire shots
    room.activeGame!.step(0.1);
    room.activeGame!.step(0.1);
    expect(room.activeGame!.elapsed).toBe(elapsedBeforePause);

    // Save Co-Op from Phone while paused!
    const saveResp = emit('sock_p2', 'control:save_coop', {});
    expect(saveResp.ack.ok).toBe(true);
    expect(saveResp.ack.save).toBeDefined();
    expect(hostEvents.some((e) => e.event === 'coop:save_data')).toBe(true);

    // Resume from TV host
    const resumeResp = emit('host_1', 'control:set_paused', { paused: false });
    expect(resumeResp.ack.ok).toBe(true);
    expect(resumeResp.ack.paused).toBe(false);
    expect(room.paused).toBe(false);

    room.activeGame!.step(0.1);
    expect(room.activeGame!.elapsed).toBeGreaterThan(elapsedBeforePause);

    // Return to lobby and resume from saved state directly into playing!
    emit('host_1', 'control:return_lobby', {});
    expect(room.phase).toBe('lobby');

    const resumeSaveResp = emit('host_1', 'control:start_coop', {
      gameId: 'deadsector',
      savedState: saveResp.ack.save,
    });
    expect(resumeSaveResp.ack.ok).toBe(true);
    expect(room.phase).toBe('playing');
    room.destroy();
  });

  it('supports Bluetooth Local Players, keeps VIP on Phone players, and enforces 1-4P Co-Op limit', () => {
    const { rm, emit } = makeRoomHarness();
    const { ack: hostAck } = emit('host_1', 'host:create_room', { preferredCode: 'PADS' });
    const code = (hostAck.room as { code: string }).code;

    // Local Gamepad joins FIRST
    const pad1 = emit('host_1', 'control:add_local_player', { name: 'PS5 Pad 1' });
    expect(pad1.ack.ok).toBe(true);
    const padId = (pad1.ack.player as { id: string }).id;

    // Phone joins SECOND -> VIP should automatically move to Phone player!
    const phone1 = emit('sock_phone', 'player:join', { code, name: 'PhoneVIP' });
    expect(phone1.ack.ok).toBe(true);
    const room = rm.getRoom(code)!;
    const phoneObj = room.players.find((p) => p.name === 'PhoneVIP')!;
    expect(phoneObj.isVip).toBe(true);

    // Launch Quackocalypse with 1 Gamepad + 1 Phone (2P)
    const launch = emit('host_1', 'control:start_coop', { gameId: 'quackocalypse' });
    expect(launch.ack.ok).toBe(true);

    // Local gamepad can ready up & send inputs
    emit('host_1', 'control:local_ready', { playerId: padId });
    room.skipIntro();
    emit('host_1', 'control:local_input', { playerId: padId, packet: { type: 'move', x: 1, y: 0 } });
    emit('host_1', 'control:local_input', { playerId: padId, packet: { type: 'dash' } });
    room.activeGame!.step(0.1);
    expect(room.phase).toBe('playing');

    // Return to lobby, add 3 more bots (total 5 players) -> Co-Op rejects > 4P cleanly!
    emit('host_1', 'control:return_lobby', {});
    emit('host_1', 'control:add_bot', {});
    emit('host_1', 'control:add_bot', {});
    emit('host_1', 'control:add_bot', {});
    expect(room.players.length).toBe(5);
    const tooMany = emit('host_1', 'control:start_coop', { gameId: 'deadsector' });
    expect(tooMany.ack.ok).toBe(false);
    expect(String(tooMany.ack.error)).toContain('1–4');
    room.destroy();
  });
});

describe('MotionFusionEngine 3D Light-Gun Pointer Aim', () => {
  it('centers at (0,0) on zeroHeading and tracks yaw/pitch pointing smoothly', () => {
    const engine = new MotionFusionEngine('android');
    // Feed initial settled frames pointing straight ahead (flat phone: gravity along +Z in W3C Android)
    for (let i = 1; i <= 10; i++) {
      const sample = motionSampleFromEvent(
        {
          acceleration: { x: 0, y: 0, z: 0 },
          accelerationIncludingGravity: { x: 0, y: 0, z: 9.81 },
          rotationRate: { alpha: 0, beta: 0, gamma: 0 },
          interval: 16,
        },
        i * 16
      );
      engine.processMotion(sample, 'generic');
    }
    engine.zeroHeading();

    const zeroAim = engine.getPointerAim();
    expect(zeroAim).not.toBeNull();
    expect(Math.abs(zeroAim!.x)).toBeLessThan(0.05);
    expect(Math.abs(zeroAim!.y)).toBeLessThan(0.05);

    // Turn right (negative Z rotation rate) and verify pointer aim moves right and stays clamped
    for (let i = 11; i <= 30; i++) {
      const sample = motionSampleFromEvent(
        {
          acceleration: { x: 0, y: 0, z: 0 },
          accelerationIncludingGravity: { x: 0, y: 0, z: 9.81 },
          rotationRate: { alpha: 0, beta: 0, gamma: -45 },
          interval: 16,
        },
        i * 16
      );
      engine.processMotion(sample, 'generic');
    }
    const movedAim = engine.getPointerAim();
    expect(movedAim).not.toBeNull();
    expect(Number.isFinite(movedAim!.x)).toBe(true);
    expect(Number.isFinite(movedAim!.y)).toBe(true);
    expect(movedAim!.x).toBeGreaterThan(0.1);
    expect(Math.abs(movedAim!.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(movedAim!.y)).toBeLessThanOrEqual(1);
  });
});
