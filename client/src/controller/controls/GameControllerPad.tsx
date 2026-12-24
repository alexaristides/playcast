import React, { useEffect, useRef, useState } from 'react';
import { GAME_MAP } from '@shared/games';
import type { GameSnapshot, PlayerInputPacket, PlayerProfile } from '@shared/types';
import { Crosshair, Hand, Smartphone } from 'lucide-react';
import type { SwingProfile, SwingResult } from '../motionEngine';
import { useMotionController, vibrate } from '../useMotion';
import { VirtualJoystick } from './VirtualJoystick';

interface GameControllerPadProps {
  player: PlayerProfile;
  snapshot: GameSnapshot;
  sendInput: (packet: PlayerInputPacket) => void;
}

const LAYOUT_TO_PROFILE: Partial<Record<string, SwingProfile>> = {
  bowling: 'bowling',
  tennis: 'tennis',
  golf: 'golf',
  swing: 'bat',
  fishing: 'fishing',
  reflex: 'reflex',
  tug: 'tug',
  steer: 'generic',
  chimney: 'generic',
};

const MOTION_FIRST_LAYOUTS = new Set([
  'bowling',
  'tennis',
  'golf',
  'swing',
  'fishing',
  'tug',
  'reflex',
  'steer',
  'chimney',
]);

export const GameControllerPad: React.FC<GameControllerPadProps> = ({ player, snapshot, sendInput }) => {
  const def = GAME_MAP[snapshot.gameId];
  const layout = def.controllerLayout;
  const isMotionFirst = MOTION_FIRST_LAYOUTS.has(layout);

  // Motion-first by default for all Wii Sports & motion games! Users without sensors can toggle touch fallback.
  const [touchFallback, setTouchFallback] = useState(false);
  const [holdingGrip, setHoldingGrip] = useState(false);
  const holdingGripRef = useRef(false);
  holdingGripRef.current = holdingGrip;

  // Local states
  const [bowlAim, setBowlAim] = useState(0);
  const [bowlSpin, setBowlSpin] = useState(0);
  const swipeStartRef = useRef<{ x: number; y: number; t: number } | null>(null);

  const [tennisDir, setTennisDir] = useState(0);
  const [lastSwingFeedback, setLastSwingFeedback] = useState('');

  const [archeryAim, setArcheryAim] = useState({ x: 0, y: 0 });
  const [archeryGyroOn, setArcheryGyroOn] = useState(true);
  const archeryPointerRef = useRef<number | null>(null);
  const [drawingBow, setDrawingBow] = useState(false);
  const [bowTension, setBowTension] = useState(0);

  const [golfAngle, setGolfAngle] = useState(0);
  const [golfPower, setGolfPower] = useState(0.68);
  const golfDirRef = useRef(1);

  const [steerVal, setSteerVal] = useState(0);
  const touchSteeringRef = useRef(false);
  const [rhythmFlash, setRhythmFlash] = useState<number | null>(null);
  const [memFlash, setMemFlash] = useState<number | null>(null);

  // Reset touch fallback cleanly on new game
  useEffect(() => {
    setTouchFallback(false);
    setHoldingGrip(false);
    setLastSwingFeedback('');
  }, [snapshot.gameId]);

  // Smooth oscillating power bar (touch fallback Golf) + Bow draw tension
  useEffect(() => {
    if ((layout !== 'golf' || !touchFallback) && !drawingBow) return;
    const id = setInterval(() => {
      if (drawingBow) {
        setBowTension((t) => Math.min(1, Number((t + 0.06).toFixed(2))));
      }
      if (layout === 'golf' && touchFallback) {
        setGolfPower((prev) => {
          let next = prev + golfDirRef.current * 0.045;
          if (next >= 1.0) {
            next = 1.0;
            golfDirRef.current = -1;
          } else if (next <= 0.34) {
            next = 0.34;
            golfDirRef.current = 1;
          }
          return Number(next.toFixed(2));
        });
      }
    }, 55);
    return () => clearInterval(id);
  }, [layout, drawingBow, touchFallback]);

  const showSwingFlash = (msg: string) => {
    setLastSwingFeedback(msg);
    setTimeout(() => setLastSwingFeedback(''), 1100);
  };

  const wantsMotion = isMotionFirst || layout === 'archery';
  const motionProfile: SwingProfile = LAYOUT_TO_PROFILE[layout] ?? 'generic';

  const handleFusedSwing = (res: SwingResult) => {
    if (layout === 'bowling') {
      const effectiveSpin = Math.abs(res.spin) > 0.14 ? res.spin : bowlSpin;
      const angle = Math.max(-0.45, Math.min(0.45, res.direction * 0.42));
      sendInput({ type: 'throw', power: res.power, angle, spin: effectiveSpin });
      showSwingFlash(
        `🎳 ROLLED! ${Math.round(res.power * 100)}% Power · ${
          effectiveSpin < -0.2 ? 'Left Hook' : effectiveSpin > 0.2 ? 'Right Hook' : 'Straight'
        }`
      );
      setHoldingGrip(false);
    } else if (layout === 'tennis') {
      const dir = Math.abs(res.direction) > 0.18 ? res.direction : tennisDir;
      sendInput({ type: 'swing', dir, lob: res.isLob });
      showSwingFlash(
        res.isLob
          ? '🌈 HIGH LOB!'
          : res.kind === 'tennis_forehand'
          ? `🎾 FOREHAND! ${Math.round(res.power * 100)}%`
          : `🎾 BACKHAND! ${Math.round(res.power * 100)}%`
      );
    } else if (layout === 'golf') {
      sendInput({ type: 'shoot', angle: golfAngle, power: res.power });
      showSwingFlash(`⛳ SWING! ${Math.round(res.power * 100)}% Power`);
      setHoldingGrip(false);
    } else if (layout === 'swing') {
      sendInput({ type: 'swing' });
      showSwingFlash(`⚾ BAT WHIP! ${Math.round(res.power * 100)}%`);
    } else if (layout === 'tug') {
      sendInput({ type: 'pull' });
      showSwingFlash('🚀 YANK PULL!');
    } else if (layout === 'fishing') {
      sendInput({ type: 'action' });
      showSwingFlash('🎣 ROD MOTION!');
    } else if (layout === 'reflex') {
      sendInput({ type: 'draw' });
      showSwingFlash('⚡ QUICK DRAW!');
    } else if (layout === 'steer') {
      sendInput({ type: 'turbo' });
      showSwingFlash('🔥 TURBO FLICK!');
    } else if (layout === 'chimney') {
      sendInput({ type: 'drop' });
      showSwingFlash('🎁 GIFT DROPPED!');
    }
  };

  const motion = useMotionController({
    enabled: wantsMotion && snapshot.phase === 'playing',
    profile: motionProfile,
    onSwing: handleFusedSwing,
    onTilt: (tilt) => {
      if (layout === 'bowling' && !touchFallback) {
        const nextAim = Math.max(-0.65, Math.min(0.65, tilt.steerX * 0.65));
        setBowlAim(Number(nextAim.toFixed(2)));
        sendInput({ type: 'aim', x: nextAim, spin: bowlSpin });
      } else if (layout === 'golf' && !touchFallback) {
        const nextAng = Math.max(-0.65, Math.min(0.65, tilt.steerX * 0.65));
        setGolfAngle(Number(nextAng.toFixed(2)));
        sendInput({ type: 'aim', angle: nextAng, power: 0.72 });
      } else if ((layout === 'steer' || layout === 'chimney') && !touchSteeringRef.current) {
        setSteerVal(tilt.steerX);
        sendInput({ type: 'steer', x: tilt.steerX });
      } else if (layout === 'archery' && archeryGyroOn) {
        const nx = Math.max(-0.92, Math.min(0.92, tilt.steerX * 0.92));
        const ny = Math.max(-0.82, Math.min(0.82, tilt.aimY * 0.82));
        setArcheryAim({ x: nx, y: ny });
        sendInput({ type: 'aim', x: nx, y: ny, drawing: drawingBow, tension: bowTension });
      }
    },
  });

  useEffect(() => {
    if (snapshot.phase === 'playing' && wantsMotion) {
      motion.recenter();
    }
  }, [snapshot.phase, snapshot.gameId]);

  // Helper bar at bottom of all motion-first controllers
  const renderMotionFooter = () => (
    <div className="flex items-center justify-between gap-2 pt-1 text-[11px] font-bold">
      <div className="flex items-center gap-1.5">
        {motion.status === 'prompt' ? (
          <button
            type="button"
            data-testid="enable-motion-inline-btn"
            onClick={motion.requestPermission}
            className="px-3 py-1.5 rounded-xl bg-sky-500 text-white font-extrabold animate-pulse"
          >
            📱 Tap to Enable Motion
          </button>
        ) : (
          <span className="px-2.5 py-1 rounded-xl bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 flex items-center gap-1">
            <Smartphone className="w-3.5 h-3.5" />
            <span>{motion.sensorAlive ? 'Wii Motion Live' : 'Motion Ready'}</span>
          </span>
        )}
        <button
          type="button"
          data-testid="recenter-inline-btn"
          onClick={motion.recenter}
          className="px-2.5 py-1 rounded-xl bg-white/10 border border-white/15 flex items-center gap-1"
        >
          <Crosshair className="w-3 h-3" />
          <span>Zero</span>
        </button>
      </div>

      <button
        type="button"
        data-testid="toggle-touch-mode-btn"
        onClick={() => {
          vibrate(10);
          setTouchFallback((v) => !v);
        }}
        className="px-2.5 py-1 rounded-xl bg-white/8 border border-white/15 opacity-75 hover:opacity-100 flex items-center gap-1"
      >
        <Hand className="w-3 h-3" />
        <span>{touchFallback ? 'Wii Motion' : 'Touch Backup'}</span>
      </button>
    </div>
  );

  if (snapshot.phase === 'intro') {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-center p-6 gap-4">
        <div className="text-7xl animate-bounce-soft">{def.icon}</div>
        <h2 className="font-display text-3xl font-black">{def.title}</h2>
        <p className="text-sm opacity-85 max-w-xs font-medium">{def.controlsSummary}</p>
        <div className="px-6 py-3 rounded-2xl bg-amber-400 text-slate-950 font-display font-black text-xl">
          Starting in {Math.max(1, Math.ceil(snapshot.introRemaining))}…
        </div>
        {wantsMotion && motion.status === 'prompt' && (
          <button
            onClick={motion.requestPermission}
            className="tactile-btn px-5 py-3 rounded-2xl bg-sky-500 text-white font-display font-black text-sm shadow-lg animate-pulse"
          >
            📱 Enable Wii Motion &amp; Gyro!
          </button>
        )}
      </div>
    );
  }

  // ======================================================
  // 1. WII SPORTS BOWLING — MOTION-FIRST (Hold Grip & Swing Forward!)
  // ======================================================
  if (layout === 'bowling') {
    const lanes = (snapshot.state.lanes as Array<Record<string, unknown>>) || [];
    const myLane = lanes.find((l) => l.playerId === player.id);
    const pins = (myLane?.pins as Array<{ standing: boolean }>) || [];
    const standingPins = pins.filter((p) => p.standing).length;
    const isRolling = Boolean((myLane?.ball as { active?: boolean } | undefined)?.active);
    const isDone = Boolean(myLane?.done);

    return (
      <div className="controller-surface flex-1 flex flex-col justify-between p-4 gap-3">
        {/* Live Frame + Mini 10-Pin Rack + Lane Position Indicator */}
        <div className="bg-white/10 rounded-2xl p-3 border border-white/15 space-y-2">
          <div className="flex items-center justify-between text-xs font-extrabold">
            <span className="text-amber-300">
              FRAME {String(myLane?.frame ?? 1)}/4 · BALL {String(myLane?.ballInFrame ?? 1)}
            </span>
            <span className="text-sky-300">🎳 {standingPins} Pins Up</span>
          </div>

          {/* Live 10-Pin Triangle Diagram so players see exact spare pins right on their phone! */}
          {!touchFallback && pins.length > 0 && (
            <div className="flex flex-col items-center gap-0.5 py-0.5">
              {[[7, 8, 9, 10], [4, 5, 6], [2, 3], [1]].map((row, rIdx) => (
                <div key={rIdx} className="flex items-center gap-2">
                  {row.map((pinId) => {
                    const pObj = (pins as Array<{ id?: number; standing: boolean }>).find((x) => x.id === pinId);
                    const up = Boolean(pObj?.standing);
                    return (
                      <span
                        key={pinId}
                        className={`w-2.5 h-2.5 rounded-full border transition ${
                          up ? 'bg-white border-rose-400 shadow' : 'bg-white/10 border-white/15 scale-75'
                        }`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          )}

          {/* Visual Lane Aim Bar */}
          <div className="relative h-3 rounded-full bg-slate-900 border border-white/20 overflow-hidden">
            <div
              className="absolute top-0 bottom-0 w-6 -ml-3 rounded-full bg-amber-400 shadow"
              style={{ left: `${50 + bowlAim * 65}%` }}
            />
          </div>

          {touchFallback && (
            <>
              <input
                data-testid="bowling-aim-slider"
                type="range"
                min={-0.65}
                max={0.65}
                step={0.05}
                value={bowlAim}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setBowlAim(v);
                  sendInput({ type: 'aim', x: v, spin: bowlSpin });
                }}
                className="w-full accent-amber-400 h-3"
              />
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'left', label: '↩ Left Hook', val: -0.75 },
                  { id: 'straight', label: '⬆ Straight', val: 0 },
                  { id: 'right', label: 'Right Hook ↪', val: 0.75 },
                ].map((s) => (
                  <button
                    key={s.id}
                    data-testid={`bowling-spin-${s.id}`}
                    onClick={() => {
                      setBowlSpin(s.val);
                      sendInput({ type: 'aim', x: bowlAim, spin: s.val });
                      vibrate(12);
                    }}
                    className={`py-1.5 rounded-xl text-xs font-extrabold border ${
                      bowlSpin === s.val ? 'bg-amber-400 text-slate-950 border-yellow-200' : 'bg-white/10 border-white/15'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Center Wii Motion Bowling Grip OR Touch Swipe Fallback */}
        {!touchFallback ? (
          <div
            data-testid="bowling-motion-grip"
            onPointerDown={() => {
              if (isRolling || isDone) return;
              setHoldingGrip(true);
              vibrate(18);
            }}
            onPointerUp={() => setHoldingGrip(false)}
            onPointerCancel={() => setHoldingGrip(false)}
            className={`flex-1 rounded-[2rem] border-4 flex flex-col items-center justify-center text-center p-6 transition shadow-2xl ${
              isDone
                ? 'bg-emerald-500/20 border-emerald-300/60'
                : isRolling
                ? 'bg-sky-500/20 border-sky-300/60'
                : holdingGrip
                ? 'bg-gradient-to-b from-amber-400/35 via-orange-500/30 to-rose-600/40 border-amber-300 scale-[0.98]'
                : 'bg-gradient-to-b from-slate-800/80 to-slate-900/90 border-white/25'
            }`}
          >
            {/* Live Swing Velocity Ring */}
            <div className="relative w-36 h-36 rounded-full border-4 border-white/20 flex items-center justify-center mb-3">
              <div
                className="absolute inset-0 rounded-full border-4 border-amber-400 transition-transform duration-75"
                style={{ transform: `scale(${0.65 + motion.liveIntensity * 0.55})`, opacity: 0.35 + motion.liveIntensity * 0.65 }}
              />
              <span className="text-6xl">🎳</span>
            </div>
            <div className="font-display text-2xl font-black">
              {isDone
                ? 'ALL 4 FRAMES DONE! 🏆'
                : isRolling
                ? 'ROLLING DOWN ALLEY…'
                : holdingGrip
                ? 'SWING ARM FORWARD NOW!!'
                : 'HOLD & SWING TO BOWL'}
            </div>
            <p className="text-xs opacity-85 mt-1.5 max-w-xs">
              {lastSwingFeedback ||
                (myLane?.banner ? String(myLane.banner) : 'Tilt phone left/right to aim · Twist wrist on swing for curved hook!')}
            </p>
          </div>
        ) : (
          <div
            data-testid="bowling-swipe-pad"
            onPointerDown={(e) => {
              swipeStartRef.current = { x: e.clientX, y: e.clientY, t: Date.now() };
            }}
            onPointerUp={(e) => {
              const st = swipeStartRef.current;
              swipeStartRef.current = null;
              if (!st || isRolling || isDone) return;
              const dy = st.y - e.clientY;
              const dx = e.clientX - st.x;
              const dt = Math.max(80, Date.now() - st.t);
              const power = dy > 25 ? Math.min(1, Math.max(0.48, dy / (dt * 0.85))) : 0.86;
              const angle = Math.max(-0.45, Math.min(0.45, dx / 260));
              vibrate(30);
              sendInput({ type: 'throw', power, angle, spin: bowlSpin });
            }}
            className="flex-1 rounded-3xl bg-gradient-to-b from-amber-500/25 via-orange-500/20 to-rose-600/30 border-2 border-dashed border-amber-300/60 flex flex-col items-center justify-center text-center p-5"
          >
            <div className="text-5xl mb-2">🎳</div>
            <div className="font-display text-2xl font-black">SWIPE UP TO BOWL!</div>
            <p className="text-xs opacity-80 mt-1">Touch Backup Mode</p>
          </div>
        )}

        {renderMotionFooter()}
      </div>
    );
  }

  // ======================================================
  // 2. WII SPORTS TENNIS — PURE MOTION RACKET!
  // ======================================================
  if (layout === 'tennis') {
    const ball = snapshot.state.ball as { targetPlayerId?: string; inWindow?: boolean; sweetSpot?: boolean } | undefined;
    const players = (snapshot.state.players as Array<Record<string, unknown>>) || [];
    const me = players.find((p) => p.playerId === player.id);
    const myTeam = Number(me?.side ?? 0) === 0 ? 'TEAM A (NEAR COURT) 🔴' : 'TEAM B (FAR COURT) 🔵';
    const isMyBall = ball?.targetPlayerId === player.id;
    const isSweet = isMyBall && Boolean(ball?.sweetSpot);
    const isHot = isMyBall && Boolean(ball?.inWindow);

    return (
      <div className="controller-surface flex-1 flex flex-col justify-between p-4 gap-3">
        <div className="text-center text-xs font-extrabold py-1.5 px-3 rounded-xl bg-white/10 border border-white/15">
          {myTeam}
        </div>

        {!touchFallback ? (
          <div
            data-testid="tennis-motion-racket"
            className={`flex-1 rounded-[2rem] border-4 flex flex-col items-center justify-center text-center p-6 shadow-2xl transition ${
              isSweet
                ? 'bg-gradient-to-br from-yellow-300 via-amber-400 to-orange-500 text-slate-950 border-white animate-pulse'
                : isHot
                ? 'bg-gradient-to-br from-emerald-400 to-teal-500 text-slate-950 border-white'
                : isMyBall
                ? 'bg-gradient-to-br from-emerald-700 to-teal-900 text-white border-emerald-300'
                : 'bg-gradient-to-b from-slate-800/80 to-slate-900/90 text-white border-white/20'
            }`}
          >
            {/* Dynamic Tennis Racket Graphic Rotating with Live Wrist Roll! */}
            <div
              className="mb-3 transition-transform duration-75"
              style={{ transform: `rotate(${motion.liveTilt.rawRollDeg * 0.8}deg) scale(${1 + motion.liveIntensity * 0.28})` }}
            >
              <span className="text-7xl drop-shadow-xl">🎾</span>
            </div>
            <div className="font-display text-3xl font-black">
              {isSweet ? 'SWING RACKET NOW!! 🔥' : isHot ? 'SWING NOW!!' : isMyBall ? 'BALL INCOMING…' : 'HOLD LIKE A RACKET'}
            </div>
            <p className="text-xs font-bold opacity-85 mt-2 max-w-xs">
              {lastSwingFeedback ||
                (me?.lastCallout
                  ? String(me.lastCallout)
                  : 'Swing Forehand (Right) · Backhand (Left) · Flick Up for High Lob!')}
            </p>
            {/* Live Swing Arc Bar */}
            <div className="w-48 h-2.5 rounded-full bg-black/30 overflow-hidden mt-4 border border-white/25">
              <div
                className="h-full bg-white transition-all duration-75"
                style={{ width: `${Math.round(motion.liveIntensity * 100)}%` }}
              />
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col gap-3">
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'left', label: '↖ CROSS LEFT', val: -0.9 },
                { id: 'center', label: '⬆ CENTER', val: 0 },
                { id: 'right', label: 'CROSS RIGHT ↗', val: 0.9 },
              ].map((d) => (
                <button
                  key={d.id}
                  data-testid={`tennis-dir-${d.id}`}
                  onClick={() => {
                    setTennisDir(d.val);
                    vibrate(10);
                  }}
                  className={`py-3 rounded-2xl text-xs font-extrabold border ${
                    tennisDir === d.val ? 'bg-emerald-400 text-slate-950 border-white' : 'bg-white/10 border-white/15'
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
            <button
              data-testid="primary-action-btn"
              onPointerDown={() => {
                vibrate(isSweet ? [20, 20, 40] : 18);
                sendInput({ type: 'swing', dir: tennisDir });
              }}
              className="tactile-btn flex-1 rounded-3xl border-4 bg-emerald-500 text-slate-950 border-white font-display text-3xl font-black"
            >
              🎾 SWING!
            </button>
            <button
              data-testid="tennis-lob-btn"
              onPointerDown={() => sendInput({ type: 'swing', dir: tennisDir, lob: true })}
              className="tactile-btn py-3 rounded-2xl bg-sky-500/30 border border-sky-300/40 font-display font-extrabold text-sm"
            >
              🌈 HIGH LOB
            </button>
          </div>
        )}

        {renderMotionFooter()}
      </div>
    );
  }

  // ======================================================
  // 3. ALPINE ARCHERY — GYRO BOW SCOPE + DRAW STRING
  // ======================================================
  if (layout === 'archery') {
    const archers = (snapshot.state.archers as Array<Record<string, unknown>>) || [];
    const me = archers.find((a) => a.playerId === player.id);
    const arrowsLeft = Number(me?.arrowsLeft ?? 2);
    const wind = (snapshot.state.wind as { x: number; y: number } | undefined) ?? { x: 0, y: 0 };

    const updateCrosshair = (e: React.PointerEvent<HTMLDivElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const nx = Math.max(-0.95, Math.min(0.95, ((e.clientX - rect.left) / rect.width) * 2 - 1));
      const ny = Math.max(-0.85, Math.min(0.85, ((e.clientY - rect.top) / rect.height) * 2 - 1));
      setArcheryAim({ x: nx, y: ny });
      sendInput({ type: 'aim', x: nx, y: ny, drawing: drawingBow, tension: bowTension });
    };

    return (
      <div className="controller-surface flex-1 flex flex-col p-4 gap-3">
        <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-extrabold gap-2">
          <span>ROUND {String(snapshot.state.round ?? 1)}/3 · {'🏹'.repeat(Math.max(0, arrowsLeft)) || 'Done'}</span>
          <button
            type="button"
            onClick={() => {
              const next = !archeryGyroOn;
              setArcheryGyroOn(next);
              if (next) motion.recenter();
              vibrate(12);
            }}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border ${
              archeryGyroOn ? 'bg-amber-400 text-slate-950 border-white' : 'bg-white/10 border-white/20'
            }`}
          >
            {archeryGyroOn ? '🎯 Gyro Scope ON' : '✋ Touch Drag'}
          </button>
          <span className="text-sky-300">
            WIND {wind.x >= 0 ? '→' : '←'} {Math.round(Math.abs(wind.x) * 100)}
          </span>
        </div>

        <div
          data-testid="archery-aim-pad"
          onPointerDown={(e) => {
            archeryPointerRef.current = e.pointerId;
            e.currentTarget.setPointerCapture(e.pointerId);
            updateCrosshair(e);
          }}
          onPointerMove={(e) => {
            if (archeryPointerRef.current === e.pointerId) updateCrosshair(e);
          }}
          onPointerUp={(e) => {
            if (archeryPointerRef.current === e.pointerId) archeryPointerRef.current = null;
          }}
          className="relative flex-1 rounded-3xl bg-sky-950/70 border-2 border-sky-400/40 overflow-hidden flex items-center justify-center"
        >
          <div className="text-xs font-bold opacity-60 pointer-events-none text-center px-4">
            {archeryGyroOn ? 'TILT PHONE LIKE A BOW SCOPE TO AIM (OR DRAG)' : 'DRAG TO AIM CROSSHAIR ON TV'}
          </div>
          <div
            className="absolute w-10 h-10 -ml-5 -mt-5 rounded-full border-4 border-amber-400 pointer-events-none"
            style={{
              left: `${(archeryAim.x + 1) * 50}%`,
              top: `${(archeryAim.y + 1) * 50}%`,
            }}
          />
        </div>

        <button
          data-testid="primary-action-btn"
          disabled={arrowsLeft <= 0}
          onPointerDown={() => {
            setDrawingBow(true);
            setBowTension(0.78);
            vibrate(15);
          }}
          onPointerUp={() => {
            const t = Math.max(0.78, bowTension);
            setDrawingBow(false);
            setBowTension(0);
            vibrate(30);
            sendInput({ type: 'shoot', x: archeryAim.x, y: archeryAim.y, tension: t });
          }}
          className="tactile-btn py-5 rounded-3xl bg-gradient-to-r from-amber-400 to-rose-500 text-slate-950 font-display text-2xl font-black shadow-xl disabled:opacity-40"
        >
          {arrowsLeft <= 0
            ? 'ARROWS FIRED! WATCH TV 🎯'
            : drawingBow
            ? `🏹 RELEASE TO FIRE! (${Math.round(bowTension * 100)}%)`
            : '🏹 HOLD & RELEASE BOWSTRING'}
        </button>
      </div>
    );
  }

  // ======================================================
  // 4. WII GOLF — PURE MOTION CLUB SWING!
  // ======================================================
  if (layout === 'golf') {
    const golfers = (snapshot.state.golfers as Array<Record<string, unknown>>) || [];
    const me = golfers.find((g) => g.playerId === player.id);
    const shotTaken = Boolean(me?.shotTaken);

    return (
      <div className="controller-surface flex-1 flex flex-col justify-between p-4 gap-3">
        <div className="bg-white/10 rounded-2xl p-3 border border-white/15">
          <div className="flex justify-between text-xs font-extrabold mb-1.5">
            <span>◀ AIM ANGLE</span>
            <span className="text-emerald-300">{Math.round((golfAngle * 180) / Math.PI)}°</span>
            <span>RIGHT ▶</span>
          </div>
          {touchFallback ? (
            <input
              data-testid="golf-aim-slider"
              type="range"
              min={-0.65}
              max={0.65}
              step={0.04}
              value={golfAngle}
              disabled={shotTaken}
              onChange={(e) => {
                const a = Number(e.target.value);
                setGolfAngle(a);
                sendInput({ type: 'aim', angle: a, power: golfPower });
              }}
              className="w-full accent-emerald-400 h-3"
            />
          ) : (
            <div className="relative h-3 rounded-full bg-slate-900 border border-white/20 overflow-hidden">
              <div
                className="absolute top-0 bottom-0 w-6 -ml-3 rounded-full bg-emerald-400"
                style={{ left: `${50 + golfAngle * 65}%` }}
              />
            </div>
          )}
        </div>

        {!touchFallback ? (
          <div
            data-testid="golf-motion-club"
            onPointerDown={() => {
              if (!shotTaken) {
                setHoldingGrip(true);
                vibrate(15);
              }
            }}
            onPointerUp={() => setHoldingGrip(false)}
            onPointerCancel={() => setHoldingGrip(false)}
            className={`flex-1 rounded-[2rem] border-4 flex flex-col items-center justify-center text-center p-6 shadow-2xl transition ${
              shotTaken
                ? 'bg-emerald-500/20 border-emerald-300/60'
                : holdingGrip
                ? 'bg-gradient-to-b from-emerald-500/35 to-teal-700/45 border-emerald-300'
                : 'bg-gradient-to-b from-slate-800/80 to-slate-900/90 border-white/25'
            }`}
          >
            <div className="text-7xl mb-3">⛳</div>
            <div className="font-display text-2xl font-black">
              {shotTaken
                ? String(me?.callout || 'BALL IN FLIGHT! ⛳')
                : holdingGrip
                ? 'SWING CLUB SMOOTHLY!!'
                : 'HOLD & SWING LIKE A GOLF CLUB'}
            </div>
            <p className="text-xs opacity-80 mt-2 max-w-xs">
              {lastSwingFeedback || 'Tilt phone to aim · Gentle swing = chip · Fast swing = full drive!'}
            </p>
            <div className="w-52 h-3 rounded-full bg-black/35 overflow-hidden mt-4 border border-white/25">
              <div
                className="h-full bg-gradient-to-r from-emerald-400 via-amber-400 to-rose-500 transition-all duration-75"
                style={{ width: `${Math.round(motion.liveIntensity * 100)}%` }}
              />
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col gap-3">
            <div className="bg-white/10 rounded-2xl p-3 border border-white/15">
              <div className="flex justify-between text-xs font-extrabold mb-1.5">
                <span>POWER METER</span>
                <span className="text-emerald-300">{Math.round(golfPower * 100)}%</span>
              </div>
              <div className="relative w-full h-6 rounded-full bg-slate-900 overflow-hidden border border-white/25">
                <div className="absolute top-0 bottom-0 left-[62%] w-[22%] bg-emerald-400/35 border-x-2 border-emerald-300" />
                <div className="h-full bg-emerald-400" style={{ width: `${golfPower * 100}%` }} />
              </div>
            </div>
            <button
              data-testid="primary-action-btn"
              disabled={shotTaken}
              onPointerDown={() => {
                vibrate(35);
                sendInput({ type: 'shoot', angle: golfAngle, power: golfPower });
              }}
              className="tactile-btn flex-1 rounded-3xl bg-emerald-400 text-slate-950 border-4 border-white font-display text-3xl font-black disabled:opacity-45"
            >
              {shotTaken ? 'BALL IN FLIGHT!' : `⛳ TEE OFF (${Math.round(golfPower * 100)}%)`}
            </button>
          </div>
        )}

        {renderMotionFooter()}
      </div>
    );
  }

  // ======================================================
  // 5. JOYSTICK + ACTION ARENA PAD (5 MARIO PARTY ARENA GAMES)
  // ======================================================
  if (layout === 'joystick_action') {
    const safeMeta =
      snapshot.gameId === 'floorlava'
        ? (snapshot.state.safeColor as { label: string; hex: string; icon: string } | undefined)
        : undefined;
    const potatoMe =
      snapshot.gameId === 'hotpotato'
        ? ((snapshot.state.runners as Array<Record<string, unknown>>) || []).find((r) => r.playerId === player.id)
        : undefined;
    const hasBomb = Boolean(potatoMe?.hasBomb);

    return (
      <div
        className={`controller-surface flex-1 flex flex-col justify-between p-4 gap-3 transition-colors ${
          hasBomb ? 'bg-rose-900/60' : ''
        }`}
      >
        {safeMeta && (
          <div
            className="py-2.5 px-4 rounded-2xl text-center font-display font-black text-lg text-white shadow-lg border-2 border-white/60"
            style={{ backgroundColor: safeMeta.hex }}
          >
            SAFE TILE: {safeMeta.icon} {safeMeta.label}
          </div>
        )}
        {hasBomb && (
          <div className="py-2.5 px-4 rounded-2xl bg-rose-600 text-center font-display font-black text-lg animate-pulse border-2 border-yellow-300">
            💣 YOU HAVE THE BOMB! TAG SOMEONE!!
          </div>
        )}

        <div className="flex-1 flex flex-col sm:flex-row items-center justify-around gap-6">
          <VirtualJoystick
            color={player.color}
            onMove={(x, y) => {
              sendInput({ type: 'move', x, y });
            }}
          />
          <button
            data-testid="primary-action-btn"
            onPointerDown={() => {
              vibrate(25);
              sendInput({ type: 'action' });
            }}
            className="tactile-btn w-44 h-44 rounded-full bg-gradient-to-br from-amber-400 via-orange-500 to-rose-600 text-white font-display font-black text-2xl shadow-2xl border-4 border-white/80 flex flex-col items-center justify-center"
          >
            <span className="text-4xl mb-1">{def.icon}</span>
            <span>{def.actionLabel || 'ACTION'}</span>
          </button>
        </div>
      </div>
    );
  }

  // ======================================================
  // 6. RHYTHM 3-LANE STAGE PADS
  // ======================================================
  if (layout === 'rhythm') {
    const dancers = (snapshot.state.dancers as Array<Record<string, unknown>>) || [];
    const me = dancers.find((d) => d.playerId === player.id);
    const pads = [
      { lane: 0, label: 'LEFT', bg: 'from-rose-500 to-red-600' },
      { lane: 1, label: 'CENTER', bg: 'from-amber-400 to-orange-500' },
      { lane: 2, label: 'RIGHT', bg: 'from-sky-400 to-blue-600' },
    ];
    return (
      <div className="controller-surface flex-1 flex flex-col p-4 gap-3">
        <div className="flex items-center justify-between px-4 py-2 rounded-2xl bg-white/10 border border-white/15 font-display font-black text-sm">
          <span>COMBO: {Number(me?.combo ?? 0)}x</span>
          <span className="text-amber-300">{String(me?.lastJudge || 'HIT ON THE LINE!')}</span>
        </div>
        <div className="flex-1 grid grid-cols-3 gap-3">
          {pads.map((p) => (
            <button
              key={p.lane}
              data-testid={`rhythm-pad-${p.lane}`}
              onPointerDown={() => {
                vibrate(15);
                setRhythmFlash(p.lane);
                setTimeout(() => setRhythmFlash((cur) => (cur === p.lane ? null : cur)), 140);
                sendInput({ type: 'lane', lane: p.lane });
              }}
              className={`tactile-btn rounded-3xl bg-gradient-to-b ${p.bg} text-white font-display font-black text-xl shadow-2xl border-4 flex flex-col items-center justify-center gap-2 ${
                rhythmFlash === p.lane ? 'border-yellow-200 brightness-125 scale-95' : 'border-white/50'
              }`}
            >
              <span className="text-4xl">🎵</span>
              <span>{p.label}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // ======================================================
  // 7. SIMON'S TOY FACTORY 4-BELL PADS
  // ======================================================
  if (layout === 'memory') {
    const memPhase = String(snapshot.state.memPhase || 'watch');
    const players = (snapshot.state.players as Array<Record<string, unknown>>) || [];
    const me = players.find((p) => p.playerId === player.id);
    const bells = [
      { pad: 0, label: 'RED STAR', icon: '★', cls: 'bg-red-500 border-red-200' },
      { pad: 1, label: 'BLUE BELL', icon: '🔔', cls: 'bg-blue-600 border-blue-200' },
      { pad: 2, label: 'GREEN TREE', icon: '🎄', cls: 'bg-emerald-500 border-emerald-200' },
      { pad: 3, label: 'GOLD DRUM', icon: '🥁', cls: 'bg-amber-500 border-yellow-200' },
    ];
    return (
      <div className="controller-surface flex-1 flex flex-col p-4 gap-3">
        <div
          className={`text-center py-2.5 px-3 rounded-2xl font-display font-black text-sm ${
            memPhase === 'watch' ? 'bg-amber-400 text-slate-950' : 'bg-emerald-500 text-white'
          }`}
        >
          {memPhase === 'watch'
            ? '👀 WATCH THE TV BELLS…'
            : Boolean(me?.completedRound)
            ? '✅ MELODY CLEARED!'
            : `🔔 TAP BELL ${Number(me?.progress ?? 0) + 1} OF ${String(snapshot.state.sequenceLength ?? 3)}`}
        </div>
        <div className="flex-1 grid grid-cols-2 gap-3">
          {bells.map((b) => (
            <button
              key={b.pad}
              data-testid={`memory-pad-${b.pad}`}
              disabled={memPhase !== 'repeat' || Boolean(me?.completedRound)}
              onPointerDown={() => {
                vibrate(18);
                setMemFlash(b.pad);
                setTimeout(() => setMemFlash((cur) => (cur === b.pad ? null : cur)), 160);
                sendInput({ type: 'pad', pad: b.pad });
              }}
              className={`tactile-btn rounded-3xl border-4 text-white font-display font-black text-lg flex flex-col items-center justify-center gap-1 shadow-xl disabled:opacity-40 ${b.cls} ${
                memFlash === b.pad ? 'brightness-125 scale-95' : ''
              }`}
            >
              <span className="text-5xl">{b.icon}</span>
              <span>{b.label}</span>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // ======================================================
  // 8. TRIVIA 4-CHOICE QUIZ PAD
  // ======================================================
  if (layout === 'trivia') {
    const choices = (snapshot.state.choices as string[]) || ['A', 'B', 'C', 'D'];
    const question = String(snapshot.state.question || '');
    const correctIndex = snapshot.state.correctIndex as number | null;
    const isReveal = snapshot.state.quizPhase === 'reveal';
    const players = (snapshot.state.players as Array<Record<string, unknown>>) || [];
    const me = players.find((p) => p.playerId === player.id);
    const answered = Boolean(me?.answered);
    const colors = ['bg-rose-600', 'bg-blue-600', 'bg-emerald-600', 'bg-amber-500'];
    const letters = ['A', 'B', 'C', 'D'];

    return (
      <div className="controller-surface flex-1 flex flex-col p-4 gap-3">
        <div className="p-3.5 rounded-2xl bg-white/10 border border-white/15 text-center font-bold text-sm leading-snug">
          {question}
        </div>
        <div className="flex-1 grid grid-cols-1 gap-2.5">
          {choices.map((ch, idx) => {
            const isCorrect = isReveal && correctIndex === idx;
            return (
              <button
                key={idx}
                data-testid={`trivia-choice-${idx}`}
                disabled={answered || isReveal}
                onClick={() => {
                  vibrate(20);
                  sendInput({ type: 'answer', choice: idx });
                }}
                className={`tactile-btn rounded-2xl px-4 py-3 text-left text-white font-bold flex items-center gap-3 shadow-lg border-2 ${
                  isCorrect ? 'border-yellow-300 ring-2 ring-yellow-300' : 'border-transparent'
                } ${answered && !isCorrect ? 'opacity-55' : ''} ${colors[idx]}`}
              >
                <span className="w-9 h-9 rounded-full bg-black/25 font-display font-black flex items-center justify-center shrink-0">
                  {letters[idx]}
                </span>
                <span className="text-base leading-tight">{ch}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // ======================================================
  // 9. WII FISHING ROD — PURE MOTION CAST, YANK & REEL!
  // ======================================================
  if (layout === 'fishing') {
    const anglers = (snapshot.state.anglers as Array<Record<string, unknown>>) || [];
    const me = anglers.find((a) => a.playerId === player.id);
    const st = String(me?.state || 'idle');
    const prog = Number(me?.reelProgress || 0);
    const tens = Number(me?.tension || 0);

    return (
      <div className="controller-surface flex-1 flex flex-col p-4 gap-3">
        <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-extrabold">
          <span>🐟 Catches: {Number(me?.catches ?? 0)}</span>
          <span className="text-amber-300">{String(me?.lastBanner || 'Flick forward to cast!')}</span>
        </div>

        {st === 'reeling' && (
          <div className="bg-white/10 rounded-2xl p-3 space-y-2 border border-white/15">
            <div>
              <div className="flex justify-between text-xs font-extrabold">
                <span>REEL PROGRESS</span>
                <span>{prog}%</span>
              </div>
              <div className="h-3 rounded-full bg-slate-900 overflow-hidden mt-1">
                <div className="h-full bg-emerald-400" style={{ width: `${prog}%` }} />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-xs font-extrabold">
                <span>LINE TENSION</span>
                <span className={tens > 75 ? 'text-rose-400' : 'text-sky-300'}>{tens}%</span>
              </div>
              <div className="h-3 rounded-full bg-slate-900 overflow-hidden mt-1">
                <div className={`h-full ${tens > 75 ? 'bg-rose-500' : 'bg-sky-400'}`} style={{ width: `${tens}%` }} />
              </div>
            </div>
          </div>
        )}

        {!touchFallback ? (
          <div
            data-testid="fishing-motion-rod"
            className={`flex-1 rounded-[2rem] border-4 flex flex-col items-center justify-center text-center p-6 shadow-2xl ${
              st === 'bite'
                ? 'bg-rose-600 text-white border-yellow-300 animate-pulse'
                : st === 'reeling'
                ? 'bg-emerald-600 text-white border-white'
                : 'bg-gradient-to-b from-sky-700 to-slate-900 text-white border-sky-300/60'
            }`}
          >
            <span className="text-7xl mb-3">🎣</span>
            <div className="font-display text-3xl font-black">
              {st === 'idle'
                ? 'FLICK FORWARD TO CAST!'
                : st === 'waiting'
                ? 'HOLD STEADY… WAITING…'
                : st === 'bite'
                ? 'BITE!! YANK UPWARD!!'
                : st === 'reeling'
                ? 'SHAKE / CRANK TO REEL!'
                : 'NICE CATCH! 🐟'}
            </div>
            <p className="text-xs opacity-85 mt-2">{lastSwingFeedback || 'Watch line tension so it doesn’t snap!'}</p>
          </div>
        ) : (
          <button
            data-testid="primary-action-btn"
            onPointerDown={() => {
              vibrate(st === 'bite' ? [30, 20, 40] : 16);
              sendInput({ type: 'action' });
            }}
            className="tactile-btn flex-1 rounded-3xl border-4 bg-sky-500 text-white border-white font-display font-black text-3xl"
          >
            🎣 {st === 'idle' ? 'CAST' : st === 'bite' ? 'YANK!' : 'REEL!'}
          </button>
        )}

        {renderMotionFooter()}
      </div>
    );
  }

  // ======================================================
  // 10. MARIO KART WII STEERING WHEEL (SLEIGH & CHIMNEY!)
  // ======================================================
  if (layout === 'steer' || layout === 'chimney') {
    const isSleigh = layout === 'steer';
    const racers = (snapshot.state.racers as Array<Record<string, unknown>>) || [];
    const meRacer = racers.find((r) => r.playerId === player.id);
    const pilots = (snapshot.state.pilots as Array<Record<string, unknown>>) || [];
    const mePilot = pilots.find((p) => p.playerId === player.id);
    const turboEnergy = Number(meRacer?.turboEnergy ?? 0);

    const setSteer = (v: number, fromTouch = true) => {
      touchSteeringRef.current = fromTouch && v !== 0;
      setSteerVal(v);
      sendInput({ type: 'steer', x: v });
    };

    return (
      <div className="controller-surface flex-1 flex flex-col justify-between p-4 gap-3">
        <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-extrabold">
          {isSleigh ? (
            <>
              <span>🛷 {Number(meRacer?.pct ?? 0)}% Downhill</span>
              <span className="text-amber-300">⚡ Turbo {turboEnergy}%</span>
            </>
          ) : (
            <>
              <span>🎅 Rooftop Flight</span>
              <span className="text-amber-300">🎁 Delivered: {Number(mePilot?.deliveries ?? 0)}</span>
            </>
          )}
        </div>

        {!touchFallback ? (
          <div
            data-testid="wii-wheel-surface"
            className="flex-1 rounded-[2rem] bg-gradient-to-b from-slate-800/90 to-slate-950 border-4 border-sky-400/50 flex flex-col items-center justify-center text-center p-6 shadow-2xl"
          >
            {/* Animated Rotating Mario Kart Wii Steering Wheel! */}
            <div
              className="w-44 h-44 rounded-full border-[14px] border-white/90 shadow-2xl flex items-center justify-center relative transition-transform duration-75 mb-4"
              style={{ transform: `rotate(${steerVal * 55}deg)` }}
            >
              <div className="absolute top-0 w-4 h-4 -mt-3.5 rounded-full bg-rose-500" />
              <div className="w-full h-3 bg-white/80" />
              <div className="absolute w-14 h-14 rounded-full bg-slate-900 border-4 border-amber-400 flex items-center justify-center text-2xl">
                {isSleigh ? '🛷' : '🎅'}
              </div>
            </div>
            <div className="font-display text-2xl font-black">TILT PHONE TO STEER!</div>
            <p className="text-xs font-bold text-amber-300 mt-1.5">
              {lastSwingFeedback ||
                (isSleigh
                  ? turboEnergy >= 45
                    ? '🔥 FLICK UP / SHAKE FOR TURBO BOOST!'
                    : 'Weave through Candy Gates to charge Turbo!'
                  : '🎁 FLICK DOWN / SHAKE TO DROP PRESENT!')}
            </p>
          </div>
        ) : (
          <div className="flex-1 flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-3 flex-1">
              <button
                data-testid="steer-left-btn"
                onPointerDown={() => setSteer(-1)}
                onPointerUp={() => setSteer(0)}
                onPointerCancel={() => setSteer(0)}
                className="tactile-btn rounded-3xl border-4 bg-white/12 text-white border-white/25 font-display font-black text-3xl"
              >
                ◀ LEFT
              </button>
              <button
                data-testid="steer-right-btn"
                onPointerDown={() => setSteer(1)}
                onPointerUp={() => setSteer(0)}
                onPointerCancel={() => setSteer(0)}
                className="tactile-btn rounded-3xl border-4 bg-white/12 text-white border-white/25 font-display font-black text-3xl"
              >
                RIGHT ▶
              </button>
            </div>
            <button
              data-testid="primary-action-btn"
              onPointerDown={() => sendInput({ type: isSleigh ? 'turbo' : 'drop' })}
              className="tactile-btn py-5 rounded-3xl bg-amber-400 text-slate-950 font-display font-black text-2xl"
            >
              {isSleigh ? `🔥 TURBO (${turboEnergy}%)` : '🎁 DROP PRESENT'}
            </button>
          </div>
        )}

        {renderMotionFooter()}
      </div>
    );
  }

  // ======================================================
  // 11. GINGERBREAD BAKE-OFF KITCHEN
  // ======================================================
  if (layout === 'cookie') {
    const shapes = (snapshot.state.shapes as Array<{ id: number; label: string; emoji: string }>) || [];
    const frostings = (snapshot.state.frostings as Array<{ id: number; label: string; color: string }>) || [];
    const toppings = (snapshot.state.toppings as Array<{ id: number; label: string; emoji: string }>) || [];
    const chefs = (snapshot.state.chefs as Array<Record<string, unknown>>) || [];
    const me = chefs.find((c) => c.playerId === player.id);
    const order = me?.order as { shape: number; frosting: number; topping: number } | undefined;
    const readyToBake = me?.selShape !== null && me?.selFrosting !== null && me?.selTopping !== null;

    return (
      <div className="controller-surface flex-1 flex flex-col justify-between p-3 gap-2.5 overflow-y-auto">
        {order && (
          <div className="p-2.5 rounded-2xl bg-amber-400/20 border border-amber-300/50 flex items-center justify-between text-xs font-extrabold">
            <span>ORDER:</span>
            <span className="text-sm">
              {shapes[order.shape]?.emoji} {shapes[order.shape]?.label} · {frostings[order.frosting]?.label} ·{' '}
              {toppings[order.topping]?.emoji} {toppings[order.topping]?.label}
            </span>
          </div>
        )}

        <div>
          <div className="text-[11px] font-extrabold uppercase opacity-70 mb-1">1. Shape</div>
          <div className="grid grid-cols-4 gap-1.5">
            {shapes.map((s) => (
              <button
                key={s.id}
                data-testid={`cookie-shape-${s.id}`}
                onClick={() => {
                  vibrate(10);
                  sendInput({ type: 'select', slot: 'shape', value: s.id });
                }}
                className={`py-2.5 rounded-xl font-bold text-xs border flex flex-col items-center ${
                  me?.selShape === s.id ? 'bg-amber-400 text-slate-950 border-white' : 'bg-white/10 border-white/15'
                }`}
              >
                <span className="text-xl">{s.emoji}</span>
                <span>{s.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="text-[11px] font-extrabold uppercase opacity-70 mb-1">2. Frosting</div>
          <div className="grid grid-cols-4 gap-1.5">
            {frostings.map((f) => (
              <button
                key={f.id}
                data-testid={`cookie-frosting-${f.id}`}
                onClick={() => {
                  vibrate(10);
                  sendInput({ type: 'select', slot: 'frosting', value: f.id });
                }}
                className={`py-2.5 rounded-xl font-bold text-xs border flex flex-col items-center gap-1 ${
                  me?.selFrosting === f.id ? 'ring-2 ring-white bg-white/25 border-white' : 'bg-white/10 border-white/15'
                }`}
              >
                <span className="w-5 h-5 rounded-full border border-white" style={{ backgroundColor: f.color }} />
                <span>{f.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="text-[11px] font-extrabold uppercase opacity-70 mb-1">3. Topping</div>
          <div className="grid grid-cols-4 gap-1.5">
            {toppings.map((t) => (
              <button
                key={t.id}
                data-testid={`cookie-topping-${t.id}`}
                onClick={() => {
                  vibrate(10);
                  sendInput({ type: 'select', slot: 'topping', value: t.id });
                }}
                className={`py-2.5 rounded-xl font-bold text-xs border flex flex-col items-center ${
                  me?.selTopping === t.id ? 'bg-amber-400 text-slate-950 border-white' : 'bg-white/10 border-white/15'
                }`}
              >
                <span className="text-xl">{t.emoji}</span>
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </div>

        <button
          data-testid="primary-action-btn"
          onClick={() => {
            vibrate(25);
            sendInput({ type: 'bake' });
          }}
          className={`tactile-btn py-4 rounded-2xl font-display font-black text-2xl shadow-xl ${
            readyToBake
              ? 'bg-gradient-to-r from-emerald-400 to-teal-500 text-slate-950 ring-2 ring-white'
              : 'bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500 text-slate-950'
          }`}
        >
          🍪 BAKE COOKIE!
        </button>
      </div>
    );
  }

  // ======================================================
  // 12. MOTION-FIRST BAT / TUG / QUICK DRAW + GIFT DROP
  // ======================================================
  const isDrawNow = layout === 'reflex' && snapshot.state.duelPhase === 'draw';
  const isGoldenTug = layout === 'tug' && Boolean(snapshot.state.goldenWindow);
  const isPitchHot = layout === 'swing' && Boolean(snapshot.state.inZone);
  const isHotNow = isDrawNow || isGoldenTug || isPitchHot;

  const myTug =
    layout === 'tug'
      ? ((snapshot.state.pullers as Array<Record<string, unknown>>) || []).find((p) => p.playerId === player.id)
      : undefined;
  const myTower =
    layout === 'drop'
      ? ((snapshot.state.towers as Array<Record<string, unknown>>) || []).find((t) => t.playerId === player.id)
      : undefined;

  const packetType =
    layout === 'reflex' ? 'draw' : layout === 'tug' ? 'pull' : layout === 'drop' ? 'drop' : 'swing';

  // Pure Motion Hero for Home Run Bat, Tug-of-War, and Quick Draw!
  if (isMotionFirst && !touchFallback) {
    const headline =
      layout === 'reflex'
        ? isDrawNow
          ? '⚡ WHIP PHONE UP NOW!! ⚡'
          : 'HOLD STILL AT YOUR HIP…'
        : layout === 'tug'
        ? isGoldenTug
          ? '⚡ YANK BACK NOW!! ⚡'
          : 'HOLD ROPE · WAIT FOR GOLD RING'
        : isPitchHot
        ? '⚾ SWING BAT NOW!! 🔥'
        : 'HOLD LIKE A BASEBALL BAT!';

    const sub =
      lastSwingFeedback ||
      (layout === 'reflex'
        ? 'Don’t flinch on fake-outs — whip upward fast on DRAW!'
        : layout === 'tug'
        ? 'Yank your phone backward on every golden pulse for 2x Surge!'
        : 'Whip your phone horizontally as the pitch crosses home plate!');

    return (
      <div className="controller-surface flex-1 flex flex-col p-4 gap-3">
        {layout === 'tug' && myTug && (
          <div
            className={`py-2 px-4 rounded-xl text-center font-display font-black text-sm ${
              Number(myTug.team) === 0 ? 'bg-rose-600' : 'bg-blue-600'
            }`}
          >
            {Number(myTug.team) === 0 ? '🔴 LEFT SQUAD' : '🔵 RIGHT SQUAD'} · Heat {String(snapshot.state.heat ?? 1)}/3
          </div>
        )}
        {layout === 'swing' && (
          <div className="py-2 px-4 rounded-xl bg-white/10 border border-white/15 flex items-center justify-between text-xs font-extrabold">
            <span>⚾ Pitch {String(snapshot.state.pitchNumber ?? 1)}/{String(snapshot.state.totalPitches ?? 8)}</span>
            <span className="text-amber-300">{String(snapshot.state.pitchName ?? '')}</span>
          </div>
        )}

        <div
          data-testid="motion-hero-surface"
          className={`flex-1 rounded-[2rem] border-4 flex flex-col items-center justify-center text-center p-6 shadow-2xl ${
            isHotNow
              ? 'bg-gradient-to-br from-yellow-300 via-amber-400 to-rose-500 text-slate-950 border-white animate-pulse'
              : 'bg-gradient-to-b from-indigo-900/80 to-slate-950 text-white border-white/25'
          }`}
        >
          <span className="text-7xl mb-3">{def.icon}</span>
          <div className="font-display text-3xl font-black">{headline}</div>
          <p className="text-xs font-bold opacity-85 mt-2 max-w-xs">{sub}</p>
          <div className="w-48 h-2.5 rounded-full bg-black/30 overflow-hidden mt-4 border border-white/25">
            <div
              className="h-full bg-white transition-all duration-75"
              style={{ width: `${Math.round(motion.liveIntensity * 100)}%` }}
            />
          </div>
        </div>

        {renderMotionFooter()}
      </div>
    );
  }

  // Gift Stack Drop OR Touch Fallback
  return (
    <div className="controller-surface flex-1 flex flex-col p-4 gap-3">
      {layout === 'drop' && myTower && (
        <div className="py-2 px-4 rounded-xl bg-white/10 border border-white/15 flex items-center justify-between text-xs font-extrabold">
          <span>🎁 Tower Height: {String(myTower.height ?? 1)}</span>
          <span className="text-amber-300">
            {Number(myTower.combo ?? 0) > 0 ? `🔥 ${myTower.combo}x Perfect Streak!` : 'Align dead center!'}
          </span>
        </div>
      )}

      <button
        data-testid="primary-action-btn"
        onPointerDown={() => {
          vibrate(isHotNow ? 35 : 18);
          sendInput({ type: packetType });
        }}
        className={`tactile-btn flex-1 rounded-[2rem] border-4 font-display font-black text-3xl shadow-2xl flex flex-col items-center justify-center gap-3 text-center p-6 ${
          isHotNow
            ? 'bg-gradient-to-br from-yellow-300 via-amber-400 to-rose-500 text-slate-950 border-white animate-pulse'
            : 'bg-gradient-to-br from-indigo-600 via-violet-600 to-rose-600 text-white border-white/50'
        }`}
      >
        <span className="text-7xl">{def.icon}</span>
        <span>{layout === 'drop' ? '🎁 DROP PRESENT!' : def.actionLabel || 'ACT!'}</span>
      </button>

      {isMotionFirst && renderMotionFooter()}
    </div>
  );
};
