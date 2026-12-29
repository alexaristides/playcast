import React, { useEffect, useState } from 'react';
import { AVATAR_OPTIONS, HAT_OPTIONS, PLAYER_COLORS } from '@shared/avatars';
import { CUPS } from '@shared/cups';
import { COOP_GAMES, GAMES } from '@shared/games';
import type {
  GameId,
  GameSnapshot,
  LobbyReactionEvent,
  PlayerInputPacket,
  PlayerProfile,
  RoomSnapshot,
} from '@shared/types';
import { Crosshair, Crown, Dice5, Gamepad2, Home, Pause, Play, Rocket, RotateCcw, Save, Shuffle, Smartphone, Sparkles, Target, Wifi, WifiOff } from 'lucide-react';
import {
  BrandCrest,
  CupEmblemSvg,
  Die3DSvg,
  GameEmblem,
  GoldCoinSvg,
  GoldStarSvg,
  MedalSvg,
  ReactionBadgeSvg,
  TrophyCrestSvg,
} from '../components/GameArtwork';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { getSocket } from '../lib/socket';
import { GameControllerPad } from './controls/GameControllerPad';
import { HowToPlayButton, HowToPlaySheet } from './HowToPlay';
import { MotionCalibrationSheet } from './MotionCalibrationSheet';
import {
  detectMobilePlatform,
  getMotionStatus,
  requestMotionPermissionsFromGesture,
  restoreMotionPermission,
  useMotionController,
  useWakeLock,
  vibrate,
} from './useMotion';

interface PhoneAppProps {
  initialRoomCode?: string;
}

const STORAGE_KEY = 'playcast_phone_session_v1';

const HAT_SHORT_LABELS: Record<string, string> = {
  santa: 'Santa',
  antlers: 'Antlers',
  elf: 'Elf',
  crown: 'Crown',
  beanie: 'Beanie',
  halo: 'Halo',
  chef: 'Chef',
  none: 'None',
};

const HAT_DOT_COLORS: Record<string, string> = {
  santa: '#E63946',
  elf: '#10B981',
  antlers: '#B45309',
  crown: '#FACC15',
  beanie: '#38BDF8',
  chef: '#F8FAFC',
  halo: '#FDE047',
  none: '#64748B',
};

export const PhoneApp: React.FC<PhoneAppProps> = ({ initialRoomCode = '' }) => {
  const [roomCode, setRoomCode] = useState(initialRoomCode.toUpperCase());
  const [name, setName] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}').name || '';
    } catch {
      return '';
    }
  });
  const [avatarId, setAvatarId] = useState(AVATAR_OPTIONS[0].id);
  const [hatId, setHatId] = useState(HAT_OPTIONS[0].id);
  const [colorId, setColorId] = useState(PLAYER_COLORS[0].id);

  const [connected, setConnected] = useState(true);
  const [joinedPlayer, setJoinedPlayer] = useState<PlayerProfile | null>(null);
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [gameSnap, setGameSnap] = useState<GameSnapshot | null>(null);
  const [joinError, setJoinError] = useState('');
  const [joining, setJoining] = useState(false);
  const [vipPanel, setVipPanel] = useState<'toys' | 'remote' | 'practice'>('toys');
  const [showMotionLab, setShowMotionLab] = useState(false);
  const [showHowTo, setShowHowTo] = useState(false);
  const [saveNotice, setSaveNotice] = useState('');
  const [scorePop, setScorePop] = useState<string>('');
  const [hitPulse, setHitPulse] = useState<'none' | 'score' | 'danger'>('none');
  const [phoneShake, setPhoneShake] = useState<{ key: number; px: number }>({ key: 0, px: 0 });
  const prevScoreRef = React.useRef<number>(0);
  const lastImpactIdRef = React.useRef<number>(-1);
  const sessionRef = React.useRef<{ code: string; token: string; name?: string } | null>(null);
  const lastRejoinAttemptRef = React.useRef<number>(0);
  const typedOnIosRef = React.useRef<boolean>(false);
  const isIosDevice = detectMobilePlatform() === 'ios';

  useWakeLock(Boolean(joinedPlayer));

  const boardMotion = useMotionController({
    enabled: Boolean(room?.phase === 'board' && room.board?.activeRollerId === joinedPlayer?.id),
    profile: 'dice',
    onSwing: () => {
      getSocket().emit('board:roll');
    },
  });

  useEffect(() => {
    const socket = getSocket();

    const tryAutoRejoin = (force = false) => {
      const now = Date.now();
      if (!force && now - lastRejoinAttemptRef.current < 550) return;
      lastRejoinAttemptRef.current = now;
      try {
        const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') as {
          code?: string;
          token?: string;
          name?: string;
        };
        const mem = sessionRef.current;
        const targetCode = (mem?.code || initialRoomCode || saved.code || '').toUpperCase();
        const token = mem?.token || (saved.code === targetCode ? saved.token : undefined);
        const savedName = mem?.name || saved.name;
        if (token && targetCode) {
          socket.emit(
            'player:join',
            { code: targetCode, token, name: savedName },
            (rawResp: unknown) => {
              const resp = rawResp as {
                ok?: boolean;
                error?: string;
                player?: PlayerProfile;
                token?: string;
                room?: RoomSnapshot;
              };
              if (resp?.ok && resp.player && resp.room) {
                setJoinedPlayer(resp.player);
                setRoom(resp.room);
                setRoomCode(resp.room.code);
                const nextToken = resp.token || token;
                sessionRef.current = { code: resp.room.code, token: nextToken, name: resp.player.name };
                try {
                  localStorage.setItem(
                    STORAGE_KEY,
                    JSON.stringify({ code: resp.room.code, token: nextToken, name: resp.player.name })
                  );
                } catch {
                  // ignore private browsing
                }
              } else if (resp?.ok === false && /not found/i.test(resp.error ?? '')) {
                // The party is over: go back to the join screen instead of a dead controller.
                sessionRef.current = null;
                setJoinedPlayer(null);
                setRoom(null);
                setGameSnap(null);
              }
            }
          );
        }
      } catch {
        // Ignore corrupt localStorage
      }
    };

    // After ANY reconnect (Wi-Fi blip, iPhone lock/unlock, DO restart) OR if the server ever says
    // our socket lost its player binding, immediately re-claim our seat so inputs are NEVER dropped!
    let needsRejoin = false;
    const onConnect = () => {
      setConnected(true);
      if (needsRejoin || sessionRef.current) {
        needsRejoin = false;
        tryAutoRejoin(true);
      }
    };
    const onDisconnect = () => {
      setConnected(false);
      needsRejoin = true;
    };
    const onRejoinNeeded = () => {
      tryAutoRejoin(false);
    };

    const onRoomState = (raw: unknown) => {
      const snap = raw as RoomSnapshot;
      setRoom(snap);
      if (snap.phase !== 'playing' && snap.phase !== 'game_intro') {
        setGameSnap(null);
      }
      setJoinedPlayer((prev) => {
        if (!prev) return prev;
        return snap.players.find((p) => p.id === prev.id) ?? prev;
      });
    };

    const onGameState = (raw: unknown) => {
      setGameSnap(raw as GameSnapshot);
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('session:rejoin_needed', onRejoinNeeded);
    socket.on('room:state', onRoomState);
    socket.on('game:state', onGameState);

    tryAutoRejoin(true);
    // iPhones remember "Allow motion" for the browser session, but each freshly loaded page must ask
    // again. This asks silently, so motion is already on after the clean reload that follows joining.
    void restoreMotionPermission();

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('session:rejoin_needed', onRejoinNeeded);
      socket.off('room:state', onRoomState);
      socket.off('game:state', onGameState);
    };
  }, [initialRoomCode]);

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = roomCode.trim().toUpperCase();
    if (cleanCode.length < 4) {
      setJoinError('Enter the 4-letter Room Code shown on the TV!');
      return;
    }
    // Immediately clear text focus & selection to prevent iOS Chrome/Safari "Undo Typing" shake alerts!
    try {
      const active = document.activeElement as HTMLInputElement | null;
      if (active && typeof active.blur === 'function') {
        active.readOnly = true;
        active.blur();
      }
      window.getSelection()?.removeAllRanges();
    } catch {
      // ignore
    }

    setJoining(true);
    setJoinError('');
    vibrate(20);
    // Must be asked right here, inside the tap. The answer is awaited below before any page reload,
    // otherwise the reload would dismiss the iOS "Allow motion" dialog while it is still open.
    const motionAnswer = requestMotionPermissionsFromGesture().catch(() => 'denied' as const);

    getSocket().emit(
      'player:join',
      {
        code: cleanCode,
        name: name.trim() || undefined,
        avatarId,
        hatId,
        colorId,
      },
      (resp: { ok?: boolean; error?: string; player?: PlayerProfile; token?: string; room?: RoomSnapshot }) => {
        setJoining(false);
        if (!resp?.ok || !resp.player || !resp.room) {
          setJoinError(resp?.error || 'Could not join room');
          return;
        }
        if (resp.token) {
          sessionRef.current = { code: resp.room.code, token: resp.token, name: resp.player.name };
        }
        try {
          localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify({ code: resp.room.code, token: resp.token, name: resp.player.name })
          );
        } catch {
          // Ignore private browsing storage error
        }
        // On iOS Chrome/Safari, if the player typed in a text field, do a 1-time clean reload straight into
        // the active controller (via saved token) so WKWebView starts with a 100% empty NSUndoManager and
        // NEVER pops up the iOS "Undo Typing" shake dialog while swinging in Tennis or Bowling!
        if (isIosDevice && typedOnIosRef.current) {
          const cleanUrl = `/play/${resp.room.code}?clean=1`;
          const reload = () => window.location.replace(cleanUrl);
          // Wait for the player to answer the motion dialog (with a safety net in case it never does).
          const safety = setTimeout(reload, 25_000);
          void motionAnswer.then(() => {
            clearTimeout(safety);
            reload();
          });
          return;
        }
        setJoinedPlayer(resp.player);
        setRoom(resp.room);
      }
    );
  };

  const sendInput = (packet: PlayerInputPacket) => {
    getSocket().emit('game:input', packet);
  };

  const sendControl = (event: string, payload?: Record<string, unknown>) => {
    vibrate(15);
    // Any tap launching or restarting a game is a valid iOS user gesture: unlock Wii Motion automatically!
    if (getMotionStatus() === 'prompt' && event.startsWith('control:start')) {
      void requestMotionPermissionsFromGesture();
    }
    getSocket().emit(event, payload ?? {}, (resp?: { ok?: boolean; error?: string }) => {
      if (resp && resp.ok === false && resp.error) {
        setJoinError(resp.error);
        setTimeout(() => setJoinError(''), 3000);
      }
    });
  };

  /** In a mini-game this phone is actually playing (late joiners just watch). */
  const inGame =
    Boolean(joinedPlayer && gameSnap && joinedPlayer.id in gameSnap.scores) &&
    (room?.phase === 'playing' || room?.phase === 'game_intro');

  const myScore = joinedPlayer
    ? room?.phase === 'playing' || room?.phase === 'game_intro'
      ? (gameSnap?.scores[joinedPlayer.id] ?? 0)
      : joinedPlayer.sessionScore
    : 0;
  const myStatus = joinedPlayer
    ? room?.phase === 'playing' || room?.phase === 'game_intro'
      ? (gameSnap?.playerStatus?.[joinedPlayer.id] ?? '')
      : room?.phase === 'board' && room.board
      ? `Turn ${room.board.turn}/${room.board.maxTurns} · ${room.board.players[joinedPlayer.id]?.coins ?? 0} Coins`
      : ''
    : '';

  useEffect(() => {
    if (!joinedPlayer) return;
    if (room?.phase !== 'playing') {
      setScorePop('');
      setHitPulse('none');
      prevScoreRef.current = myScore;
      return;
    }
    const delta = myScore - prevScoreRef.current;
    if (delta > 0) {
      setScorePop(`+${delta}!`);
      setHitPulse('score');
      vibrate(delta >= 50 ? [18, 25, 32] : 15);
      const t = setTimeout(() => {
        setScorePop('');
        setHitPulse('none');
      }, 650);
      prevScoreRef.current = myScore;
      return () => clearTimeout(t);
    }
    prevScoreRef.current = myScore;
  }, [myScore, joinedPlayer, room?.phase]);

  useEffect(() => {
    if (!joinedPlayer || room?.phase !== 'playing') return;
    const lower = myStatus.toLowerCase();
    if (
      lower.includes('bomb') ||
      lower.includes('chilled') ||
      lower.includes('splash') ||
      lower.includes('false start') ||
      lower.includes('snapped')
    ) {
      setHitPulse('danger');
      vibrate([40, 20, 40]);
      const t = setTimeout(() => setHitPulse('none'), 550);
      return () => clearTimeout(t);
    }
  }, [myStatus, joinedPlayer, room?.phase]);

  // Power-scaled phone screen shake + haptic pulse whenever a hit/smash/strike impacts!
  useEffect(() => {
    const imp = gameSnap?.impact;
    if (!imp || !joinedPlayer || room?.phase !== 'playing') return;
    if (imp.id === lastImpactIdRef.current) return;
    lastImpactIdRef.current = imp.id;
    // Full kick for the player who hit the ball (or everyone on a mega moonshot/strike!)
    const isMine = !imp.playerId || imp.playerId === joinedPlayer.id;
    const isMega = imp.kind === 'moonshot' || imp.kind === 'bowl_strike' || imp.kind === 'tennis_smash';
    if (!isMine && !isMega) return;
    const scale = isMine ? 1 : 0.45;
    const px = Math.max(3, Math.round((4 + imp.power * 16) * scale));
    setPhoneShake({ key: imp.id, px });
    if (imp.power >= 0.82) vibrate([28, 18, 48]);
    else if (imp.power >= 0.52) vibrate([18, 14, 28]);
    else vibrate(16);
    const t = setTimeout(() => setPhoneShake((cur) => (cur.key === imp.id ? { key: cur.key, px: 0 } : cur)), 340);
    return () => clearTimeout(t);
  }, [gameSnap?.impact, joinedPlayer, room?.phase]);

  const selectedColorHex = PLAYER_COLORS.find((c) => c.id === colorId)?.hex ?? PLAYER_COLORS[0].hex;

  // ======================================================
  // VIEW A: PHONE JOIN & BESPOKE AVATAR CUSTOMIZER
  // ======================================================
  if (!joinedPlayer || !room) {
    return (
      <div className="relative min-h-viewport theme-christmas text-white flex flex-col justify-between px-4 py-3 max-w-md mx-auto overflow-hidden">
        <img
          src="/art/lobby-christmas.jpg"
          alt=""
          aria-hidden="true"
          className="fixed inset-0 w-full h-full object-cover opacity-55 pointer-events-none"
        />
        <div className="fixed inset-0 bg-gradient-to-b from-slate-950/65 via-slate-950/55 to-slate-950/85 pointer-events-none" />
        <div className="relative z-10 flex flex-col items-center text-center">
          <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black tracking-wider shadow mb-1">
            <Smartphone className="w-3 h-3" />
            <span>WII MOTION PHONE CONTROLLER</span>
          </div>
          <div className="flex items-center gap-2">
            <BrandCrest theme="christmas" size={30} />
            <h1 className="game-logo-text text-2xl tracking-wide">Join PLAYCAST</h1>
          </div>
        </div>

        <form onSubmit={handleJoin} className="relative z-10 glass-dark rounded-[2rem] p-3.5 my-2 space-y-2.5">
          {/* Live Expressive Avatar Preview */}
          <div className="flex justify-center pt-0.5">
            <PlayerAvatar avatarId={avatarId} hatId={hatId} color={selectedColorHex} size={66} bounce />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] font-black uppercase tracking-wider text-amber-200">Room Code</label>
              <input
                data-testid="room-code-input"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                value={roomCode}
                onChange={(e) => {
                  if (isIosDevice) typedOnIosRef.current = true;
                  setRoomCode(e.target.value.toUpperCase().slice(0, 4));
                }}
                placeholder="ABCD"
                className="mt-0.5 w-full px-3 py-2 rounded-xl bg-slate-950/90 border-2 border-amber-300/50 font-arcade text-lg tracking-widest text-center uppercase text-amber-300 focus:outline-none focus:border-amber-300"
              />
            </div>
            <div>
              <label className="text-[10px] font-black uppercase tracking-wider text-amber-200">Your Name</label>
              <input
                data-testid="player-name-input"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                value={name}
                onChange={(e) => {
                  if (isIosDevice) typedOnIosRef.current = true;
                  setName(e.target.value.slice(0, 14));
                }}
                placeholder="e.g. Alex"
                className="mt-0.5 w-full px-3 py-2 rounded-xl bg-slate-950/90 border-2 border-white/25 font-extrabold text-sm focus:outline-none focus:border-sky-300"
              />
            </div>
          </div>

          {/* Vector Character Portrait Picker */}
          <div>
            <div className="text-[10px] font-black uppercase tracking-wider opacity-75 mb-1">Pick Character</div>
            <div className="grid grid-cols-5 gap-1.5">
              {AVATAR_OPTIONS.map((a) => (
                <button
                  type="button"
                  key={a.id}
                  aria-label={a.name}
                  onClick={() => {
                    setAvatarId(a.id);
                    vibrate(10);
                  }}
                  className={`py-1 rounded-xl border transition flex items-center justify-center ${
                    avatarId === a.id
                      ? 'bg-amber-400/25 border-amber-400 scale-105 shadow-md'
                      : 'bg-white/5 border-white/12 hover:bg-white/10'
                  }`}
                >
                  <PlayerAvatar avatarId={a.id} hatId="none" color={selectedColorHex} size={32} />
                </button>
              ))}
            </div>
          </div>

          {/* Holiday Hat Picker */}
          <div>
            <div className="text-[10px] font-black uppercase tracking-wider opacity-75 mb-1">Holiday Hat</div>
            <div className="grid grid-cols-4 gap-1.5">
              {HAT_OPTIONS.map((h) => (
                <button
                  type="button"
                  key={h.id}
                  onClick={() => {
                    setHatId(h.id);
                    vibrate(10);
                  }}
                  className={`py-1.5 px-1.5 rounded-xl text-[11px] font-extrabold border flex items-center justify-center gap-1 transition ${
                    hatId === h.id
                      ? 'bg-rose-500/35 border-rose-300 text-white shadow'
                      : 'bg-white/6 border-white/12 text-slate-200'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/60"
                    style={{ backgroundColor: HAT_DOT_COLORS[h.id] ?? '#FACC15' }}
                  />
                  <span className="truncate">{HAT_SHORT_LABELS[h.id] ?? h.name.split(' ')[0]}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Controller Color Swatches */}
          <div>
            <div className="text-[10px] font-black uppercase tracking-wider opacity-75 mb-1">Controller Color</div>
            <div className="flex justify-between gap-1.5">
              {PLAYER_COLORS.map((c) => (
                <button
                  type="button"
                  key={c.id}
                  onClick={() => {
                    setColorId(c.id);
                    vibrate(10);
                  }}
                  className={`w-8 h-8 rounded-full border-2 transition ${
                    colorId === c.id
                      ? 'border-white scale-110 ring-2 ring-amber-300 shadow-lg'
                      : 'border-white/25 opacity-85'
                  }`}
                  style={{ backgroundColor: c.hex }}
                  aria-label={c.name}
                />
              ))}
            </div>
          </div>

          {joinError && (
            <div className="p-2.5 rounded-xl bg-rose-600/90 text-xs font-bold text-center">{joinError}</div>
          )}

          <button
            type="submit"
            data-testid="join-submit-btn"
            disabled={joining}
            onClick={() => {
              void requestMotionPermissionsFromGesture();
            }}
            className="tactile-btn btn-3d-primary w-full py-3.5 rounded-2xl text-white font-display font-bold text-lg flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Rocket className="w-5 h-5" />
            <span>{joining ? 'Connecting…' : 'JOIN THE GAME!'}</span>
          </button>
        </form>

        <div className="relative z-10 text-center text-[11px] text-amber-100/85 font-bold">
          Enter the 4-letter code shown on the shared screen (TV, laptop, iPad or monitor)
        </div>
      </div>
    );
  }

  // ======================================================
  // VIEW B: ACTIVE PHONE CONTROLLER SHELL
  // ======================================================
  return (
    <div
      key={phoneShake.px > 0 ? undefined : undefined}
      style={
        phoneShake.px > 0
          ? ({ '--phone-shake-px': `${phoneShake.px}px` } as React.CSSProperties)
          : undefined
      }
      className={`h-viewport w-full theme-christmas text-white flex flex-col overflow-hidden max-w-lg mx-auto transition-shadow duration-200 ${
        phoneShake.px > 0 ? 'phone-impact-shake' : ''
      } ${
        hitPulse === 'score'
          ? 'ring-4 ring-inset ring-amber-300 shadow-[inset_0_0_40px_rgba(251,191,36,0.35)]'
          : hitPulse === 'danger'
          ? 'ring-4 ring-inset ring-rose-500 shadow-[inset_0_0_40px_rgba(244,63,94,0.4)]'
          : ''
      }`}
    >
      {/* Persistent Top Controller Strip */}
      <div
        className="px-3.5 py-2.5 flex items-center justify-between border-b border-white/15 shrink-0 relative"
        style={{ background: `linear-gradient(90deg, ${joinedPlayer.colorDark}e6, #0B1528ee)` }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <PlayerAvatar avatarId={joinedPlayer.avatarId} hatId={joinedPlayer.hatId} color={joinedPlayer.color} size={38} />
          <div className="min-w-0">
            <div className="font-display font-black text-base truncate flex items-center gap-1">
              <span>{joinedPlayer.name}</span>
              {joinedPlayer.isVip && <Crown className="w-4 h-4 text-amber-300 shrink-0" />}
            </div>
            <div className="text-[11px] font-bold opacity-85 truncate">
              {myStatus || `Room ${room.code} · ${room.players.length} Players`}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 relative">
          {scorePop && (
            <span className="absolute -left-14 top-0.5 px-2 py-0.5 rounded-full bg-amber-300 text-slate-950 font-display font-black text-xs animate-bounce shadow">
              {scorePop}
            </span>
          )}
          {room.mode === 'practice' && inGame && joinedPlayer.isVip && (
            <button
              type="button"
              data-testid="phone-restart-practice-btn"
              onClick={() => sendControl('control:restart_practice')}
              className="tactile-btn px-2 py-1 rounded-xl bg-emerald-500/30 border border-emerald-300/60 text-[11px] font-black text-emerald-200 flex items-center gap-1"
              title="Restart Practice Drill"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>
          )}
          {inGame && room.phase === 'playing' && (
            <button
              type="button"
              data-testid="phone-pause-btn"
              onClick={() => sendControl('control:toggle_pause')}
              className={`tactile-btn px-2.5 py-1 rounded-xl border text-[11px] font-black flex items-center gap-1 ${
                room.paused || gameSnap?.paused
                  ? 'bg-amber-400 text-slate-950 border-white'
                  : 'bg-white/12 border-white/25 text-white'
              }`}
              title={room.paused || gameSnap?.paused ? 'Resume Game' : 'Pause Game'}
            >
              {room.paused || gameSnap?.paused ? <Play className="w-3.5 h-3.5 fill-current" /> : <Pause className="w-3.5 h-3.5" />}
              <span>{room.paused || gameSnap?.paused ? 'Resume' : 'Pause'}</span>
            </button>
          )}
          {inGame && gameSnap && (
            <HowToPlayButton
              onClick={() => {
                vibrate(12);
                setShowHowTo(true);
              }}
            />
          )}
          <button
            type="button"
            data-testid="motion-lab-btn"
            onClick={() => {
              vibrate(12);
              setShowMotionLab(true);
            }}
            className="tactile-btn px-2.5 py-1 rounded-xl bg-sky-500/25 border border-sky-300/45 text-[11px] font-extrabold flex items-center gap-1"
            title="Calibrate Motion & Gyro"
          >
            <Smartphone className="w-3.5 h-3.5 text-sky-300" />
            <span>Gyro</span>
          </button>
          <div className="px-3 py-1 rounded-xl bg-black/40 border border-white/12 font-display font-black text-sm text-amber-300">
            {myScore} pts
          </div>
          {connected ? <Wifi className="w-4 h-4 text-emerald-400" /> : <WifiOff className="w-4 h-4 text-rose-400" />}
        </div>
      </div>

      {/* Phone Pause Overlay */}
      {inGame && room.phase === 'playing' && (room.paused || gameSnap?.paused) && (
        <div
          data-testid="phone-pause-overlay"
          className="fixed inset-0 z-40 bg-slate-950/88 backdrop-blur-md flex items-center justify-center p-5"
        >
          <div className="w-full max-w-sm rounded-[2rem] glass-dark border-2 border-amber-300/50 p-6 text-center space-y-4 animate-pop-in">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-300 text-slate-950 text-xs font-black uppercase tracking-wider">
              <Pause className="w-3.5 h-3.5" />
              <span>Game Paused</span>
            </div>
            <h2 className="font-arcade text-3xl game-stroke-sm">PAUSED</h2>
            <p className="text-xs font-bold text-white/80">
              {room.pausedBy || gameSnap?.pausedBy ? `Paused by ${room.pausedBy || gameSnap?.pausedBy}` : 'Game is paused'}
            </p>
            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                data-testid="phone-resume-btn"
                onClick={() => sendControl('control:set_paused', { paused: false })}
                className="tactile-btn btn-3d-emerald w-full py-3.5 rounded-2xl font-display font-black text-lg flex items-center justify-center gap-2"
              >
                <Play className="w-5 h-5 fill-current" />
                <span>Resume Game</span>
              </button>
              <button
                type="button"
                onClick={() => setShowMotionLab(true)}
                className="tactile-btn btn-3d-sky w-full py-3 rounded-2xl font-display font-bold text-sm flex items-center justify-center gap-2"
              >
                <Smartphone className="w-4 h-4" />
                <span>Calibrate Motion &amp; Aim</span>
              </button>
              {room.mode === 'coop' && (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    data-testid="phone-pause-save-btn"
                    onClick={() => {
                      vibrate(20);
                      getSocket().emit('control:save_coop', {}, (resp?: { ok?: boolean; error?: string }) => {
                        if (resp?.ok) {
                          setSaveNotice('✓ Saved on TV! Resume anytime from Co-Op Lobby.');
                          setTimeout(() => setSaveNotice(''), 3500);
                        } else if (resp?.error) {
                          setSaveNotice(resp.error);
                          setTimeout(() => setSaveNotice(''), 3500);
                        }
                      });
                    }}
                    className="tactile-btn btn-3d-gold w-full py-3 rounded-2xl font-display font-black text-sm flex items-center justify-center gap-2"
                  >
                    <Save className="w-4 h-4" />
                    <span>Save Co-Op Progress</span>
                  </button>
                  {saveNotice && (
                    <div
                      data-testid="phone-save-notice"
                      className="text-[11px] font-black text-emerald-300 bg-emerald-500/20 border border-emerald-300/45 rounded-xl px-3 py-1.5"
                    >
                      {saveNotice}
                    </div>
                  )}
                </div>
              )}
              {joinedPlayer.isVip && (
                <>
                  <button
                    type="button"
                    data-testid="phone-pause-restart-btn"
                    onClick={() => sendControl('control:restart_game')}
                    className="tactile-btn w-full py-3 rounded-2xl bg-white/12 border border-white/25 font-display font-bold text-sm flex items-center justify-center gap-2"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Restart</span>
                  </button>
                  <button
                    type="button"
                    data-testid="phone-pause-lobby-btn"
                    onClick={() => sendControl('control:return_lobby')}
                    className="tactile-btn w-full py-3 rounded-2xl bg-rose-600/35 border border-rose-400/50 font-display font-bold text-sm flex items-center justify-center gap-2"
                  >
                    <Home className="w-4 h-4" />
                    <span>Exit to Lobby</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      <MotionCalibrationSheet open={showMotionLab} onClose={() => setShowMotionLab(false)} />
      {gameSnap && (
        <HowToPlaySheet
          open={showHowTo && inGame}
          onClose={() => setShowHowTo(false)}
          gameId={gameSnap.gameId}
          onEndGame={
            joinedPlayer.isVip
              ? () => {
                  setShowHowTo(false);
                  sendControl('control:return_lobby');
                }
              : undefined
          }
        />
      )}

      {joinError && (
        <div className="mx-4 mt-2 px-3 py-2 rounded-xl bg-rose-600 text-xs font-bold text-center">{joinError}</div>
      )}

      {/* One-Tap iOS Wii Motion Activation Banner (shown right after clean anti-Undo-Typing reload!) */}
      {boardMotion.status === 'prompt' && room.phase === 'lobby' && (
        <button
          type="button"
          onClick={() => void boardMotion.requestPermission()}
          className="tactile-btn btn-3d-sky mx-4 mt-2.5 py-2.5 px-4 rounded-2xl font-display font-bold text-sm flex items-center justify-center gap-2 animate-pulse"
        >
          <Smartphone className="w-4 h-4" />
          <span>Tap Once to Activate Wii Motion &amp; Gyro!</span>
        </button>
      )}

      {/* 1. LOBBY PHONE SCREEN (Toys + VIP Couch Remote) */}
      {room.phase === 'lobby' && (
        <div className="flex-1 flex flex-col p-4 gap-3 overflow-y-auto">
          {joinedPlayer.isVip && (
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-black/30 border border-white/12">
              <button
                data-testid="phone-practice-tab"
                onClick={() => setVipPanel('practice')}
                className={`py-2 rounded-xl text-xs font-black flex items-center justify-center gap-1 transition ${
                  vipPanel === 'practice' ? 'btn-3d-emerald !transform-none !shadow' : 'opacity-85'
                }`}
              >
                <Target className="w-3.5 h-3.5" />
                <span>Practice</span>
              </button>
              <button
                onClick={() => setVipPanel('remote')}
                className={`py-2 rounded-xl text-xs font-black flex items-center justify-center gap-1 transition ${
                  vipPanel === 'remote' ? 'btn-3d-gold !transform-none !shadow' : 'opacity-85'
                }`}
              >
                <Crown className="w-3.5 h-3.5" />
                <span>VIP Remote</span>
              </button>
              <button
                onClick={() => setVipPanel('toys')}
                className={`py-2 rounded-xl text-xs font-black flex items-center justify-center gap-1 transition ${
                  vipPanel === 'toys' ? 'btn-3d-gold !transform-none !shadow' : 'opacity-85'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Toys</span>
              </button>
            </div>
          )}

          {(!joinedPlayer.isVip || vipPanel === 'toys') && (
            <div className="flex-1 flex flex-col justify-between gap-4">
              <div className="glass-dark rounded-[1.75rem] p-5 text-center">
                <div className="flex justify-center mb-2.5">
                  <PlayerAvatar
                    avatarId={joinedPlayer.avatarId}
                    hatId={joinedPlayer.hatId}
                    color={joinedPlayer.color}
                    size={80}
                    bounce
                  />
                </div>
                <h2 className="font-arcade text-2xl game-stroke-sm">You&apos;re In!</h2>
                <p className="text-xs opacity-90 mt-1 leading-relaxed font-semibold">
                  {joinedPlayer.isVip
                    ? 'Tap Practice above to warm up solo anytime, or VIP Remote when everyone has joined!'
                    : 'Look at the shared screen — waiting for the host to start!'}
                </p>
                {joinedPlayer.isVip && (
                  <button
                    type="button"
                    onClick={() => {
                      if (getMotionStatus() === 'prompt') void requestMotionPermissionsFromGesture();
                      setVipPanel('practice');
                    }}
                    className="tactile-btn btn-3d-emerald w-full mt-3 py-2.5 px-4 rounded-xl font-display font-bold text-sm flex items-center justify-center gap-1.5"
                  >
                    <Target className="w-4 h-4" />
                    <span>Practice Any Game Solo (1–8P)</span>
                  </button>
                )}
              </div>

              <div>
                <div className="text-[11px] font-black uppercase tracking-wider text-amber-200 text-center mb-2">
                  Tap to Toss onto the Big Screen!
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {(
                    [
                      { kind: 'snowball', label: 'Throw Snowball', cls: 'bg-sky-500/25 border-sky-300/40' },
                      { kind: 'confetti', label: 'Pop Confetti', cls: 'bg-rose-500/25 border-rose-300/40' },
                      { kind: 'bell', label: 'Jingle Bell', cls: 'bg-amber-500/25 border-amber-300/40' },
                      { kind: 'star', label: 'Gold Star', cls: 'bg-emerald-500/25 border-emerald-300/40' },
                    ] as Array<{ kind: LobbyReactionEvent['kind']; label: string; cls: string }>
                  ).map((btn) => (
                    <button
                      key={btn.kind}
                      onClick={() => {
                        vibrate(15);
                        getSocket().emit('player:lobby_reaction', { kind: btn.kind });
                      }}
                      className={`tactile-btn py-4 rounded-2xl border font-display font-extrabold text-sm flex flex-col items-center gap-2 shadow-lg ${btn.cls}`}
                    >
                      <ReactionBadgeSvg kind={btn.kind} size={40} />
                      <span>{btn.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {joinedPlayer.isVip && vipPanel === 'practice' && (
            <div className="space-y-3 pb-6">
              <div className="p-3.5 rounded-2xl bg-gradient-to-r from-emerald-600/80 to-teal-700/80 border-2 border-emerald-300/60">
                <div className="font-display font-bold text-base flex items-center gap-1.5">
                  <Target className="w-4 h-4 text-amber-300" />
                  <span>Solo &amp; Warm-Up Practice</span>
                </div>
                <p className="text-[11px] font-bold text-emerald-50 mt-0.5">
                  Tap any of the {GAMES.length} games below for a relaxed 3-minute drill (auto Coach partner if solo!).
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {GAMES.map((g) => (
                  <button
                    key={g.id}
                    data-testid={`phone-practice-${g.id}`}
                    onClick={() => sendControl('control:start_practice', { gameId: g.id as GameId })}
                    className="tactile-btn p-2.5 rounded-xl bg-emerald-500/15 border-2 border-emerald-300/35 flex items-center gap-2 text-left"
                  >
                    <GameEmblem gameId={g.id} size={28} />
                    <div className="min-w-0">
                      <div className="font-extrabold text-xs truncate">{g.title}</div>
                      <div className="text-[10px] font-bold text-emerald-300">
                        {g.supportsMotion ? 'Motion Drill' : 'Practice'}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {joinedPlayer.isVip && vipPanel === 'remote' && (
            <div className="space-y-3 pb-6">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold opacity-80">{room.players.length}/8 Players in Lobby</span>
                <button
                  onClick={() => sendControl('control:add_bot')}
                  className="tactile-btn px-3 py-1.5 rounded-xl bg-emerald-500/25 border border-emerald-400/40 text-xs font-extrabold"
                >
                  + Add AI Bot
                </button>
              </div>

              <div className="p-3 rounded-2xl bg-gradient-to-br from-rose-700/80 via-red-900/85 to-slate-950 border-2 border-rose-300/55 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="text-[10px] font-black uppercase tracking-wider text-amber-300 flex items-center gap-1">
                    <Crosshair className="w-3.5 h-3.5" />
                    <span>Co-Op Campaigns · 1–4 Players</span>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-amber-300 text-slate-950 text-[10px] font-black">NEW</span>
                </div>
                {COOP_GAMES.map((cg) => (
                  <button
                    key={cg.id}
                    data-testid={`remote-coop-${cg.id}`}
                    onClick={() => sendControl('control:start_coop', { gameId: cg.id })}
                    className="tactile-btn btn-3d-primary w-full p-3 rounded-xl text-left flex items-center gap-3"
                  >
                    <GameEmblem gameId={cg.id} size={38} />
                    <div className="min-w-0">
                      <div className="font-display font-black text-base leading-tight">{cg.title}</div>
                      <div className="text-[11px] opacity-90 truncate">{cg.subtitle}</div>
                    </div>
                  </button>
                ))}
              </div>

              <button
                onClick={() => sendControl('control:start_board', { maxTurns: 5 })}
                className="tactile-btn btn-3d-primary w-full p-4 rounded-2xl text-left flex items-center gap-3.5"
              >
                <Die3DSvg value={6} size={42} />
                <div>
                  <div className="font-display font-black text-base">Christmas Party Board (5 Turns)</div>
                  <div className="text-xs opacity-90">Mario Party-style North Pole Star Trail!</div>
                </div>
              </button>

              <button
                data-testid="remote-start-shuffle"
                onClick={() => sendControl('control:start_shuffle')}
                className="tactile-btn btn-3d-sky w-full p-3.5 rounded-2xl text-left flex items-center gap-3.5"
              >
                <Shuffle className="w-8 h-8 shrink-0" />
                <div>
                  <div className="font-display font-black text-base">Party Shuffle</div>
                  <div className="text-xs opacity-90">Random games back to back until you crown a champion.</div>
                </div>
              </button>
              <div className="grid grid-cols-2 gap-2.5">
                {CUPS.map((cup) => (
                  <button
                    key={cup.id}
                    onClick={() => sendControl('control:start_cup', { cupId: cup.id })}
                    className="tactile-btn p-3 rounded-2xl glass-dark text-left flex items-center gap-2.5"
                  >
                    <CupEmblemSvg cupId={cup.id} size={34} />
                    <div className="font-display font-extrabold text-xs leading-tight">{cup.title}</div>
                  </button>
                ))}
              </div>

              <div className="text-xs font-black uppercase tracking-wider opacity-75 pt-2 flex items-center gap-1.5">
                <Gamepad2 className="w-4 h-4 text-sky-400" />
                <span>Quick-Launch Any of {GAMES.length} Games</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {GAMES.map((g) => (
                  <button
                    key={g.id}
                    onClick={() => sendControl('control:start_game', { gameId: g.id as GameId })}
                    className="tactile-btn p-2.5 rounded-xl bg-white/8 border border-white/14 flex items-center gap-2 text-left"
                  >
                    <GameEmblem gameId={g.id} size={28} />
                    <span className="font-bold text-xs truncate">{g.title}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. CUP INTRO PHONE REMOTE */}
      {room.phase === 'cup_intro' && (
        <div data-testid="phone-cup-intro" className="flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col items-center [&>*:first-child]:mt-auto [&>*:last-child]:mb-auto p-6 text-center gap-4">
          <div className="animate-bounce-soft">
            <TrophyCrestSvg size={82} />
          </div>
          <h2 className="font-arcade text-3xl game-stroke-sm">{room.cup?.title}</h2>
          <p className="text-sm font-bold opacity-90">5 epic events ahead — watch the shared screen!</p>
          {joinedPlayer.isVip && (
            <button
              onClick={() => sendControl('control:continue')}
              className="tactile-btn btn-3d-primary w-full py-4 rounded-2xl font-display font-black text-xl flex items-center justify-center gap-2"
            >
              <Rocket className="w-5 h-5" />
              <span>START EVENT #1</span>
            </button>
          )}
          {joinedPlayer.isVip && (
            <button
              data-testid="remote-cup-back"
              onClick={() => sendControl('control:return_lobby')}
              className="tactile-btn w-full py-3 rounded-2xl bg-white/10 border border-white/15 text-sm font-bold flex items-center justify-center gap-2"
            >
              <Home className="w-4 h-4" />
              <span>Back to Lobby</span>
            </button>
          )}
        </div>
      )}

      {/* 3. CHRISTMAS BOARD MODE CONTROLLER (Sculpted 3D Shake-to-Roll Die!) */}
      {room.phase === 'board' && room.board && (
        <div data-testid="phone-board" className="controller-surface flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col justify-between p-5 gap-4">
          <div className="glass-dark rounded-2xl p-4 flex items-center justify-around text-center">
            <div>
              <div className="text-[11px] opacity-70 font-black tracking-wider">STARS</div>
              <div className="font-display font-black text-2xl text-amber-400 flex items-center justify-center gap-1 mt-0.5">
                <GoldStarSvg size={20} />
                <span>{room.board.players[joinedPlayer.id]?.stars ?? 0}</span>
              </div>
            </div>
            <div>
              <div className="text-[11px] opacity-70 font-black tracking-wider">COINS</div>
              <div className="font-display font-black text-2xl text-sky-400 flex items-center justify-center gap-1 mt-0.5">
                <GoldCoinSvg size={20} />
                <span>{room.board.players[joinedPlayer.id]?.coins ?? 0}</span>
              </div>
            </div>
            <div>
              <div className="text-[11px] opacity-70 font-black tracking-wider">TURN</div>
              <div className="font-display font-black text-2xl mt-0.5">
                {room.board.turn}/{room.board.maxTurns}
              </div>
            </div>
          </div>

          {room.board.subPhase === 'star_offer' && room.board.pendingStarBuyerId === joinedPlayer.id ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-4 text-center">
              <div className="animate-bounce-soft">
                <GoldStarSvg size={88} />
              </div>
              <h2 className="font-display text-3xl font-black text-amber-300">BUY GOLDEN STAR?</h2>
              <p className="text-sm opacity-85">Costs {room.board.starCost} Coins!</p>
              <div className="grid grid-cols-2 gap-3 w-full">
                <button
                  onClick={() => {
                    vibrate([25, 30, 50]);
                    getSocket().emit('board:star_decision', { buy: true });
                  }}
                  className="tactile-btn btn-3d-gold py-5 rounded-2xl font-display font-black text-xl"
                >
                  YES, BUY STAR!
                </button>
                <button
                  onClick={() => getSocket().emit('board:star_decision', { buy: false })}
                  className="tactile-btn py-5 rounded-2xl bg-white/15 border border-white/20 font-display font-bold text-lg"
                >
                  Save Coins
                </button>
              </div>
            </div>
          ) : room.board.subPhase === 'rolling' && room.board.activeRollerId === joinedPlayer.id ? (
            <button
              data-testid="board-roll-btn"
              onClick={() => {
                vibrate([25, 25, 35]);
                getSocket().emit('board:roll');
              }}
              className="tactile-btn relative overflow-hidden flex-1 rounded-[2rem] bg-gradient-to-b from-amber-400 via-amber-500 to-orange-600 text-slate-950 border-2 border-amber-100 shadow-[0_8px_0_#9A3412,0_20px_44px_rgba(245,158,11,0.45)] font-display font-black text-3xl flex flex-col items-center justify-center gap-3 p-6 text-center"
            >
              <div className="w-36 h-36 rounded-full bg-white/25 border-2 border-white/50 flex items-center justify-center shadow-inner animate-bounce-soft">
                <Die3DSvg value={6} size={92} className="drop-shadow-xl" />
              </div>
              <span className="drop-shadow-sm">SHAKE PHONE TO ROLL!</span>
              <span className="text-xs font-black px-3.5 py-1.5 rounded-full bg-slate-950/15 inline-flex items-center gap-1.5">
                <Dice5 className="w-4 h-4" />
                <span>{boardMotion.status === 'enabled' ? 'Shake like dice (or tap)' : 'Tap to roll the 3D die'}</span>
              </span>
            </button>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center gap-3 opacity-90">
              <BrandCrest theme="christmas" size={76} />
              <div className="font-arcade text-2xl game-stroke-sm">Watch the Board!</div>
              <p className="text-sm opacity-75">
                {room.board.subPhase === 'pre_minigame'
                  ? 'Minigame starting in a moment — get ready!'
                  : `${
                      room.players.find((p) => p.id === room.board?.activeRollerId)?.name ?? 'Another player'
                    } is taking their turn…`}
              </p>
            </div>
          )}
          {joinedPlayer.isVip && (
            <button
              data-testid="remote-board-exit"
              onClick={() => sendControl('control:return_lobby')}
              className="tactile-btn self-center px-4 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-bold flex items-center gap-1.5 opacity-85"
            >
              <Home className="w-3.5 h-3.5" />
              <span>End board &amp; back to lobby</span>
            </button>
          )}
        </div>
      )}

      {/* 4. ACTIVE GAME BESPOKE CONTROLLER */}
      {(room.phase === 'game_intro' || room.phase === 'playing') &&
        gameSnap &&
        (joinedPlayer.id in gameSnap.scores ? (
          <GameControllerPad player={joinedPlayer} snapshot={gameSnap} sendInput={sendInput} />
        ) : (
          // Joined while a game was already running: say so, instead of showing controls that do nothing.
          <div
            data-testid="late-joiner-card"
            className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3"
          >
            <div className="px-4 py-1.5 rounded-full bg-amber-400/20 border border-amber-300/40 text-amber-200 text-xs font-black uppercase tracking-wider">
              Game in progress
            </div>
            <h2 className="font-display text-2xl font-black">You&rsquo;re in for the next one!</h2>
            <p className="text-sm font-semibold opacity-80 max-w-xs">
              This round started before you joined. Watch the big screen, your controller wakes up as soon as the
              next game begins.
            </p>
          </div>
        ))}

      {/* 5. RESULTS PHONE SCREEN + VIP REMOTE */}
      {(room.phase === 'game_results' || room.phase === 'mode_results') && (
        <div data-testid="phone-results" className="flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col items-center [&>*:first-child]:mt-auto [&>*:last-child]:mb-auto p-6 text-center gap-5">
          {(() => {
            const myEntry = room.lastGameResults?.entries.find((e) => e.playerId === joinedPlayer.id);
            const myMode = room.modeResults?.standings.find((s) => s.playerId === joinedPlayer.id);
            if (!myMode && !myEntry) {
              // Joined part-way through: there is no result for this player, so do not invent a rank.
              return (
                <>
                  <h2 className="font-display text-3xl font-black">You&rsquo;re in!</h2>
                  <p className="text-base font-bold text-amber-300">You play from the next game.</p>
                </>
              );
            }
            const rank = myMode?.rank ?? myEntry?.rank ?? 1;
            return (
              <>
                <div className="animate-bounce-soft">
                  <MedalSvg rank={rank} size={88} />
                </div>
                <h2 className="font-display text-4xl font-black">Rank #{rank}!</h2>
                <p className="text-base font-bold text-amber-300">
                  {myMode
                    ? `${myMode.primaryScore} ${myMode.primaryLabel}`
                    : myEntry?.statText ?? 'Great match!'}
                </p>
              </>
            );
          })()}

          {joinedPlayer.isVip ? (
            <div data-testid="remote-results" className="w-full space-y-2.5 mt-2">
              {room.phase === 'game_results' && (room.mode === 'quickplay' || room.mode === 'practice' || room.mode === 'coop') ? (
                <>
                  <button
                    data-testid="remote-replay"
                    onClick={() => sendControl('control:replay')}
                    className="tactile-btn btn-3d-primary w-full py-4 rounded-2xl text-white font-display font-black text-xl flex items-center justify-center gap-2"
                  >
                    <RotateCcw className="w-5 h-5" />
                    <span>{room.mode === 'practice' ? 'Practice Again' : 'Play Again'}</span>
                  </button>
                  <button
                    data-testid="remote-lobby"
                    onClick={() => sendControl('control:return_lobby')}
                    className="tactile-btn w-full py-3.5 rounded-2xl bg-white/15 border border-white/20 font-bold flex items-center justify-center gap-2"
                  >
                    <Home className="w-4 h-4" />
                    <span>Pick Another Game</span>
                  </button>
                </>
              ) : room.phase === 'mode_results' ? (
                <button
                  data-testid="remote-lobby"
                  onClick={() => sendControl('control:continue')}
                  className="tactile-btn btn-3d-primary w-full py-4 rounded-2xl text-white font-display font-black text-xl flex items-center justify-center gap-2"
                >
                  <Home className="w-5 h-5" />
                  <span>Back to Party Lobby</span>
                </button>
              ) : (
                <>
                  <button
                    data-testid="remote-continue"
                    onClick={() => sendControl('control:continue')}
                    className="tactile-btn btn-3d-primary w-full py-4 rounded-2xl text-white font-display font-black text-xl"
                  >
                    {room.mode === 'board'
                      ? room.board?.subPhase === 'finished'
                        ? 'Reveal Final Podium'
                        : 'Back to the Board →'
                      : room.mode === 'cup'
                      ? room.cup && room.cup.currentIndex >= room.cup.gameIds.length
                        ? 'Reveal Final Podium'
                        : 'Next Cup Event →'
                      : 'Next Random Game →'}
                  </button>
                  {room.mode === 'shuffle' && (
                    <button
                      data-testid="remote-end-shuffle"
                      onClick={() => sendControl('control:end_shuffle')}
                      className="tactile-btn btn-3d-gold w-full py-3.5 rounded-2xl font-display font-black text-base"
                    >
                      End &amp; Crown Champion
                    </button>
                  )}
                  <button
                    data-testid="remote-lobby"
                    onClick={() => sendControl('control:return_lobby')}
                    className="tactile-btn w-full py-3 rounded-2xl bg-white/10 border border-white/15 text-sm font-bold flex items-center justify-center gap-2"
                  >
                    <Home className="w-4 h-4" />
                    <span>Back to Lobby</span>
                  </button>
                </>
              )}
            </div>
          ) : (
            <p className="text-xs font-bold opacity-80">Check out the podium on the big screen!</p>
          )}
        </div>
      )}
    </div>
  );
};
