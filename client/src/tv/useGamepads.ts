import { useEffect, useRef, useState } from 'react';
import type { GameSnapshot, PlayerInputPacket, RoomSnapshot } from '@shared/types';
import { getSocket } from '../lib/socket';

export interface ConnectedGamepadInfo {
  index: number;
  name: string;
  playerId: string | null;
}

const DEADZONE = 0.16;
const CLASSES = ['agent', 'breacher', 'medic', 'sniper'] as const;

function applyDeadzone(v: number): number {
  if (!Number.isFinite(v) || Math.abs(v) < DEADZONE) return 0;
  return ((Math.abs(v) - DEADZONE) / (1 - DEADZONE)) * Math.sign(v);
}

function shortPadName(raw: string, idx: number): string {
  const lower = raw.toLowerCase();
  if (lower.includes('dualsense') || lower.includes('ps5')) return `PS5 Pad ${idx + 1}`;
  if (lower.includes('dualshock') || lower.includes('ps4') || lower.includes('sony')) return `PS4 Pad ${idx + 1}`;
  if (lower.includes('xbox')) return `Xbox Pad ${idx + 1}`;
  if (lower.includes('pro controller') || lower.includes('joy-con') || lower.includes('nintendo')) return `Switch Pad ${idx + 1}`;
  if (lower.includes('8bitdo')) return `8BitDo ${idx + 1}`;
  return `Gamepad P${idx + 1}`;
}

/**
 * Polls up to 4 paired Bluetooth / USB controllers via the browser Gamepad API and maps them
 * seamlessly to local Playcast players for both Co-Op games (Dead Sector: Crisis & Quackocalypse)
 * and standard joystick/action party games!
 */
export function useTvGamepads(room: RoomSnapshot | null, gameSnap: GameSnapshot | null) {
  const [pads, setPads] = useState<ConnectedGamepadInfo[]>([]);
  // Map gamepad.index -> joined room playerId
  const bindingRef = useRef<Map<number, string>>(new Map());
  const joiningRef = useRef<Set<number>>(new Set());
  const prevButtonsRef = useRef<Map<number, boolean[]>>(new Map());
  const aimPosRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const classIdxRef = useRef<Map<number, number>>(new Map());
  const lastSendAtRef = useRef<Map<number, number>>(new Map());
  const lastShotAtRef = useRef<Map<number, number>>(new Map());

  const roomRef = useRef(room);
  const snapRef = useRef(gameSnap);
  roomRef.current = room;
  snapRef.current = gameSnap;

  // Clean bindings if a player was kicked or left room
  useEffect(() => {
    if (!room) return;
    const activeIds = new Set(room.players.map((p) => p.id));
    for (const [idx, pid] of bindingRef.current.entries()) {
      if (!activeIds.has(pid)) bindingRef.current.delete(idx);
    }
  }, [room]);

  const joinGamepad = (gpIndex: number, label: string) => {
    if (bindingRef.current.has(gpIndex) || joiningRef.current.has(gpIndex)) return;
    joiningRef.current.add(gpIndex);
    getSocket().emit(
      'control:add_local_player',
      { name: label },
      (resp?: { ok?: boolean; player?: { id: string } }) => {
        joiningRef.current.delete(gpIndex);
        if (resp?.ok && resp.player?.id) {
          bindingRef.current.set(gpIndex, resp.player.id);
        }
      }
    );
  };

  useEffect(() => {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return;

    let raf = 0;
    let lastUiSync = 0;
    let lastFrame = performance.now();

    const sendLocalInput = (playerId: string, packet: PlayerInputPacket) => {
      getSocket().emit('control:local_input', { playerId, packet });
    };

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.008, (now - lastFrame) / 1000));
      lastFrame = now;

      const rawList = navigator.getGamepads();
      const visible: ConnectedGamepadInfo[] = [];
      const curRoom = roomRef.current;
      const curSnap = snapRef.current;

      for (let i = 0; i < rawList.length && visible.length < 4; i++) {
        const gp = rawList[i];
        if (!gp || !gp.connected) continue;
        const name = shortPadName(gp.id || '', gp.index);
        const playerId = bindingRef.current.get(gp.index) ?? null;
        visible.push({ index: gp.index, name, playerId });

        const btns = gp.buttons.map((b) => Boolean(b.pressed || b.value > 0.45));
        const prev = prevButtonsRef.current.get(gp.index) ?? [];
        const justPressed = (bi: number) => Boolean(btns[bi] && !prev[bi]);
        const justReleased = (bi: number) => Boolean(!btns[bi] && prev[bi]);

        // Standard Gamepad button indices:
        // 0: A / Cross, 1: B / Circle, 2: X / Square, 3: Y / Triangle
        // 4: LB, 5: RB, 6: LT/L2, 7: RT/R2, 9: Start/Options
        // 12: Up, 13: Down, 14: Left, 15: Right

        // 1. Auto-join on A or Start in Lobby!
        if (curRoom?.phase === 'lobby' && !playerId && (justPressed(0) || justPressed(9))) {
          joinGamepad(gp.index, name);
        }

        // 2. Pause toggle on Start (button 9) during gameplay!
        if (curRoom?.phase === 'playing' && justPressed(9)) {
          getSocket().emit('control:toggle_pause', {});
        }

        if (playerId && curRoom && curSnap) {
          // 3. Game Intro: A = Ready, LB/RB/D-Pad cycles Operative Class in Dead Sector!
          if (curRoom.phase === 'game_intro') {
            if (justPressed(0)) {
              getSocket().emit('control:local_ready', { playerId });
            }
            if (curSnap.gameId === 'deadsector' && (justPressed(4) || justPressed(5) || justPressed(14) || justPressed(15))) {
              const delta = justPressed(4) || justPressed(14) ? -1 : 1;
              const nextIdx = ((classIdxRef.current.get(gp.index) ?? 0) + delta + CLASSES.length) % CLASSES.length;
              classIdxRef.current.set(gp.index, nextIdx);
              getSocket().emit('control:local_select_class', { playerId, classId: CLASSES[nextIdx] });
            }
          }

          // 4. Active Gameplay
          if (curRoom.phase === 'playing' && !curRoom.paused && !curSnap.paused) {
            const phaseMode = String(curSnap.state.phaseMode ?? 'combat');

            // Armory / Mutation Upgrade Pick: X = Card 1, A = Card 2, B = Card 3!
            if (phaseMode === 'upgrade') {
              const list = (curSnap.state.players as Array<Record<string, unknown>>) || [];
              const me = list.find((p) => p.playerId === playerId);
              const choices = (me?.upgradeChoices as Array<{ id: string }>) || [];
              if (justPressed(2) && choices[0]) sendLocalInput(playerId, { type: 'pick_upgrade', upgradeId: choices[0].id });
              else if (justPressed(0) && choices[1]) sendLocalInput(playerId, { type: 'pick_upgrade', upgradeId: choices[1].id });
              else if (justPressed(1) && choices[2]) sendLocalInput(playerId, { type: 'pick_upgrade', upgradeId: choices[2].id });
            } else if (phaseMode === 'continue_prompt') {
              if (justPressed(0)) getSocket().emit('control:coop_action', { action: 'use_continue' });
              else if (justPressed(1)) getSocket().emit('control:coop_action', { action: 'decline_continue' });
            } else if (phaseMode === 'loop_choice') {
              if (justPressed(0)) getSocket().emit('control:coop_action', { action: 'next_loop' });
              else if (justPressed(1)) getSocket().emit('control:coop_action', { action: 'extract_win' });
            } else if (curSnap.gameId === 'deadsector') {
              const lx = applyDeadzone(gp.axes[0] ?? 0);
              const ly = applyDeadzone(gp.axes[1] ?? 0);
              const rx = applyDeadzone(gp.axes[2] ?? 0);
              const ry = applyDeadzone(gp.axes[3] ?? 0);
              const mx = Math.abs(rx) > Math.abs(lx) ? rx : lx;
              const my = Math.abs(ry) > Math.abs(ly) ? ry : ly;
              const cur = aimPosRef.current.get(gp.index) ?? { x: 0, y: 0 };
              const nx = Math.max(-0.96, Math.min(0.96, cur.x + mx * dt * 1.9));
              const ny = Math.max(-0.9, Math.min(0.9, cur.y + my * dt * 1.9));
              aimPosRef.current.set(gp.index, { x: nx, y: ny });

              const lastT = lastSendAtRef.current.get(gp.index) ?? 0;
              if ((Math.abs(mx) > 0 || Math.abs(my) > 0) && now - lastT >= 28) {
                lastSendAtRef.current.set(gp.index, now);
                sendLocalInput(playerId, { type: 'aim', x: Number(nx.toFixed(3)), y: Number(ny.toFixed(3)) });
              }
              const lastShot = lastShotAtRef.current.get(gp.index) ?? 0;
              if (justPressed(7) || justPressed(0) || ((btns[7] || btns[0]) && now - lastShot >= 100)) {
                lastShotAtRef.current.set(gp.index, now);
                sendLocalInput(playerId, { type: 'shoot', x: Number(nx.toFixed(3)), y: Number(ny.toFixed(3)) });
              }
              if (justPressed(6) || justPressed(1)) {
                sendLocalInput(playerId, { type: 'cover', active: true });
              } else if ((justReleased(6) || justReleased(1)) && !btns[6] && !btns[1]) {
                sendLocalInput(playerId, { type: 'cover', active: false });
              }
              if (justPressed(2)) sendLocalInput(playerId, { type: 'reload' });
              if (justPressed(3)) sendLocalInput(playerId, { type: 'switch_weapon' });
            } else if (curSnap.gameId === 'quackocalypse') {
              const lx = applyDeadzone(gp.axes[0] ?? 0);
              const ly = applyDeadzone(gp.axes[1] ?? 0);
              const rx = applyDeadzone(gp.axes[2] ?? 0);
              const ry = applyDeadzone(gp.axes[3] ?? 0);
              const lastT = lastSendAtRef.current.get(gp.index) ?? 0;
              if (now - lastT >= 30) {
                lastSendAtRef.current.set(gp.index, now);
                sendLocalInput(playerId, { type: 'move', x: Number(lx.toFixed(3)), y: Number(ly.toFixed(3)) });
                if (Math.hypot(rx, ry) > 0.2) {
                  sendLocalInput(playerId, { type: 'aim', x: Number(rx.toFixed(3)), y: Number(ry.toFixed(3)) });
                }
              }
              if (justPressed(7) || justPressed(0)) {
                sendLocalInput(playerId, { type: 'fire', active: true });
              } else if ((justReleased(7) || justReleased(0)) && !btns[7] && !btns[0]) {
                sendLocalInput(playerId, { type: 'fire', active: false });
              }
              if (justPressed(6) || justPressed(1)) {
                sendLocalInput(playerId, { type: 'dash' });
              }
            } else {
              // Basic fallback support so Bluetooth controllers also work smoothly in Party Games!
              const lx = applyDeadzone(gp.axes[0] ?? 0);
              const ly = applyDeadzone(gp.axes[1] ?? 0);
              const lastT = lastSendAtRef.current.get(gp.index) ?? 0;
              if (now - lastT >= 35) {
                lastSendAtRef.current.set(gp.index, now);
                sendLocalInput(playerId, { type: 'move', x: Number(lx.toFixed(3)), y: Number(ly.toFixed(3)) });
              }
              if (justPressed(0) || justPressed(7)) {
                sendLocalInput(playerId, { type: 'action', power: 0.85 });
              }
            }
          }
        }

        prevButtonsRef.current.set(gp.index, btns);
      }

      if (now - lastUiSync > 350) {
        lastUiSync = now;
        setPads((old) => {
          if (
            old.length === visible.length &&
            old.every((p, idx) => p.index === visible[idx].index && p.playerId === visible[idx].playerId)
          ) {
            return old;
          }
          return visible;
        });
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return { pads, joinGamepad };
}
