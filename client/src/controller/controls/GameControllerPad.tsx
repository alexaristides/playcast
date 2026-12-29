import React, { useEffect, useRef, useState } from 'react';
import { GAME_MAP } from '@shared/games';
import { getGameInstructions } from '@shared/instructions';
import type { GameSnapshot, PlayerInputPacket, PlayerProfile } from '@shared/types';
import { Check, Crosshair, Flame, Hand, Heart, Music2, RotateCw, Shield, Smartphone, Sparkles, Target, Wind } from 'lucide-react';
import { GameEmblem } from '../../components/GameArtwork';
import { getSocket } from '../../lib/socket';
import { ControlModePill, HowToPlaySteps, type ControlMode } from '../HowToPlay';
import type { SwingProfile, SwingResult } from '../motionEngine';
import { useMotionController, vibrate } from '../useMotion';
import { VirtualJoystick } from './VirtualJoystick';
import {
  BowlingHardwareSvg,
  CookieShapeSvg,
  CookieToppingSvg,
  FishingRodSvg,
  GolfClubSvg,
  MemoryBellSvg,
  QuickDrawCrestSvg,
  SluggerBatSvg,
  TennisRacketSvg,
  TugRopeSvg,
  WiiWheelSvg,
} from './WiiHardwareArt';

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
  shooter: 'generic',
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

/**
 * A player who picked touch controls keeps them for the following games too (until they switch back),
 * instead of having to find the button again every round.
 */
let prefersTouch = false;

export const GameControllerPad: React.FC<GameControllerPadProps> = ({ player, snapshot, sendInput }) => {
  const def = GAME_MAP[snapshot.gameId];
  const layout = def.controllerLayout;
  const isMotionFirst = MOTION_FIRST_LAYOUTS.has(layout);

  // Motion-first by default for all Wii Sports & motion games. `touchChoice` is the player's own pick
  // from the Touch Backup button; while it is null the pad decides by itself (see `touchFallback` below).
  const [touchChoice, setTouchChoiceState] = useState<boolean | null>(prefersTouch ? true : null);
  const setTouchChoice = (next: boolean | null) => {
    prefersTouch = next === true;
    setTouchChoiceState(next);
  };
  const [sensorsSilent, setSensorsSilent] = useState(false);
  // "Ready" on the how-to-play screen: shown at once on this phone, confirmed by the server snapshot.
  const [readyTapped, setReadyTapped] = useState(false);
  const touchFallbackRef = useRef(false);
  const [holdingGrip, setHoldingGrip] = useState(false);
  const holdingGripRef = useRef(false);
  holdingGripRef.current = holdingGrip;

  // Local states
  const [bowlAim, setBowlAim] = useState(0);
  const [bowlSpin, setBowlSpin] = useState(0);
  const swipeStartRef = useRef<{ x: number; y: number; t: number } | null>(null);

  const [tennisDir, setTennisDir] = useState(0);
  const [batHand, setBatHand] = useState<'right' | 'left'>('right');
  const [lastSwingFeedback, setLastSwingFeedback] = useState('');
  const wasMyTurnRef = useRef<boolean>(false);

  const [archeryAim, setArcheryAim] = useState({ x: 0, y: 0 });
  const [archeryGyroOn, setArcheryGyroOn] = useState(true);
  const archeryPointerRef = useRef<number | null>(null);
  const [drawingBow, setDrawingBow] = useState(false);
  const [bowTension, setBowTension] = useState(0);

  // Dead Sector: Crisis light-gun shooter states
  const [shooterAim, setShooterAim] = useState({ x: 0, y: -0.05 });
  const shooterAimRef = useRef({ x: 0, y: -0.05 });
  shooterAimRef.current = shooterAim;
  const [shooterGyroOn, setShooterGyroOn] = useState(true);
  const shooterPointerRef = useRef<number | null>(null);
  const shooterHasPointerGyroRef = useRef(false);
  const [shooterTriggerHeld, setShooterTriggerHeld] = useState(false);
  const [shooterCoverHeld, setShooterCoverHeld] = useState(false);
  const [shooterMuzzleKick, setShooterMuzzleKick] = useState(false);

  const [golfAngle, setGolfAngle] = useState(0);
  const [golfPower, setGolfPower] = useState(0.68);
  const golfDirRef = useRef(1);

  const [steerVal, setSteerVal] = useState(0);
  const touchSteeringRef = useRef(false);
  const [rhythmFlash, setRhythmFlash] = useState<number | null>(null);
  const [memFlash, setMemFlash] = useState<number | null>(null);
  const [triviaPicked, setTriviaPicked] = useState<number | null>(null);
  const triviaQuestionNum = layout === 'trivia' ? Number(snapshot.state.questionNumber ?? 1) : 0;

  useEffect(() => {
    setTriviaPicked(null);
  }, [snapshot.gameId, triviaQuestionNum]);

  useEffect(() => {
    setTouchChoiceState(prefersTouch ? true : null);
    setHoldingGrip(false);
    setLastSwingFeedback('');
    setReadyTapped(false);
    setShooterTriggerHeld(false);
    setShooterCoverHeld(false);
    shooterHasPointerGyroRef.current = false;
  }, [snapshot.gameId]);

  const showSwingFlash = (msg: string) => {
    setLastSwingFeedback(msg);
    setTimeout(() => setLastSwingFeedback(''), 1100);
  };

  const wantsMotion = isMotionFirst || layout === 'archery' || layout === 'shooter';
  const motionProfile: SwingProfile = LAYOUT_TO_PROFILE[layout] ?? 'generic';

  const handleFusedSwing = (res: SwingResult) => {
    // Touch Backup really is touch only: a bump of the phone must not swing, draw or drop anything.
    if (touchFallbackRef.current && layout !== 'shooter') return;
    // Sensors already run on the how-to-play screen (to know which controls to explain); nothing fires yet.
    if (snapshot.phase !== 'playing' || snapshot.paused) return;
    if (layout === 'shooter') {
      if (shooterGyroOn) {
        sendInput({ type: 'reload' });
        showSwingFlash('TACTICAL RELOAD!');
      }
      return;
    }
    if (layout === 'bowling') {
      // STRICT WII B-TRIGGER GRIP GATE: NEVER throw unless the player is actively holding the ball!
      if (!holdingGripRef.current) return;
      const effectiveSpin = Math.abs(res.spin) > 0.14 ? res.spin : bowlSpin;
      const angle = Math.max(-0.45, Math.min(0.45, res.direction * 0.42));
      sendInput({ type: 'throw', power: res.power, angle, spin: effectiveSpin });
      showSwingFlash(
        `BOWLED! ${Math.round(res.power * 100)}% Power · ${
          effectiveSpin < -0.2 ? 'Left Hook' : effectiveSpin > 0.2 ? 'Right Hook' : 'Straight'
        }`
      );
      setHoldingGrip(false);
      sendInput({ type: 'hold', active: false });
    } else if (layout === 'tennis') {
      const dir = Math.abs(res.direction) > 0.1 ? res.direction : tennisDir;
      sendInput({
        type: 'swing',
        dir,
        power: res.power,
        spin: res.spin,
        stroke: res.stroke,
        lob: res.isLob,
      });
      const mph = Math.round(res.isLob ? 54 + res.power * 22 : 68 + res.power * 46);
      const place = dir < -0.24 ? 'LEFT' : dir > 0.24 ? 'RIGHT' : 'CENTER';
      const spinLabel = res.isLob ? 'HIGH LOB' : res.spin > 0.28 ? 'TOPSPIN' : res.spin < -0.28 ? 'SLICE' : 'DRIVE';
      showSwingFlash(`${res.stroke.toUpperCase()} ${place} · ${mph} MPH · ${spinLabel}!`);
    } else if (layout === 'golf') {
      // STRICT WII GOLF GRIP GATE: Aim freely first, then HOLD club & swing!
      if (!holdingGripRef.current) return;
      sendInput({ type: 'shoot', angle: golfAngle, power: res.power });
      showSwingFlash(`GOLF SWING! ${Math.round(res.power * 100)}% Power`);
      setHoldingGrip(false);
    } else if (layout === 'swing') {
      sendInput({ type: 'swing', power: res.power, dir: res.direction, spin: res.spin });
      showSwingFlash(`BAT WHIP! ${Math.round(res.power * 100)}% Power`);
    } else if (layout === 'tug') {
      sendInput({ type: 'pull' });
      showSwingFlash('YANK PULL!');
    } else if (layout === 'fishing') {
      sendInput({ type: 'action' });
      showSwingFlash('ROD MOTION!');
    } else if (layout === 'reflex') {
      sendInput({ type: 'draw' });
      showSwingFlash('QUICK DRAW!');
    } else if (layout === 'steer') {
      sendInput({ type: 'turbo' });
      showSwingFlash('TURBO BOOST!');
    } else if (layout === 'chimney') {
      sendInput({ type: 'drop' });
      showSwingFlash('GIFT DROPPED!');
    }
  };

  const motion = useMotionController({
    enabled: wantsMotion && snapshot.phase !== 'finished',
    profile: motionProfile,
    onSwing: handleFusedSwing,
    onPointerAim: (aim) => {
      if (snapshot.phase !== 'playing' || snapshot.paused) return;
      if (layout === 'shooter' && shooterGyroOn) {
        shooterHasPointerGyroRef.current = true;
        setShooterAim(aim);
        sendInput({ type: 'aim', x: aim.x, y: aim.y });
      }
    },
    // Live pose for the TV: the bat / racket / club on the big screen copies this phone in real time.
    // Touch players are drawn with the game's own animation instead (their phone may be on the sofa).
    onPose: (packet) => {
      if (touchFallbackRef.current) return;
      getSocket().emit('game:pose', { p: packet });
    },
    onTilt: (tilt) => {
      if (snapshot.phase !== 'playing' || snapshot.paused) return;
      if (layout === 'bowling' && !touchFallback) {
        // Aim freely while NOT holding ball (holding locks your starting lane board just like Wii Bowling!)
        if (!holdingGripRef.current) {
          const nextAim = Math.max(-0.65, Math.min(0.65, tilt.steerX * 0.65));
          setBowlAim(Number(nextAim.toFixed(2)));
          sendInput({ type: 'aim', x: nextAim, spin: bowlSpin });
        }
      } else if (layout === 'tennis' && !touchFallback) {
        // Live racket aim preview from wrist yaw + roll angle!
        const liveDir = Math.max(-1, Math.min(1, tilt.yawDeg / 45 + tilt.steerX * 0.45));
        setTennisDir(Number(liveDir.toFixed(2)));
      } else if (layout === 'golf' && !touchFallback) {
        if (!holdingGripRef.current) {
          const nextAng = Math.max(-0.65, Math.min(0.65, tilt.steerX * 0.65));
          setGolfAngle(Number(nextAng.toFixed(2)));
          sendInput({ type: 'aim', angle: nextAng, power: 0.72 });
        }
      } else if ((layout === 'steer' || layout === 'chimney') && !touchFallback && !touchSteeringRef.current) {
        setSteerVal(tilt.steerX);
        sendInput({ type: 'steer', x: tilt.steerX });
      } else if (layout === 'archery' && archeryGyroOn) {
        const nx = Math.max(-0.92, Math.min(0.92, tilt.steerX * 0.92));
        // Tip the phone up to aim up (screen Y grows downwards).
        const ny = Math.max(-0.82, Math.min(0.82, -tilt.aimY * 0.82));
        setArcheryAim({ x: nx, y: ny });
        sendInput({ type: 'aim', x: nx, y: ny, drawing: drawingBow, tension: bowTension });
      } else if (layout === 'shooter' && shooterGyroOn && !shooterHasPointerGyroRef.current) {
        const nx = Math.max(-0.95, Math.min(0.95, tilt.steerX * 0.95));
        const ny = Math.max(-0.88, Math.min(0.88, -tilt.aimY * 0.88));
        setShooterAim({ x: nx, y: ny });
        sendInput({ type: 'aim', x: nx, y: ny });
      }
    },
  });

  // Motion needs both permission and real sensor data. A laptop, a phone without a gyroscope, or an
  // iPhone where motion has not been allowed yet gets working touch controls straight away instead of
  // a motion screen that does nothing.
  const motionReady = motion.status === 'enabled' && (motion.sensorAlive || !sensorsSilent);
  const touchFallback = touchChoice ?? !motionReady;
  touchFallbackRef.current = touchFallback;
  const setTouchFallback = (update: (current: boolean) => boolean) => setTouchChoice(update(touchFallback));

  useEffect(() => {
    if (motion.sensorAlive) {
      setSensorsSilent(false);
      return;
    }
    if (!wantsMotion || snapshot.phase === 'finished' || motion.status !== 'enabled') return;
    // Permission is fine but nothing is arriving: give the sensors a moment, then fall back to touch.
    const id = setTimeout(() => setSensorsSilent(true), 1400);
    return () => clearTimeout(id);
  }, [motion.sensorAlive, motion.status, snapshot.phase, wantsMotion]);

  useEffect(() => {
    if (snapshot.phase === 'playing' && wantsMotion) {
      // However the phone is being held when the game starts counts as "straight ahead".
      motion.autoRecenter();
    }
  }, [snapshot.phase, snapshot.gameId]);

  // A new game: whichever way the player faces while reading the how-to-play screen is "toward the
  // TV" for the live picture of their phone. (Tapping Ready takes it again, more reliably.)
  useEffect(() => {
    motion.zeroHeading();
  }, [snapshot.gameId]);

  // Buzz + soft-zero cleanly when it becomes your turn in 1-at-a-time Bowling or Baseball!
  const turnActiveId =
    layout === 'bowling'
      ? String(snapshot.state.activeBowlerId ?? '')
      : layout === 'swing'
      ? String(snapshot.state.activeBatterId ?? '')
      : '';
  const isTurnNow = !turnActiveId || turnActiveId === player.id;
  useEffect(() => {
    if (snapshot.phase !== 'playing') {
      wasMyTurnRef.current = false;
      return;
    }
    if (isTurnNow && !wasMyTurnRef.current && (layout === 'bowling' || layout === 'swing')) {
      vibrate([22, 35, 32]);
      if (wantsMotion) motion.autoRecenter();
    }
    wasMyTurnRef.current = isTurnNow;
  }, [isTurnNow, snapshot.phase, layout]);

  // A grip that is still held when the controls change (touch toggle, game over) must not stay armed.
  useEffect(() => {
    if (touchFallback || snapshot.phase !== 'playing' || !isTurnNow) {
      motion.cancelHold();
      setHoldingGrip(false);
    }
  }, [touchFallback, snapshot.phase, isTurnNow]);

  // Each golf hole starts aimed straight at the flag on the TV, so the phone starts there too.
  const golfHole = layout === 'golf' ? Number(snapshot.state.hole ?? 0) : 0;
  useEffect(() => {
    if (layout === 'golf') setGolfAngle(0);
  }, [layout, golfHole]);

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


  // Shooter hold-to-fire cadence (especially awesome with full-auto SMG, and comfortable for Pistol/Shotgun!)
  useEffect(() => {
    if (layout !== 'shooter' || !shooterTriggerHeld || snapshot.phase !== 'playing' || snapshot.paused) return;
    const playersList = (snapshot.state.players as Array<Record<string, unknown>>) || [];
    const me = playersList.find((p) => p.playerId === player.id);
    const weapon = String(me?.weapon ?? 'pistol');
    const intervalMs = weapon === 'smg' ? 95 : weapon === 'pistol' ? 190 : 440;
    const id = setInterval(() => {
      const a = shooterAimRef.current;
      sendInput({ type: 'shoot', x: a.x, y: a.y });
      setShooterMuzzleKick(true);
      setTimeout(() => setShooterMuzzleKick(false), 70);
    }, intervalMs);
    return () => clearInterval(id);
  }, [layout, shooterTriggerHeld, snapshot.phase, snapshot.paused, player.id]);

  // Release cover & trigger cleanly if paused or finished
  useEffect(() => {
    if (layout === 'shooter' && (snapshot.paused || snapshot.phase !== 'playing')) {
      setShooterTriggerHeld(false);
      if (shooterCoverHeld) {
        setShooterCoverHeld(false);
        sendInput({ type: 'cover', active: false });
      }
    }
  }, [layout, snapshot.paused, snapshot.phase]);


  const renderMotionPromptBanner = () => {
    if (!wantsMotion || motion.status !== 'prompt') return null;
    return (
      <button
        type="button"
        data-testid="activate-motion-top-banner"
        onPointerDown={(e) => {
          e.preventDefault();
          vibrate(18);
          setTouchChoice(null);
          void motion.requestPermission();
        }}
        className="tactile-btn btn-3d-sky w-full py-3 px-4 rounded-2xl font-display font-black text-sm flex items-center justify-center gap-2 animate-pulse shrink-0 touch-none"
      >
        <Smartphone className="w-4 h-4 shrink-0" />
        <span>TAP TO TURN ON WII MOTION &amp; GYRO!</span>
      </button>
    );
  };

  const renderMotionFooter = () => (
    <div className="flex items-center justify-between gap-2 pt-1 text-[11px] font-bold">
      <div className="flex items-center gap-1.5">
        {motion.status === 'prompt' ? (
          <button
            type="button"
            data-testid="enable-motion-inline-btn"
            onClick={motion.requestPermission}
            className="tactile-btn btn-3d-sky px-3 py-1.5 rounded-xl font-extrabold flex items-center gap-1.5 animate-pulse"
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>Enable Motion</span>
          </button>
        ) : motion.status === 'enabled' && motion.sensorAlive ? (
          <span
            data-testid="motion-status-chip"
            className="px-2.5 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 flex items-center gap-1.5"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399]" />
            <span>Wii Motion Live</span>
          </span>
        ) : (
          <span
            data-testid="motion-status-chip"
            className="px-2.5 py-1.5 rounded-xl bg-white/8 border border-white/15 text-white/75 flex items-center gap-1.5"
          >
            <span className="w-2 h-2 rounded-full bg-amber-400" />
            <span>
              {motion.status === 'denied'
                ? 'Motion blocked · touch on'
                : motion.status === 'needs_https'
                ? 'Motion needs HTTPS · touch on'
                : motion.status === 'enabled' && !sensorsSilent
                ? 'Finding motion sensor…'
                : 'No motion sensor · touch on'}
            </span>
          </span>
        )}
        {motion.status === 'enabled' && motion.sensorAlive && (
          <button
            type="button"
            data-testid="recenter-inline-btn"
            onClick={motion.recenter}
            className="tactile-btn px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 flex items-center gap-1"
          >
            <Crosshair className="w-3 h-3 text-sky-300" />
            <span>Zero</span>
          </button>
        )}
      </div>

      <button
        type="button"
        data-testid="toggle-touch-mode-btn"
        onClick={() => {
          vibrate(10);
          // Switching back to motion on an iPhone that has not allowed it yet: this tap is the
          // moment iOS lets us ask.
          if (touchFallback && motion.status === 'prompt') void motion.requestPermission();
          setTouchFallback((v) => !v);
        }}
        className="tactile-btn px-2.5 py-1.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/15 opacity-80 hover:opacity-100 flex items-center gap-1"
      >
        <Hand className="w-3 h-3" />
        <span>{touchFallback ? 'Wii Motion' : 'Touch Backup'}</span>
      </button>
    </div>
  );

  // ======================================================
  // INTRO SPLASH ON PHONE
  // ======================================================
  if (snapshot.phase === 'intro') {
    const info = getGameInstructions(snapshot.gameId);
    const usingMotion =
      wantsMotion &&
      (layout === 'archery'
        ? archeryGyroOn && motionReady
        : layout === 'shooter'
        ? shooterGyroOn && motionReady
        : !touchFallback);
    const mode: ControlMode = usingMotion ? 'motion' : 'touch';
    const iAmReady = readyTapped || Boolean(snapshot.readyPlayers?.includes(player.id));
    const secs = Math.max(1, Math.ceil(snapshot.introRemaining));

    const chooseTouch = () => {
      vibrate(10);
      if (layout === 'archery') setArcheryGyroOn(false);
      else if (layout === 'shooter') setShooterGyroOn(false);
      else setTouchChoice(true);
    };
    const chooseMotion = () => {
      vibrate(10);
      if (motion.status === 'prompt') void motion.requestPermission();
      if (layout === 'archery') setArcheryGyroOn(true);
      else if (layout === 'shooter') setShooterGyroOn(true);
      else setTouchChoice(null);
    };

    return (
      <div data-testid="phone-intro" className="flex-1 min-h-0 flex flex-col">
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pt-3 pb-2 space-y-3">
          <div className="flex items-center gap-3">
            <div
              className="w-16 h-16 rounded-2xl flex items-center justify-center shadow-xl border border-white/30 shrink-0"
              style={{
                background: `radial-gradient(circle at 30% 25%, ${def.accentColor}55, rgba(15,23,42,0.85))`,
              }}
            >
              <GameEmblem gameId={snapshot.gameId} size={50} />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-black uppercase tracking-widest text-amber-300">How to play</div>
              <h2 className="font-display text-2xl font-black tracking-tight leading-tight">{def.title}</h2>
            </div>
          </div>

          <p data-testid="phone-intro-goal" className="text-[15px] font-bold leading-snug text-amber-100">
            {info.goal}
          </p>

          <div className="rounded-2xl bg-black/30 border border-white/15 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <ControlModePill mode={mode} />
              {wantsMotion &&
                (mode === 'motion' ? (
                  <button
                    type="button"
                    data-testid="intro-use-touch-btn"
                    onClick={chooseTouch}
                    className="tactile-btn px-3 py-1.5 rounded-xl bg-white/10 border border-white/20 text-[11px] font-extrabold flex items-center gap-1.5"
                  >
                    <Hand className="w-3.5 h-3.5" />
                    <span>Use touch instead</span>
                  </button>
                ) : motion.status === 'prompt' ? (
                  <button
                    type="button"
                    data-testid="intro-enable-motion-btn"
                    onClick={chooseMotion}
                    className="tactile-btn btn-3d-sky px-3 py-1.5 rounded-xl text-[11px] font-extrabold flex items-center gap-1.5 animate-pulse"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>Turn on motion</span>
                  </button>
                ) : motion.status === 'enabled' && motion.sensorAlive ? (
                  <button
                    type="button"
                    data-testid="intro-use-motion-btn"
                    onClick={chooseMotion}
                    className="tactile-btn px-3 py-1.5 rounded-xl bg-white/10 border border-white/20 text-[11px] font-extrabold flex items-center gap-1.5"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>Use motion instead</span>
                  </button>
                ) : null)}
            </div>
            <div data-testid="phone-intro-steps">
              <HowToPlaySteps gameId={snapshot.gameId} mode={mode} />
            </div>
          </div>

          {layout === 'shooter' && (
            <div data-testid="shooter-class-picker" className="rounded-2xl bg-black/35 border border-rose-400/35 p-3 space-y-2">
              <div className="text-[10px] font-black uppercase tracking-widest text-amber-300">
                Pick Your Operative Class
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(() => {
                  const list = (snapshot.state.players as Array<Record<string, unknown>>) || [];
                  const me = list.find((p) => p.playerId === player.id);
                  const currentClass = String(me?.classId ?? 'agent');
                  return [
                    { id: 'agent', name: 'Agent', perk: 'Fast Reload +15% DMG' },
                    { id: 'breacher', name: 'Breacher', perk: 'Shotgun + 120 HP' },
                    { id: 'medic', name: 'Medic', perk: 'SMG + Auto-Shield' },
                    { id: 'sniper', name: 'Sniper', perk: 'Magnum + Crits' },
                  ].map((cls) => (
                    <button
                      key={cls.id}
                      type="button"
                      data-testid={`class-btn-${cls.id}`}
                      onClick={() => {
                        vibrate(14);
                        getSocket().emit('player:select_class', { classId: cls.id });
                      }}
                      className={`tactile-btn p-2 rounded-xl border-2 text-left transition ${
                        currentClass === cls.id
                          ? 'bg-amber-300 text-slate-950 border-white shadow'
                          : 'bg-white/8 text-white border-white/15'
                      }`}
                    >
                      <div className="font-display font-black text-xs leading-tight">{cls.name}</div>
                      <div className={`text-[10px] font-bold ${currentClass === cls.id ? 'text-slate-800' : 'opacity-75'}`}>
                        {cls.perk}
                      </div>
                    </button>
                  ));
                })()}
              </div>
            </div>
          )}

          {wantsMotion && mode === 'touch' && !(motion.status === 'enabled' && motion.sensorAlive) && (
            <p className="text-[12px] font-semibold opacity-75 leading-snug px-1">
              {motion.status === 'prompt'
                ? 'This game can also be played by swinging and tilting your phone. Tap “Turn on motion” to allow it.'
                : motion.status === 'denied'
                ? 'Motion is blocked for this page on your phone, so you are on touch controls. They work just as well.'
                : motion.status === 'needs_https'
                ? 'Motion sensors need a secure (https) page, so you are on touch controls.'
                : 'No motion sensor answered on this device, so you are on touch controls. They work just as well.'}
            </p>
          )}
        </div>

        <div className="shrink-0 px-4 pb-4 pt-2 space-y-2">
          <button
            type="button"
            data-testid="intro-ready-btn"
            disabled={iAmReady}
            onClick={() => {
              vibrate(20);
              setReadyTapped(true);
              if (wantsMotion && motion.status === 'prompt' && touchChoice !== true) {
                void motion.requestPermission();
              }
              // Tapping means looking at the phone: the best moment to learn where the TV is.
              motion.zeroHeading();
              getSocket().emit('player:ready', {});
            }}
            className={`tactile-btn w-full py-4 rounded-2xl font-display font-black text-xl flex items-center justify-center gap-2 ${
              iAmReady ? 'bg-emerald-600/80 border-2 border-emerald-300/70 text-white' : 'btn-3d-gold'
            }`}
          >
            {iAmReady ? (
              <>
                <Check className="w-6 h-6" />
                <span>Ready!</span>
              </>
            ) : (
              <span>I&rsquo;m Ready!</span>
            )}
          </button>
          <div data-testid="phone-intro-countdown" className="text-center text-[12px] font-bold opacity-80">
            {iAmReady ? `Waiting for the others · starts in ${secs}s` : `Starts in ${secs}s, or as soon as everyone is ready`}
          </div>
          {usingMotion && !iAmReady && (
            <div data-testid="phone-intro-face-tv" className="text-center text-[11px] font-semibold opacity-70">
              Point your phone at the TV, then tap Ready. That tells the TV which way you are facing.
            </div>
          )}
          {player.isVip && (
            <button
              type="button"
              data-testid="intro-host-start-btn"
              onClick={() => {
                vibrate(15);
                getSocket().emit('control:skip_intro', {});
              }}
              className="tactile-btn mx-auto block px-4 py-1.5 rounded-xl bg-white/10 border border-white/15 text-[11px] font-extrabold opacity-85"
            >
              Host: start now for everyone →
            </button>
          )}
        </div>
      </div>
    );
  }

  // ======================================================
  // 1. WII SPORTS BOWLING — 1-AT-A-TIME FULL-SCREEN ALLEY + MOTION GRIP
  // ======================================================
  if (layout === 'bowling') {
    const lanes = (snapshot.state.lanes as Array<Record<string, unknown>>) || [];
    const maxFrames = Number(snapshot.state.maxFrames ?? 4);
    const activeBowlerId = String(snapshot.state.activeBowlerId ?? player.id);
    const onDeckId = String(snapshot.state.onDeckId ?? '');
    const isMyTurn = !snapshot.state.activeBowlerId || activeBowlerId === player.id;
    const activeLane = lanes.find((l) => l.playerId === activeBowlerId) ?? lanes[0];
    const myLane = lanes.find((l) => l.playerId === player.id);
    const pins = (myLane?.pins as Array<{ id?: number; standing: boolean }>) || [];
    const standingPins = pins.filter((p) => p.standing).length;
    const isRolling = Boolean((myLane?.ball as { active?: boolean } | undefined)?.active);
    const isDone = Boolean(myLane?.done);

    if (!isMyTurn && activeLane) {
      const activePins = ((activeLane.pins as Array<{ standing: boolean }>) || []).filter((p) => p.standing).length;
      const isNext = onDeckId === player.id;
      return (
        <div data-testid="bowling-spectator-card" className="controller-surface flex-1 flex flex-col justify-between p-4 gap-3">
          <div className="glass-dark rounded-2xl p-3 flex items-center justify-between text-xs font-black">
            <span className={isNext ? 'text-amber-300 animate-pulse' : 'text-sky-300'}>
              {isNext ? 'YOU ARE UP NEXT!' : 'BOWLING LOUNGE'}
            </span>
            <span className="opacity-85">
              Your Score: {snapshot.scores[player.id] ?? 0} pts
            </span>
          </div>

          <div className="flex-1 rounded-[2rem] wii-chassis border-2 border-white/22 flex flex-col items-center justify-center text-center p-6 gap-3">
            <div
              className="w-16 h-16 rounded-full border-4 border-white shadow-xl flex items-center justify-center font-display font-black text-2xl"
              style={{ backgroundColor: String(activeLane.color || '#2563EB') }}
            >
              {String(activeLane.name || 'P')[0]}
            </div>
            <div className="text-[11px] font-black uppercase tracking-widest text-amber-300">
              Watch the Big Screen
            </div>
            <div className="font-display text-3xl font-black tracking-tight">
              {String(activeLane.name || 'Bowler')} is Bowling!
            </div>
            <p className="text-xs font-bold opacity-85">
              Frame {String(activeLane.frame ?? 1)}/{maxFrames} · Ball {String(activeLane.ballInFrame ?? 1)} · {activePins} Pins Up
            </p>
            {Boolean(activeLane.banner) && (
              <div className="px-4 py-1.5 rounded-full bg-amber-400 text-slate-950 font-display font-black text-sm">
                {String(activeLane.banner)}
              </div>
            )}
            <button
              type="button"
              data-testid="spectator-cheer-btn"
              onClick={() => {
                vibrate(18);
                sendInput({ type: 'cheer' });
                showSwingFlash('CHEER SENT!');
              }}
              className="tactile-btn btn-3d-gold mt-2 px-7 py-3.5 rounded-2xl font-display font-black text-lg"
            >
              {lastSwingFeedback || 'CHEER!'}
            </button>
          </div>

          {renderMotionFooter()}
        </div>
      );
    }

    return (
      <div className="controller-surface flex-1 flex flex-col justify-between p-4 gap-3">
        {/* Live Frame + 10-Pin Rack + Lane Aim Bar */}
        <div className="glass-dark rounded-2xl p-3 space-y-2">
          <div className="flex items-center justify-between text-xs font-black tracking-wide">
            <span className="text-amber-300">
              YOUR TURN · F{String(myLane?.frame ?? 1)}/{maxFrames} · BALL {String(myLane?.ballInFrame ?? 1)}
            </span>
            <span className="text-sky-300">{standingPins} PINS STANDING</span>
          </div>

          {!touchFallback && pins.length > 0 && (
            <div className="flex flex-col items-center gap-1 py-0.5">
              {[[7, 8, 9, 10], [4, 5, 6], [2, 3], [1]].map((row, rIdx) => (
                <div key={rIdx} className="flex items-center gap-2.5">
                  {row.map((pinId) => {
                    const pObj = pins.find((x) => x.id === pinId);
                    const up = Boolean(pObj?.standing);
                    return (
                      <span
                        key={pinId}
                        className={`w-3 h-3 rounded-full border-2 transition ${
                          up
                            ? 'bg-white border-rose-500 shadow-[0_0_8px_rgba(255,255,255,0.6)]'
                            : 'bg-white/10 border-white/15 scale-75'
                        }`}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          )}

          {/* Lane Rail Alignment Indicator + Fine Nudge Arrows */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                const next = Math.max(-0.65, Number((bowlAim - 0.12).toFixed(2)));
                setBowlAim(next);
                sendInput({ type: 'aim', x: next, spin: bowlSpin });
                vibrate(10);
              }}
              className="tactile-btn touch-none px-3 py-1.5 rounded-lg bg-white/12 border border-white/20 text-xs font-black"
              aria-label="Aim Left"
            >
              ◀
            </button>
            <div className="relative flex-1 h-3.5 rounded-full bg-slate-950 border border-white/20 overflow-hidden shadow-inner">
              <div className="absolute inset-y-0 left-1/2 w-0.5 bg-white/20" />
              <div
                className="absolute top-0.5 bottom-0.5 w-7 -ml-3.5 rounded-full bg-gradient-to-r from-amber-300 to-amber-500 shadow-[0_0_10px_#FACC15]"
                style={{ left: `${50 + bowlAim * 65}%` }}
              />
            </div>
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                const next = Math.min(0.65, Number((bowlAim + 0.12).toFixed(2)));
                setBowlAim(next);
                sendInput({ type: 'aim', x: next, spin: bowlSpin });
                vibrate(10);
              }}
              className="tactile-btn touch-none px-3 py-1.5 rounded-lg bg-white/12 border border-white/20 text-xs font-black"
              aria-label="Aim Right"
            >
              ▶
            </button>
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
                  { id: 'left', label: 'Left Hook', val: -0.75 },
                  { id: 'straight', label: 'Straight', val: 0 },
                  { id: 'right', label: 'Right Hook', val: 0.75 },
                ].map((s) => (
                  <button
                    type="button"
                    key={s.id}
                    data-testid={`bowling-spin-${s.id}`}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      setBowlSpin(s.val);
                      sendInput({ type: 'aim', x: bowlAim, spin: s.val });
                      vibrate(12);
                    }}
                    className={`touch-none py-1.5 rounded-xl text-xs font-extrabold border ${
                      bowlSpin === s.val ? 'btn-3d-gold !transform-none !shadow' : 'bg-white/10 border-white/15'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Center Wii Motion Bowling Hardware Grip (Authentic Wii B-Trigger Hold -> Swing -> Release!) */}
        {renderMotionPromptBanner()}
        {!touchFallback ? (
          <div
            data-testid="bowling-motion-grip"
            onPointerDown={(e) => {
              e.preventDefault();
              if (motion.status === 'prompt') {
                void motion.requestPermission();
                return;
              }
              if (isRolling || isDone) return;
              holdingGripRef.current = true;
              setHoldingGrip(true);
              sendInput({ type: 'hold', active: true });
              motion.beginHold();
              vibrate(18);
              try {
                e.currentTarget.setPointerCapture?.(e.pointerId);
              } catch {
                // ignore on iOS WKWebView
              }
            }}
            onPointerUp={() => {
              if (!holdingGripRef.current) return;
              // Authentic Wii B-Trigger release: release thumb during forward swing to launch ball!
              const thrown = motion.releaseHold();
              holdingGripRef.current = false;
              setHoldingGrip(false);
              sendInput({ type: 'hold', active: false });
              if (!thrown) showSwingFlash('Swing forward & let go at the front!');
            }}
            onPointerCancel={() => {
              motion.cancelHold();
              holdingGripRef.current = false;
              setHoldingGrip(false);
              sendInput({ type: 'hold', active: false });
            }}
            className={`flex-1 rounded-[2rem] border-2 flex flex-col items-center justify-center text-center p-5 transition ${
              isDone
                ? 'bg-emerald-950/60 border-emerald-400/60'
                : isRolling
                ? 'bg-sky-950/60 border-sky-400/60'
                : holdingGrip
                ? 'bg-gradient-to-b from-amber-500/40 via-orange-600/35 to-rose-700/45 border-amber-300 scale-[0.985] shadow-[0_0_36px_rgba(251,191,36,0.45)]'
                : 'wii-chassis border-white/22'
            }`}
          >
            <BowlingHardwareSvg active={holdingGrip} intensity={holdingGrip ? motion.liveIntensity : 0} color={player.color} />
            <div className="font-display text-2xl font-bold mt-2 tracking-tight">
              {isDone
                ? `ALL ${maxFrames} FRAMES COMPLETE!`
                : isRolling
                ? 'ROLLING DOWN ALLEY…'
                : holdingGrip
                ? 'SWING & RELEASE THUMB!'
                : 'HOLD BALL TO BOWL'}
            </div>
            <p className="text-xs opacity-90 mt-1.5 max-w-xs font-bold">
              {lastSwingFeedback ||
                (holdingGrip
                  ? 'Watch your arm on the TV! Pull back, swing forward & let go!'
                  : '1. Tilt or tap ◀ ▶ to line up · 2. HOLD ball, swing arm & let go!')}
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
            className="flex-1 rounded-[2rem] wii-chassis border-2 border-dashed border-amber-300/65 flex flex-col items-center justify-center text-center p-5"
          >
            <BowlingHardwareSvg active intensity={0.4} color={player.color} />
            <div className="font-display text-2xl font-black mt-2">SWIPE UP TO BOWL!</div>
            <p className="text-xs opacity-75 mt-1">Touch Backup Mode</p>
          </div>
        )}

        {renderMotionFooter()}
      </div>
    );
  }

  // ======================================================
  // 2. WII SPORTS TENNIS — PURE MOTION RACKET + SERVE TOSS + COURT ROTATION
  // ======================================================
  if (layout === 'tennis') {
    const ball = snapshot.state.ball as
      | {
          targetPlayerId?: string;
          serverId?: string;
          servePhase?: string;
          tossProgress?: number;
          inWindow?: boolean;
          sweetSpot?: boolean;
          progress?: number;
          rally?: number;
        }
      | undefined;
    const players = (snapshot.state.players as Array<Record<string, unknown>>) || [];
    const me = players.find((p) => p.playerId === player.id);
    const isNear = Number(me?.side ?? 0) === 0;
    const onCourt = me?.onCourt !== false;
    const isServer = ball?.servePhase !== 'rally' && ball?.serverId === player.id;
    const isTossed = isServer && ball?.servePhase === 'tossed';
    const isMyBall = ball?.servePhase === 'rally' && ball?.targetPlayerId === player.id;
    const isSweet = (isMyBall && Boolean(ball?.sweetSpot)) || (isTossed && (ball?.tossProgress ?? 0) >= 0.34 && (ball?.tossProgress ?? 0) <= 0.7);
    const isHot = (isMyBall && Boolean(ball?.inWindow)) || isServer;
    const progPct = Math.max(0, Math.min(100, Math.round(Number(ball?.progress ?? 0) * 100)));
    const aimPct = Math.max(8, Math.min(92, Math.round((tennisDir + 1) * 50)));

    if (!onCourt) {
      const teamScores = (snapshot.state.teamScores as [number, number]) || [0, 0];
      return (
        <div data-testid="tennis-bench-card" className="controller-surface flex-1 flex flex-col justify-between p-4 gap-3">
          <div className="glass-dark rounded-2xl p-3 flex items-center justify-between text-xs font-black">
            <span className="text-amber-300 animate-pulse">NEXT POINT ON COURT!</span>
            <span>
              A {teamScores[0]} – {teamScores[1]} B
            </span>
          </div>
          <div className="flex-1 rounded-[2rem] wii-chassis border-2 border-white/22 flex flex-col items-center justify-center text-center p-6 gap-3">
            <TennisRacketSvg hot={false} />
            <div className="font-display text-3xl font-black">SIDELINE BENCH</div>
            <p className="text-xs font-bold opacity-85 max-w-xs">
              Team {isNear ? 'A' : 'B'} · You rotate onto the court on the very next point!
            </p>
            <button
              type="button"
              data-testid="spectator-cheer-btn"
              onClick={() => {
                vibrate(18);
                sendInput({ type: 'cheer' });
                showSwingFlash('CHEER SENT!');
              }}
              className="tactile-btn btn-3d-gold mt-2 px-7 py-3.5 rounded-2xl font-display font-black text-lg"
            >
              {lastSwingFeedback || 'CHEER TEAM!'}
            </button>
          </div>
          {renderMotionFooter()}
        </div>
      );
    }

    return (
      <div className="controller-surface flex-1 flex flex-col justify-between p-4 gap-3">
        {/* Top Live Court Aim & Timing Strip */}
        <div className="glass-dark rounded-2xl p-2.5 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-black px-1">
            <span className="flex items-center gap-1.5">
              <span className={`w-2.5 h-2.5 rounded-full ${isNear ? 'bg-rose-500' : 'bg-sky-400'}`} />
              <span>{isNear ? 'TEAM A · NEAR' : 'TEAM B · FAR'}</span>
            </span>
            <span className="text-amber-300">
              AIM: {tennisDir < -0.22 ? '◀ CROSS LEFT' : tennisDir > 0.22 ? 'CROSS RIGHT ▶' : 'CENTER DRIVE'}
            </span>
          </div>

          {/* Live Gyro Racket Aim Bar */}
          <div className="relative h-2.5 rounded-full bg-slate-950 border border-white/20 overflow-hidden">
            <div className="absolute inset-y-0 left-1/2 w-0.5 bg-white/25" />
            <div
              className="absolute top-0 bottom-0 w-7 -ml-3.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#34D399]"
              style={{ left: `${aimPct}%` }}
            />
          </div>

          {/* Live Incoming Timing Bar */}
          {isMyBall && (
            <div className="space-y-1">
              <div className="flex justify-between text-[9px] font-black uppercase tracking-wider opacity-80">
                <span>Early (Cross)</span>
                <span className="text-amber-300">Gold Smash</span>
                <span>Late (Line)</span>
              </div>
              <div className="relative h-2.5 rounded-full bg-slate-950 border border-white/20 overflow-hidden">
                <div className="absolute inset-y-0 left-[74%] w-[24%] bg-amber-400/35 border-x border-amber-300" />
                <div
                  className={`h-full transition-all duration-75 ${isSweet ? 'bg-amber-300' : 'bg-emerald-400'}`}
                  style={{ width: `${progPct}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {renderMotionPromptBanner()}
        {!touchFallback ? (
          <div
            data-testid="tennis-motion-racket"
            onPointerDown={() => {
              if (motion.status === 'prompt') {
                void motion.requestPermission();
              }
            }}
            className={`touch-none flex-1 rounded-[2rem] border-2 flex flex-col items-center justify-center text-center p-5 transition-colors text-white ${
              isSweet
                ? 'bg-gradient-to-br from-amber-500 via-orange-500 to-rose-600 border-yellow-200 animate-pulse shadow-[0_0_40px_rgba(250,204,21,0.55)]'
                : isHot
                ? 'bg-gradient-to-br from-emerald-500 to-teal-600 border-emerald-200 shadow-[0_0_32px_rgba(16,185,129,0.45)]'
                : isMyBall
                ? 'bg-gradient-to-b from-emerald-900/90 to-slate-950 border-emerald-400/70'
                : 'wii-chassis border-white/22'
            }`}
          >
            <div
              className="mb-2 transition-transform duration-75"
              style={{
                transform: `rotate(${motion.liveTilt.rawRollDeg * 0.85}deg) scale(${1 + motion.liveIntensity * 0.24})`,
              }}
            >
              <TennisRacketSvg hot={isSweet || isHot} />
            </div>
            <div className="font-display text-3xl font-bold tracking-tight">
              {isTossed
                ? 'SMASH AT PEAK!'
                : isServer
                ? 'FLICK UP TO SERVE!'
                : isSweet
                ? 'SMASH NOW!'
                : isHot
                ? 'SWING NOW!'
                : isMyBall
                ? 'BALL INCOMING…'
                : 'HOLD LIKE A RACKET'}
            </div>
            <p className="text-xs font-extrabold opacity-90 mt-2 max-w-xs">
              {lastSwingFeedback ||
                (isServer
                  ? isTossed
                    ? 'Whip racket forward at the top of the toss for a 118 MPH Rocket Serve!'
                    : 'Flick your phone up to toss the ball — then swing to serve!'
                  : me?.lastCallout
                  ? String(me.lastCallout)
                  : 'Move right = Forehand · Move left = Backhand · Twist = Topspin/Slice · Flick Up = Lob!')}
            </p>
            <div className="w-48 h-2.5 rounded-full bg-black/35 overflow-hidden mt-3 border border-white/25">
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
                { id: 'left', label: 'CROSS LEFT', val: -0.9 },
                { id: 'center', label: 'CENTER', val: 0 },
                { id: 'right', label: 'CROSS RIGHT', val: 0.9 },
              ].map((d) => (
                <button
                  type="button"
                  key={d.id}
                  data-testid={`tennis-dir-${d.id}`}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    setTennisDir(d.val);
                    vibrate(10);
                  }}
                  className={`touch-none py-3 rounded-2xl text-xs font-black border ${
                    tennisDir === d.val ? 'btn-3d-emerald !transform-none !shadow' : 'bg-white/10 border-white/15'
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
              className="tactile-btn btn-3d-emerald flex-1 rounded-3xl font-display text-3xl font-black flex flex-col items-center justify-center gap-2"
            >
              <TennisRacketSvg hot />
              <span>{isTossed ? 'SMASH SERVE!' : isServer ? 'TOSS SERVE!' : 'SWING!'}</span>
            </button>
            <button
              data-testid="tennis-lob-btn"
              onPointerDown={() => sendInput({ type: 'swing', dir: tennisDir, lob: true })}
              className="tactile-btn btn-3d-sky py-3.5 rounded-2xl font-display font-black text-sm"
            >
              HIGH LOB SHOT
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

    const gyroAiming = archeryGyroOn && motion.status === 'enabled' && motion.sensorAlive;

    const updateCrosshair = (e: React.PointerEvent<HTMLDivElement>) => {
      // Dragging takes over from tilt aiming, otherwise the next tilt reading snaps the crosshair back.
      if (archeryGyroOn) setArcheryGyroOn(false);
      const rect = e.currentTarget.getBoundingClientRect();
      const nx = Math.max(-0.95, Math.min(0.95, ((e.clientX - rect.left) / rect.width) * 2 - 1));
      const ny = Math.max(-0.85, Math.min(0.85, ((e.clientY - rect.top) / rect.height) * 2 - 1));
      setArcheryAim({ x: nx, y: ny });
      sendInput({ type: 'aim', x: nx, y: ny, drawing: drawingBow, tension: bowTension });
    };

    return (
      <div className="controller-surface flex-1 flex flex-col p-4 gap-3">
        <div className="flex items-center justify-between px-3 py-2 rounded-xl glass-dark text-xs font-extrabold gap-2">
          <span>
            R{String(snapshot.state.round ?? 1)}/3 · {arrowsLeft} Arrows
          </span>
          <button
            type="button"
            onClick={() => {
              const next = !gyroAiming;
              setArcheryGyroOn(next);
              if (next && motion.status === 'prompt') void motion.requestPermission();
              else if (next) motion.recenter();
              vibrate(12);
            }}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-black border flex items-center gap-1 ${
              gyroAiming ? 'btn-3d-gold !transform-none !shadow' : 'bg-white/10 border-white/20'
            }`}
          >
            <Target className="w-3 h-3" />
            <span>{gyroAiming ? 'Gyro Scope' : 'Touch Drag'}</span>
          </button>
          <span className="text-sky-300 inline-flex items-center gap-1">
            <Wind className="w-3.5 h-3.5" />
            <span>
              {wind.x >= 0 ? '→' : '←'} {Math.round(Math.abs(wind.x) * 100)}
            </span>
          </span>
        </div>

        <div
          data-testid="archery-aim-pad"
          onPointerDown={(e) => {
            e.preventDefault();
            archeryPointerRef.current = e.pointerId;
            updateCrosshair(e);
            try {
              e.currentTarget.setPointerCapture?.(e.pointerId);
            } catch {
              // ignore on iOS WKWebView
            }
          }}
          onPointerMove={(e) => {
            if (archeryPointerRef.current === e.pointerId) updateCrosshair(e);
          }}
          onPointerUp={(e) => {
            if (archeryPointerRef.current === e.pointerId) archeryPointerRef.current = null;
          }}
          onPointerCancel={(e) => {
            if (archeryPointerRef.current === e.pointerId) archeryPointerRef.current = null;
          }}
          className="relative flex-1 rounded-[2rem] wii-chassis border-2 border-sky-400/45 overflow-hidden flex items-center justify-center"
        >
          {/* Decorative target concentric optical scope rings */}
          <div className="w-44 h-44 rounded-full border border-sky-300/15 pointer-events-none flex items-center justify-center">
            <div className="w-24 h-24 rounded-full border border-sky-300/20" />
          </div>
          <div className="absolute bottom-3 text-[11px] font-bold opacity-65 pointer-events-none text-center px-4">
            {gyroAiming ? 'TILT PHONE LIKE A BOW SCOPE TO AIM (OR DRAG)' : 'DRAG TO AIM CROSSHAIR ON TV'}
          </div>
          <div
            className="absolute w-11 h-11 -ml-5.5 -mt-5.5 rounded-full border-4 border-amber-400 shadow-[0_0_16px_rgba(250,204,21,0.75)] pointer-events-none flex items-center justify-center"
            style={{
              left: `${(archeryAim.x + 1) * 50}%`,
              top: `${(archeryAim.y + 1) * 50}%`,
              marginLeft: -22,
              marginTop: -22,
            }}
          >
            <div className="w-2 h-2 rounded-full bg-rose-500" />
          </div>
        </div>

        <button
          data-testid="primary-action-btn"
          disabled={arrowsLeft <= 0}
          onPointerDown={(e) => {
            // Keep the string "held" even if the thumb slides off the button while aiming.
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {
              // older browsers
            }
            setDrawingBow(true);
            setBowTension(0.78);
            vibrate(15);
          }}
          onPointerUp={() => {
            if (!drawingBow) return;
            const t = Math.max(0.78, bowTension);
            setDrawingBow(false);
            setBowTension(0);
            vibrate(30);
            sendInput({ type: 'shoot', x: archeryAim.x, y: archeryAim.y, tension: t });
          }}
          onPointerCancel={() => {
            // The system took the touch away (notification, gesture): let the string down, do not fire.
            setDrawingBow(false);
            setBowTension(0);
          }}
          className="tactile-btn btn-3d-gold py-5 rounded-3xl font-display text-2xl font-black disabled:opacity-40"
        >
          {arrowsLeft <= 0
            ? 'ARROWS FIRED — WATCH TV!'
            : drawingBow
            ? `RELEASE TO FIRE! (${Math.round(bowTension * 100)}%)`
            : 'HOLD & RELEASE BOWSTRING'}
        </button>
      </div>
    );
  }

  // ======================================================
  // 3B. DEAD SECTOR: CRISIS — IPHONE LIGHT-GUN, ARMORY & COVER PAD
  // ======================================================
  if (layout === 'shooter') {
    const playersList = (snapshot.state.players as Array<Record<string, unknown>>) || [];
    const me = playersList.find((p) => p.playerId === player.id);
    const phaseMode = String(snapshot.state.phaseMode ?? 'combat');
    const phaseTimer = Number(snapshot.state.phaseTimer ?? 0);
    const loopNum = Number(snapshot.state.loop ?? 1);
    const continuesLeft = Number(snapshot.state.continuesLeft ?? 0);
    const hp = Number(me?.hp ?? 100);
    const maxHp = Number(me?.maxHp ?? 100);
    const shields = Number(me?.shields ?? 0);
    const downed = Boolean(me?.downed);
    const inCover = Boolean(me?.inCover) || shooterCoverHeld;
    const targetedByDanger = Boolean(me?.targetedByDanger);
    const weapon = String(me?.weapon ?? 'pistol');
    const weaponLabel = String(me?.weaponLabel ?? '9MM PISTOL');
    const primaryWeapon = me?.primaryWeapon ? String(me.primaryWeapon) : null;
    const primaryLabel = me?.primaryLabel ? String(me.primaryLabel) : null;
    const ammo = Number(me?.ammo ?? 12);
    const maxAmmo = Number(me?.maxAmmo ?? 12);
    const reloading = Boolean(me?.reloading);
    const combo = Number(me?.combo ?? 0);
    const callout = String(me?.lastCallout ?? '');
    const stageNum = Number(snapshot.state.stage ?? 1);
    const upgradeChoices = (me?.upgradeChoices as Array<{ id: string; title: string; desc: string; accent: string; tag: string }>) || [];
    const pickedUpgradeId = me?.pickedUpgradeId ? String(me.pickedUpgradeId) : null;
    const recentPerks = (me?.recentPerks as string[]) || [];
    const gyroAiming = shooterGyroOn && motion.status === 'enabled' && motion.sensorAlive;

    // 1. BETWEEN-ROUND ARMORY UPGRADE DRAFT ON PHONE!
    if (phaseMode === 'upgrade') {
      return (
        <div
          data-testid="phone-armory-screen"
          className="controller-surface flex-1 flex flex-col p-3.5 gap-3 overflow-y-auto overscroll-contain"
        >
          <div className="rounded-2xl glass-dark border-2 border-amber-300/60 p-3 text-center">
            <div className="text-[10px] font-black uppercase tracking-widest text-amber-300">
              Area Clear · Tactical Armory · {Math.max(1, Math.ceil(phaseTimer))}s
            </div>
            <h2 className="font-arcade text-2xl game-stroke-sm mt-0.5">
              {pickedUpgradeId ? 'UPGRADE LOCKED IN!' : 'CHOOSE 1 UPGRADE'}
            </h2>
            <p className="text-[11px] font-bold opacity-85 mt-0.5">
              {pickedUpgradeId ? 'Waiting for squadmates to lock in…' : 'Tap a card below to power up your build!'}
            </p>
          </div>

          <div className="flex-1 flex flex-col gap-2.5 justify-center">
            {upgradeChoices.map((card, idx) => {
              const isPicked = pickedUpgradeId === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  data-testid={`phone-upgrade-card-${idx}`}
                  disabled={Boolean(pickedUpgradeId)}
                  onClick={() => {
                    vibrate([18, 22, 30]);
                    sendInput({ type: 'pick_upgrade', upgradeId: card.id });
                  }}
                  className={`tactile-btn p-4 rounded-2xl border-2 text-left transition flex items-center justify-between gap-3 ${
                    isPicked
                      ? 'bg-emerald-500/35 border-emerald-300 ring-2 ring-white'
                      : pickedUpgradeId
                      ? 'bg-white/5 border-white/10 opacity-45'
                      : 'bg-slate-900/90 border-white/30 hover:border-amber-300'
                  }`}
                  style={!pickedUpgradeId ? { boxShadow: `0 5px 0 ${card.accent}66` } : undefined}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase text-slate-950"
                        style={{ backgroundColor: card.accent }}
                      >
                        {card.tag}
                      </span>
                      <span className="font-display font-black text-base text-white leading-tight">{card.title}</span>
                    </div>
                    <div className="text-xs font-bold text-white/85 leading-snug">{card.desc}</div>
                  </div>
                  {isPicked && <Check className="w-6 h-6 text-emerald-300 shrink-0" />}
                </button>
              );
            })}
          </div>

          {recentPerks.length > 0 && (
            <div className="text-center text-[10px] font-extrabold opacity-75">
              Your Build: {recentPerks.join(' · ')}
            </div>
          )}
        </div>
      );
    }

    // 2. SQUAD DOWN — CONTINUE? SCREEN ON PHONE
    if (phaseMode === 'continue_prompt') {
      return (
        <div
          data-testid="phone-continue-screen"
          className="controller-surface flex-1 flex flex-col items-center justify-center p-5 text-center gap-4"
        >
          <div className="px-4 py-1 rounded-full bg-rose-600 text-white text-xs font-black uppercase tracking-wider animate-pulse">
            Squad Down · {Math.max(1, Math.ceil(phaseTimer))}s
          </div>
          <h2 className="font-arcade text-4xl text-amber-300 game-stroke-lg">CONTINUE?</h2>
          <p className="text-sm font-bold text-white/90 max-w-xs">
            {continuesLeft} Tactical Drop{continuesLeft === 1 ? '' : 's'} remaining — keep ALL weapons &amp; upgrades!
          </p>
          {player.isVip ? (
            <div className="w-full space-y-2.5 pt-2">
              <button
                type="button"
                data-testid="phone-use-continue-btn"
                onClick={() => {
                  vibrate([25, 25, 45]);
                  getSocket().emit('control:coop_action', { action: 'use_continue' });
                }}
                className="tactile-btn btn-3d-emerald w-full py-4 rounded-2xl font-arcade text-xl tracking-wide"
              >
                DROP BACK IN! ({continuesLeft} LEFT)
              </button>
              <button
                type="button"
                data-testid="phone-decline-continue-btn"
                onClick={() => getSocket().emit('control:coop_action', { action: 'decline_continue' })}
                className="tactile-btn w-full py-3 rounded-2xl bg-white/10 border border-white/20 font-bold text-sm"
              >
                End Run &amp; View Debrief
              </button>
            </div>
          ) : (
            <p className="text-xs font-bold opacity-75">Waiting for VIP / TV Host to deploy Tactical Drop…</p>
          )}
        </div>
      );
    }

    // 3. BOSS DEFEATED — LOOP ESCALATION OR EXTRACT ON PHONE
    if (phaseMode === 'loop_choice') {
      return (
        <div
          data-testid="phone-loop-screen"
          className="controller-surface flex-1 flex flex-col items-center justify-center p-5 text-center gap-4"
        >
          <div className="px-4 py-1 rounded-full bg-amber-300 text-slate-950 text-xs font-black uppercase tracking-wider">
            Boss Defeated · Loop {loopNum} Complete!
          </div>
          <h2 className="font-arcade text-3xl text-white game-stroke-lg">KEEP PUSHING?</h2>
          <p className="text-sm font-bold text-amber-100 max-w-xs">
            Enter Loop {loopNum + 1} Overdrive to keep your entire build, earn +1 Continue &amp; fight mutated hordes — or Extract for victory!
          </p>
          {player.isVip ? (
            <div className="w-full space-y-2.5 pt-2">
              <button
                type="button"
                data-testid="phone-next-loop-btn"
                onClick={() => {
                  vibrate([25, 20, 45]);
                  getSocket().emit('control:coop_action', { action: 'next_loop' });
                }}
                className="tactile-btn btn-3d-primary w-full py-4 rounded-2xl font-arcade text-xl tracking-wide"
              >
                ENTER LOOP {loopNum + 1} OVERDRIVE!
              </button>
              <button
                type="button"
                data-testid="phone-extract-btn"
                onClick={() => getSocket().emit('control:coop_action', { action: 'extract_win' })}
                className="tactile-btn btn-3d-gold w-full py-3.5 rounded-2xl font-display font-black text-base"
              >
                Extract to Chopper (Win!)
              </button>
            </div>
          ) : (
            <p className="text-xs font-bold opacity-75">VIP / TV Host chooses Loop {loopNum + 1} or Extraction…</p>
          )}
        </div>
      );
    }

    const fireOnce = (aimX = shooterAimRef.current.x, aimY = shooterAimRef.current.y) => {
      if (downed || inCover) return;
      vibrate(weapon === 'shotgun' || weapon === 'magnum' ? [22, 16, 26] : 14);
      sendInput({ type: 'shoot', x: aimX, y: aimY });
      setShooterMuzzleKick(true);
      setTimeout(() => setShooterMuzzleKick(false), 85);
    };

    const updateTouchAim = (e: React.PointerEvent<HTMLDivElement>) => {
      if (shooterGyroOn) setShooterGyroOn(false);
      const rect = e.currentTarget.getBoundingClientRect();
      const nx = Math.max(-0.96, Math.min(0.96, ((e.clientX - rect.left) / rect.width) * 2 - 1));
      const ny = Math.max(-0.9, Math.min(0.9, ((e.clientY - rect.top) / rect.height) * 2 - 1));
      setShooterAim({ x: nx, y: ny });
      sendInput({ type: 'aim', x: nx, y: ny });
      return { x: nx, y: ny };
    };

    const hpPct = Math.max(0, Math.min(100, (hp / Math.max(1, maxHp)) * 100));

    return (
      <div
        data-testid="shooter-controller"
        className="controller-surface flex-1 flex flex-col p-3 gap-2.5 min-h-0"
      >
        {/* Tactical Vitals & Mode Strip */}
        <div className="rounded-2xl glass-dark p-2.5 space-y-2 shrink-0 border border-rose-400/35">
          <div className="flex items-center justify-between gap-2 text-xs font-extrabold">
            <div className="flex items-center gap-1.5 flex-wrap">
              <Heart className={`w-4 h-4 ${hpPct <= 30 ? 'text-rose-500 animate-pulse' : 'text-emerald-400'}`} />
              <span className="font-display font-black text-sm">
                {downed ? 'DOWNED!' : `${hp}/${maxHp}`}
              </span>
              {shields > 0 && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-sky-400/25 border border-sky-300/60 text-sky-200 font-black">
                  🛡 {shields}
                </span>
              )}
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/10 text-amber-200 font-black">
                L{loopNum} · S{stageNum}/4
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {gyroAiming && (
                <button
                  type="button"
                  data-testid="shooter-zero-btn"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    motion.zeroHeading();
                    motion.recenter();
                    setShooterAim({ x: 0, y: 0 });
                    sendInput({ type: 'aim', x: 0, y: 0 });
                    showSwingFlash('SIGHT CENTERED!');
                    vibrate([12, 20, 12]);
                  }}
                  className="tactile-btn px-2.5 py-1 rounded-lg bg-sky-500/30 border border-sky-300/60 text-[11px] font-black text-sky-100 flex items-center gap-1"
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  <span>Zero Aim</span>
                </button>
              )}
              <button
                type="button"
                data-testid="shooter-aim-mode-btn"
                onClick={() => {
                  const next = !gyroAiming;
                  setShooterGyroOn(next);
                  if (next && motion.status === 'prompt') void motion.requestPermission();
                  else if (next) {
                    motion.zeroHeading();
                    motion.recenter();
                  }
                  vibrate(12);
                }}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-black border flex items-center gap-1 ${
                  gyroAiming ? 'btn-3d-gold !transform-none !shadow' : 'bg-white/10 border-white/25'
                }`}
              >
                <Target className="w-3 h-3" />
                <span>{gyroAiming ? 'Gyro Gun' : 'Touch Aim'}</span>
              </button>
            </div>
          </div>

          {/* Health Bar + Weapon Switcher */}
          <div className="flex items-center gap-2">
            <div className="flex-1 h-2.5 rounded-full bg-slate-950 border border-white/20 overflow-hidden">
              <div
                className={`h-full transition-all duration-150 ${
                  hpPct > 55 ? 'bg-emerald-400' : hpPct > 28 ? 'bg-amber-400' : 'bg-rose-500'
                }`}
                style={{ width: `${hpPct}%` }}
              />
            </div>
            {primaryWeapon ? (
              <button
                type="button"
                data-testid="shooter-swap-weapon-btn"
                onPointerDown={(e) => {
                  e.preventDefault();
                  vibrate(14);
                  sendInput({ type: 'switch_weapon' });
                }}
                className="tactile-btn px-2.5 py-1 rounded-lg bg-amber-400/25 border border-amber-300/60 text-[10px] font-black text-amber-200 whitespace-nowrap"
              >
                {weapon === 'pistol' ? `SWAP → ${primaryLabel?.split(' ')[0]}` : 'SWAP → PISTOL'}
              </button>
            ) : null}
            <div className="text-[11px] font-black tracking-wide text-amber-300 whitespace-nowrap">
              {weaponLabel} · {reloading ? 'RELOAD…' : `${ammo}/${maxAmmo}`}
            </div>
          </div>

          {/* Crisp Bullet Pips */}
          <div className="flex items-center gap-1 flex-wrap">
            {Array.from({ length: Math.min(maxAmmo, 18) }).map((_, idx) => {
              const ratio = maxAmmo > 18 ? (ammo / maxAmmo) * 18 : ammo;
              const filled = idx < Math.ceil(ratio);
              return (
                <span
                  key={idx}
                  className={`h-2 flex-1 min-w-[6px] max-w-[14px] rounded-sm transition-colors ${
                    filled
                      ? weapon === 'magnum'
                        ? 'bg-amber-300 shadow-[0_0_6px_#FDE047]'
                        : weapon === 'shotgun'
                        ? 'bg-orange-400'
                        : weapon === 'smg'
                        ? 'bg-cyan-300'
                        : weapon === 'burst'
                        ? 'bg-purple-400'
                        : 'bg-rose-400'
                      : 'bg-white/15'
                  }`}
                />
              );
            })}
            {combo >= 3 && (
              <span className="ml-1 px-2 py-0.5 rounded-full bg-amber-300 text-slate-950 text-[10px] font-black">
                {combo}x COMBO
              </span>
            )}
          </div>
        </div>

        {renderMotionPromptBanner()}

        {/* MAIN TRIGGER / AIM PAD */}
        {downed ? (
          <div className="flex-1 rounded-[2rem] bg-rose-950/80 border-2 border-rose-400/70 flex flex-col items-center justify-center text-center p-5 gap-2">
            <div className="font-arcade text-3xl text-rose-300 animate-pulse">DOWNED!</div>
            <p className="text-sm font-bold text-rose-100 max-w-xs">
              Wait for a teammate to shoot your Revive Beacon or a Green Herb Medkit!
            </p>
          </div>
        ) : gyroAiming ? (
          <div
            data-testid="shooter-trigger-pad"
            onPointerDown={(e) => {
              e.preventDefault();
              try {
                e.currentTarget.setPointerCapture?.(e.pointerId);
              } catch {
                // ignore
              }
              setShooterTriggerHeld(true);
              fireOnce();
            }}
            onPointerUp={() => setShooterTriggerHeld(false)}
            onPointerCancel={() => setShooterTriggerHeld(false)}
            className={`relative flex-1 rounded-[2rem] border-2 overflow-hidden flex flex-col items-center justify-center text-center p-4 transition-all select-none touch-none ${
              inCover
                ? 'bg-slate-900/95 border-sky-400/70 shadow-[inset_0_0_40px_rgba(56,189,248,0.25)]'
                : shooterMuzzleKick
                ? 'bg-gradient-to-br from-amber-500/80 via-rose-600/85 to-slate-950 border-amber-200 scale-[0.99]'
                : ammo === 0
                ? 'bg-gradient-to-b from-rose-950/90 to-slate-950 border-rose-500/80'
                : 'bg-gradient-to-b from-rose-700/80 via-red-800/85 to-slate-950 border-rose-300/75 shadow-[inset_0_3px_0_rgba(255,255,255,0.28),0_12px_30px_rgba(225,29,72,0.35)]'
            }`}
          >
            <div
              className="absolute w-9 h-9 rounded-full border-2 border-amber-300/70 pointer-events-none flex items-center justify-center opacity-75"
              style={{
                left: `${(shooterAim.x + 1) * 50}%`,
                top: `${(shooterAim.y + 1) * 50}%`,
                marginLeft: -18,
                marginTop: -18,
              }}
            >
              <div className="w-2 h-2 rounded-full bg-rose-400 shadow-[0_0_8px_#FB7185]" />
            </div>

            <div className="relative z-10 pointer-events-none flex flex-col items-center gap-1.5">
              <Crosshair className={`w-12 h-12 ${inCover ? 'text-sky-300' : 'text-amber-300'}`} />
              <div className="font-arcade text-3xl tracking-wide game-stroke-sm">
                {inCover
                  ? 'IN COVER!'
                  : reloading
                  ? 'RELOADING…'
                  : ammo === 0
                  ? 'TAP COVER TO RELOAD!'
                  : 'TAP TO SHOOT!'}
              </div>
              <p className="text-xs font-extrabold text-white/90 max-w-xs">
                {lastSwingFeedback ||
                  callout ||
                  (inCover
                    ? 'Protected from enemy attacks! Release COVER to pop up & fire.'
                    : 'Point phone at the TV to aim — tap or hold anywhere here to fire!')}
              </p>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col gap-2 min-h-0">
            <div
              data-testid="shooter-aim-pad"
              onPointerDown={(e) => {
                e.preventDefault();
                shooterPointerRef.current = e.pointerId;
                const pos = updateTouchAim(e);
                fireOnce(pos.x, pos.y);
                try {
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                } catch {
                  // ignore
                }
              }}
              onPointerMove={(e) => {
                if (shooterPointerRef.current === e.pointerId) updateTouchAim(e);
              }}
              onPointerUp={(e) => {
                if (shooterPointerRef.current === e.pointerId) shooterPointerRef.current = null;
              }}
              onPointerCancel={(e) => {
                if (shooterPointerRef.current === e.pointerId) shooterPointerRef.current = null;
              }}
              className="relative flex-1 rounded-[1.75rem] wii-chassis border-2 border-rose-400/55 overflow-hidden flex items-center justify-center touch-none"
            >
              <div className="w-40 h-40 rounded-full border border-rose-300/15 pointer-events-none flex items-center justify-center">
                <div className="w-20 h-20 rounded-full border border-rose-300/25" />
              </div>
              <div className="absolute bottom-2.5 text-[11px] font-bold opacity-75 pointer-events-none text-center px-3">
                {callout || 'TAP OR DRAG TO AIM & SHOOT ON TV'}
              </div>
              <div
                className="absolute w-11 h-11 rounded-full border-4 border-rose-400 shadow-[0_0_16px_rgba(244,63,94,0.85)] pointer-events-none flex items-center justify-center"
                style={{
                  left: `${(shooterAim.x + 1) * 50}%`,
                  top: `${(shooterAim.y + 1) * 50}%`,
                  marginLeft: -22,
                  marginTop: -22,
                }}
              >
                <div className="w-2.5 h-2.5 rounded-full bg-amber-300" />
              </div>
            </div>

            <button
              type="button"
              data-testid="primary-action-btn"
              onPointerDown={(e) => {
                e.preventDefault();
                setShooterTriggerHeld(true);
                fireOnce();
              }}
              onPointerUp={() => setShooterTriggerHeld(false)}
              onPointerCancel={() => setShooterTriggerHeld(false)}
              className="tactile-btn btn-3d-primary py-3.5 rounded-2xl font-arcade text-xl tracking-wide flex items-center justify-center gap-2 shrink-0 touch-none"
            >
              <Crosshair className="w-5 h-5" />
              <span>{reloading ? 'RELOADING…' : 'FIRE WEAPON!'}</span>
            </button>
          </div>
        )}

        {/* BOTTOM TACTICAL BAR: TIME CRISIS COVER PEDAL (PULSES RED ON DANGER!) + RELOAD */}
        <div className="grid grid-cols-12 gap-2 shrink-0">
          <button
            type="button"
            data-testid="shooter-cover-btn"
            disabled={downed}
            onPointerDown={(e) => {
              e.preventDefault();
              try {
                e.currentTarget.setPointerCapture?.(e.pointerId);
              } catch {
                // ignore
              }
              vibrate(18);
              setShooterCoverHeld(true);
              setShooterTriggerHeld(false);
              sendInput({ type: 'cover', active: true });
            }}
            onPointerUp={() => {
              setShooterCoverHeld(false);
              sendInput({ type: 'cover', active: false });
            }}
            onPointerCancel={() => {
              setShooterCoverHeld(false);
              sendInput({ type: 'cover', active: false });
            }}
            className={`col-span-8 tactile-btn py-4 rounded-2xl font-display font-black text-base flex items-center justify-center gap-2 touch-none disabled:opacity-40 ${
              inCover
                ? 'btn-3d-sky ring-2 ring-white'
                : targetedByDanger
                ? 'btn-3d-primary animate-pulse ring-2 ring-amber-300'
                : 'bg-slate-800/95 border-2 border-sky-400/65 text-sky-100 shadow-[0_5px_0_#075985]'
            }`}
          >
            <Shield className="w-5 h-5 shrink-0" />
            <span>
              {inCover
                ? 'DUCKED IN COVER!'
                : targetedByDanger
                ? 'DANGER! HOLD COVER!'
                : 'HOLD: COVER & RELOAD'}
            </span>
          </button>

          <button
            type="button"
            data-testid="shooter-reload-btn"
            disabled={downed || reloading || ammo >= maxAmmo}
            onPointerDown={(e) => {
              e.preventDefault();
              vibrate(14);
              sendInput({ type: 'reload' });
            }}
            className="col-span-4 tactile-btn btn-3d-gold py-4 rounded-2xl font-display font-black text-sm flex items-center justify-center gap-1.5 touch-none disabled:opacity-40"
          >
            <RotateCw className={`w-4 h-4 ${reloading ? 'animate-spin' : ''}`} />
            <span>RELOAD</span>
          </button>
        </div>
      </div>
    );
  }

  // ======================================================
  // 3C. QUACKOCALYPSE — WACKY TWIN-STICK / PHONE CHAOS PAD
  // ======================================================
  if (layout === 'twin_stick') {
    const playersList = (snapshot.state.players as Array<Record<string, unknown>>) || [];
    const me = playersList.find((p) => p.playerId === player.id);
    const phaseMode = String(snapshot.state.phaseMode ?? 'combat');
    const phaseTimer = Number(snapshot.state.phaseTimer ?? 0);
    const loopNum = Number(snapshot.state.loop ?? 1);
    const continuesLeft = Number(snapshot.state.continuesLeft ?? 0);
    const hp = Number(me?.hp ?? 100);
    const maxHp = Number(me?.maxHp ?? 100);
    const downed = Boolean(me?.downed);
    const weapon = String(me?.weapon ?? 'baguette').toUpperCase();
    const upgradeChoices = (me?.upgradeChoices as Array<{ id: string; title: string; desc: string; accent: string; tag: string }>) || [];
    const pickedUpgradeId = me?.pickedUpgradeId ? String(me.pickedUpgradeId) : null;

    if (phaseMode === 'upgrade') {
      return (
        <div
          data-testid="phone-armory-screen"
          className="controller-surface flex-1 flex flex-col p-3.5 gap-3 overflow-y-auto overscroll-contain"
        >
          <div className="rounded-2xl glass-dark border-2 border-amber-300/60 p-3 text-center">
            <div className="text-[10px] font-black uppercase tracking-widest text-amber-300">
              Aisle Cleared · Wacky Mutation · {Math.max(1, Math.ceil(phaseTimer))}s
            </div>
            <h2 className="font-arcade text-2xl game-stroke-sm mt-0.5">
              {pickedUpgradeId ? 'MUTATION LOCKED!' : 'PICK 1 MUTATION'}
            </h2>
          </div>
          <div className="flex-1 flex flex-col gap-2.5 justify-center">
            {upgradeChoices.map((card, idx) => {
              const isPicked = pickedUpgradeId === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  data-testid={`phone-upgrade-card-${idx}`}
                  disabled={Boolean(pickedUpgradeId)}
                  onClick={() => {
                    vibrate([18, 22, 30]);
                    sendInput({ type: 'pick_upgrade', upgradeId: card.id });
                  }}
                  className={`tactile-btn p-4 rounded-2xl border-2 text-left transition flex items-center justify-between gap-3 ${
                    isPicked
                      ? 'bg-emerald-500/35 border-emerald-300 ring-2 ring-white'
                      : pickedUpgradeId
                      ? 'bg-white/5 border-white/10 opacity-45'
                      : 'bg-slate-900/90 border-white/30'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase text-slate-950"
                        style={{ backgroundColor: card.accent }}
                      >
                        {card.tag}
                      </span>
                      <span className="font-display font-black text-base text-white">{card.title}</span>
                    </div>
                    <div className="text-xs font-bold text-white/85">{card.desc}</div>
                  </div>
                  {isPicked && <Check className="w-6 h-6 text-emerald-300 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    if (phaseMode === 'continue_prompt' || phaseMode === 'loop_choice') {
      const isLoop = phaseMode === 'loop_choice';
      return (
        <div className="controller-surface flex-1 flex flex-col items-center justify-center p-5 text-center gap-4">
          <h2 className="font-arcade text-3xl text-amber-300 game-stroke-lg">
            {isLoop ? `LOOP ${loopNum} CONQUERED!` : `CONTINUE? (${continuesLeft} LEFT)`}
          </h2>
          {player.isVip ? (
            <div className="w-full space-y-2.5">
              <button
                type="button"
                onClick={() => getSocket().emit('control:coop_action', { action: isLoop ? 'next_loop' : 'use_continue' })}
                className="tactile-btn btn-3d-emerald w-full py-4 rounded-2xl font-arcade text-xl"
              >
                {isLoop ? `ENTER LOOP ${loopNum + 1} HYPER-MALL!` : 'TROLLEY RESPAWN!'}
              </button>
              <button
                type="button"
                onClick={() => getSocket().emit('control:coop_action', { action: isLoop ? 'extract_win' : 'decline_continue' })}
                className="tactile-btn btn-3d-gold w-full py-3.5 rounded-2xl font-display font-black text-base"
              >
                {isLoop ? 'Check Out & Win!' : 'End Run'}
              </button>
            </div>
          ) : (
            <p className="text-xs font-bold opacity-80">Waiting for VIP / TV Host…</p>
          )}
        </div>
      );
    }

    const hpPct = Math.max(0, Math.min(100, (hp / Math.max(1, maxHp)) * 100));
    return (
      <div data-testid="twinstick-controller" className="controller-surface flex-1 flex flex-col p-3.5 gap-3">
        <div className="rounded-2xl glass-dark p-2.5 flex items-center justify-between gap-2 border border-amber-300/35">
          <div className="flex items-center gap-2">
            <Heart className={`w-4 h-4 ${hpPct <= 30 ? 'text-rose-500 animate-pulse' : 'text-emerald-400'}`} />
            <span className="font-display font-black text-sm">{downed ? 'FLIPPED!' : `${hp}/${maxHp}`}</span>
          </div>
          <span className="text-xs font-black text-amber-300">
            L{loopNum} · {weapon}
          </span>
        </div>

        <div className="flex-1 flex items-center justify-between gap-3">
          <div className="flex flex-col items-center gap-2">
            <VirtualJoystick
              color={player.color}
              onMove={(x, y) => sendInput({ type: 'move', x, y })}
            />
            <span className="text-[10px] font-black uppercase tracking-wider opacity-75">Drift Cart</span>
          </div>

          <div className="flex-1 flex flex-col gap-3 h-full justify-center">
            <button
              type="button"
              data-testid="primary-action-btn"
              disabled={downed}
              onPointerDown={(e) => {
                e.preventDefault();
                vibrate(15);
                sendInput({ type: 'fire', active: true });
              }}
              onPointerUp={() => sendInput({ type: 'fire', active: false })}
              onPointerCancel={() => sendInput({ type: 'fire', active: false })}
              className="tactile-btn btn-3d-primary flex-1 rounded-3xl font-arcade text-2xl flex flex-col items-center justify-center gap-1 touch-none disabled:opacity-40"
            >
              <Flame className="w-8 h-8" />
              <span>FIRE!</span>
            </button>
            <button
              type="button"
              data-testid="twinstick-dash-btn"
              disabled={downed}
              onPointerDown={(e) => {
                e.preventDefault();
                vibrate([18, 16, 24]);
                sendInput({ type: 'dash' });
              }}
              className="tactile-btn btn-3d-sky py-4 rounded-2xl font-display font-black text-base touch-none disabled:opacity-40"
            >
              BELLY-FLOP DASH!
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ======================================================
  // 4. WII GOLF — PURE MOTION CLUB SWING
  // ======================================================
  if (layout === 'golf') {
    const golfers = (snapshot.state.golfers as Array<Record<string, unknown>>) || [];
    const me = golfers.find((g) => g.playerId === player.id);
    const shotTaken = Boolean(me?.shotTaken);

    return (
      <div className="controller-surface flex-1 flex flex-col justify-between p-4 gap-3">
        <div className="glass-dark rounded-2xl p-3">
          <div className="flex justify-between text-xs font-black mb-1.5">
            <span>AIM LEFT</span>
            <span className="text-emerald-300">{Math.round((golfAngle * 180) / Math.PI)}°</span>
            <span>AIM RIGHT</span>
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
            <div className="relative h-3.5 rounded-full bg-slate-950 border border-white/20 overflow-hidden">
              <div className="absolute inset-y-0 left-1/2 w-0.5 bg-white/20" />
              <div
                className="absolute top-0.5 bottom-0.5 w-7 -ml-3.5 rounded-full bg-emerald-400 shadow-[0_0_10px_#34D399]"
                style={{ left: `${50 + golfAngle * 65}%` }}
              />
            </div>
          )}
        </div>

        {renderMotionPromptBanner()}
        {!touchFallback ? (
          <div
            data-testid="golf-motion-club"
            onPointerDown={(e) => {
              e.preventDefault();
              if (motion.status === 'prompt') {
                void motion.requestPermission();
                return;
              }
              if (!shotTaken) {
                holdingGripRef.current = true;
                setHoldingGrip(true);
                motion.beginHold();
                vibrate(15);
                try {
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                } catch {
                  // ignore
                }
              }
            }}
            onPointerUp={() => {
              if (!holdingGripRef.current) return;
              const swung = motion.releaseHold();
              if (!swung) showSwingFlash('No swing felt. Hold, swing the club, then let go!');
              holdingGripRef.current = false;
              setHoldingGrip(false);
            }}
            onPointerCancel={() => {
              motion.cancelHold();
              holdingGripRef.current = false;
              setHoldingGrip(false);
            }}
            className={`flex-1 rounded-[2rem] border-2 flex flex-col items-center justify-center text-center p-6 transition ${
              shotTaken
                ? 'bg-emerald-950/60 border-emerald-400/60'
                : holdingGrip
                ? 'bg-gradient-to-b from-emerald-500/40 to-teal-800/50 border-emerald-300 shadow-[0_0_32px_rgba(16,185,129,0.45)]'
                : 'wii-chassis border-white/22'
            }`}
          >
            <GolfClubSvg active={holdingGrip} />
            <div className="font-display text-2xl font-bold mt-2">
              {shotTaken
                ? String(me?.callout || 'BALL IN FLIGHT!')
                : holdingGrip
                ? 'SWING & RELEASE CLUB!'
                : 'HOLD CLUB TO SWING'}
            </div>
            <p className="text-xs opacity-90 mt-2 max-w-xs font-bold">
              {lastSwingFeedback ||
                (holdingGrip
                  ? 'Smooth gentle swing = chip · Fast full swing = drive!'
                  : '1. Tilt phone to aim · 2. HOLD club, swing smoothly & release!')}
            </p>
            <div className="w-52 h-3 rounded-full bg-black/40 overflow-hidden mt-4 border border-white/25">
              <div
                className="h-full bg-gradient-to-r from-emerald-400 via-amber-400 to-rose-500 transition-all duration-75"
                style={{ width: `${Math.round((holdingGrip ? motion.liveIntensity : 0) * 100)}%` }}
              />
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col gap-3">
            <div className="glass-dark rounded-2xl p-3">
              <div className="flex justify-between text-xs font-extrabold mb-1.5">
                <span>POWER METER</span>
                <span className="text-emerald-300">{Math.round(golfPower * 100)}%</span>
              </div>
              <div className="relative w-full h-6 rounded-full bg-slate-950 overflow-hidden border border-white/25">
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
              className="tactile-btn btn-3d-emerald flex-1 rounded-3xl font-display text-3xl font-black disabled:opacity-45"
            >
              {shotTaken ? 'BALL IN FLIGHT!' : `TEE OFF (${Math.round(golfPower * 100)}%)`}
            </button>
          </div>
        )}

        {renderMotionFooter()}
      </div>
    );
  }

  // ======================================================
  // 5. JOYSTICK + SCULPTED ARCADE ACTION DOME (ARENA GAMES)
  // ======================================================
  if (layout === 'joystick_action') {
    return (
      <div className="controller-surface touch-none flex-1 min-h-0 flex flex-col justify-between p-4 gap-3">
        <div className="flex-1 flex flex-col sm:flex-row items-center justify-around gap-6">
          <VirtualJoystick
            color={player.color}
            onMove={(x, y) => {
              sendInput({ type: 'move', x, y });
            }}
          />
          <button
            type="button"
            data-testid="primary-action-btn"
            onPointerDown={(e) => {
              e.preventDefault();
              vibrate(25);
              sendInput({ type: 'action' });
            }}
            className="tactile-btn touch-none btn-3d-primary w-44 h-44 rounded-full text-white font-display font-black text-2xl flex flex-col items-center justify-center gap-1.5"
          >
            <GameEmblem gameId={snapshot.gameId} size={56} />
            <span>{def.actionLabel || 'ACTION'}</span>
          </button>
        </div>
      </div>
    );
  }

  // ======================================================
  // 6. RHYTHM 3-LANE CRYSTALLINE STAGE PADS
  // ======================================================
  if (layout === 'rhythm') {
    const dancers = (snapshot.state.dancers as Array<Record<string, unknown>>) || [];
    const me = dancers.find((d) => d.playerId === player.id);
    const pads = [
      { lane: 0, label: 'LEFT', bg: 'from-rose-500 to-red-700', lip: '#881337' },
      { lane: 1, label: 'CENTER', bg: 'from-amber-400 to-orange-600', lip: '#9A3412' },
      { lane: 2, label: 'RIGHT', bg: 'from-sky-400 to-blue-700', lip: '#1E3A8A' },
    ];
    return (
      <div className="controller-surface flex-1 flex flex-col p-4 gap-3">
        <div className="flex items-center justify-between px-4 py-2.5 rounded-2xl glass-dark font-display font-black text-sm">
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
              style={{ boxShadow: `0 6px 0 ${p.lip}, inset 0 2px 2px rgba(255,255,255,0.45)` }}
              className={`tactile-btn rounded-3xl bg-gradient-to-b ${p.bg} text-white font-display font-black text-xl border-2 flex flex-col items-center justify-center gap-3 ${
                rhythmFlash === p.lane ? 'border-yellow-200 brightness-125 scale-95' : 'border-white/55'
              }`}
            >
              <Music2 className="w-11 h-11 drop-shadow" />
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
      { pad: 0, label: 'RED STAR', cls: 'from-rose-500 to-red-700 border-red-200', lip: '#881337' },
      { pad: 1, label: 'BLUE BELL', cls: 'from-sky-500 to-blue-700 border-blue-200', lip: '#1E3A8A' },
      { pad: 2, label: 'GREEN TREE', cls: 'from-emerald-500 to-green-700 border-emerald-200', lip: '#065F46' },
      { pad: 3, label: 'GOLD DRUM', cls: 'from-amber-400 to-orange-600 border-yellow-200', lip: '#92400E' },
    ];
    return (
      <div className="controller-surface flex-1 flex flex-col p-4 gap-3">
        <div
          className={`text-center py-2.5 px-3 rounded-2xl font-display font-black text-sm shadow-lg ${
            memPhase === 'watch' ? 'btn-3d-gold !transform-none' : 'btn-3d-emerald !transform-none'
          }`}
        >
          {memPhase === 'watch'
            ? 'WATCH THE TV CONSOLE…'
            : Boolean(me?.completedRound)
            ? 'MELODY CLEARED!'
            : `TAP BELL ${Number(me?.progress ?? 0) + 1} OF ${String(snapshot.state.sequenceLength ?? 3)}`}
        </div>
        <div className="flex-1 grid grid-cols-2 gap-3.5">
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
              style={{ boxShadow: `0 6px 0 ${b.lip}, inset 0 2px 2px rgba(255,255,255,0.45)` }}
              className={`tactile-btn rounded-3xl bg-gradient-to-b border-2 text-white font-display font-black text-lg flex flex-col items-center justify-center gap-2 disabled:opacity-40 ${b.cls} ${
                memFlash === b.pad ? 'brightness-125 scale-95' : ''
              }`}
            >
              <MemoryBellSvg pad={b.pad} size={52} />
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
    const serverAnswered = Boolean(me?.answered);
    const answered = serverAnswered || triviaPicked !== null;
    const styles = [
      { bg: 'from-rose-500 to-red-700', lip: '#881337' },
      { bg: 'from-sky-500 to-blue-700', lip: '#1E3A8A' },
      { bg: 'from-emerald-500 to-green-700', lip: '#065F46' },
      { bg: 'from-amber-400 to-orange-600', lip: '#92400E' },
    ];
    const letters = ['A', 'B', 'C', 'D'];

    const pickAnswer = (idx: number) => {
      if (answered || isReveal) return;
      setTriviaPicked(idx);
      vibrate(22);
      sendInput({ type: 'answer', choice: idx });
    };

    return (
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col p-4 gap-3 select-none">
        <div className="p-3.5 rounded-2xl glass-dark text-center font-display font-bold text-base leading-snug shrink-0">
          {question}
        </div>
        <div className="flex-1 min-h-0 grid grid-cols-1 gap-2.5">
          {choices.map((ch, idx) => {
            const isCorrect = isReveal && correctIndex === idx;
            const isPicked = triviaPicked === idx;
            const st = styles[idx % styles.length];
            return (
              <button
                type="button"
                key={idx}
                data-testid={`trivia-choice-${idx}`}
                disabled={answered || isReveal}
                onPointerDown={(e) => {
                  e.preventDefault();
                  pickAnswer(idx);
                }}
                onClick={() => pickAnswer(idx)}
                style={{ boxShadow: `0 5px 0 ${st.lip}, inset 0 2px 1px rgba(255,255,255,0.35)` }}
                className={`tactile-btn touch-none rounded-2xl px-4 py-3 text-left text-white font-bold flex items-center gap-3.5 bg-gradient-to-r border-2 ${st.bg} ${
                  isCorrect || isPicked ? 'border-yellow-300 ring-2 ring-yellow-300' : 'border-white/25'
                } ${answered && !isCorrect && !isPicked ? 'opacity-45' : ''}`}
              >
                <span className="w-10 h-10 rounded-xl bg-black/30 border border-white/25 font-display font-black text-lg flex items-center justify-center shrink-0">
                  {letters[idx]}
                </span>
                <span className="text-base leading-tight flex-1">{ch}</span>
                {isPicked && !isReveal && (
                  <span className="px-2.5 py-1 rounded-full bg-yellow-300 text-slate-950 font-display font-black text-[11px] shrink-0">
                    LOCKED ✓
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // ======================================================
  // 9. WII FISHING ROD — PURE MOTION CAST, YANK & REEL
  // ======================================================
  if (layout === 'fishing') {
    const anglers = (snapshot.state.anglers as Array<Record<string, unknown>>) || [];
    const me = anglers.find((a) => a.playerId === player.id);
    const st = String(me?.state || 'idle');
    const prog = Number(me?.reelProgress || 0);
    const tens = Number(me?.tension || 0);

    return (
      <div className="controller-surface flex-1 flex flex-col p-4 gap-3">
        <div className="flex items-center justify-between px-3 py-2 rounded-xl glass-dark text-xs font-extrabold">
          <span>Catches: {Number(me?.catches ?? 0)}</span>
          <span className="text-amber-300">{String(me?.lastBanner || 'Flick forward to cast!')}</span>
        </div>

        {st === 'reeling' && (
          <div className="glass-dark rounded-2xl p-3 space-y-2">
            <div>
              <div className="flex justify-between text-xs font-extrabold">
                <span>REEL PROGRESS</span>
                <span className="text-emerald-300">{prog}%</span>
              </div>
              <div className="h-3 rounded-full bg-slate-950 overflow-hidden mt-1 border border-white/15">
                <div className="h-full bg-gradient-to-r from-emerald-400 to-teal-400" style={{ width: `${prog}%` }} />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-xs font-extrabold">
                <span>LINE TENSION</span>
                <span className={tens > 75 ? 'text-rose-400' : 'text-sky-300'}>{tens}%</span>
              </div>
              <div className="h-3 rounded-full bg-slate-950 overflow-hidden mt-1 border border-white/15">
                <div className={`h-full ${tens > 75 ? 'bg-rose-500' : 'bg-sky-400'}`} style={{ width: `${tens}%` }} />
              </div>
            </div>
          </div>
        )}

        {!touchFallback ? (
          <div
            data-testid="fishing-motion-rod"
            className={`flex-1 rounded-[2rem] border-2 flex flex-col items-center justify-center text-center p-6 ${
              st === 'bite'
                ? 'bg-gradient-to-b from-rose-600 to-red-800 text-white border-yellow-300 animate-pulse shadow-[0_0_36px_rgba(244,63,94,0.6)]'
                : st === 'reeling'
                ? 'bg-gradient-to-b from-emerald-700 to-teal-950 text-white border-emerald-300'
                : 'wii-chassis text-white border-sky-400/40'
            }`}
          >
            <FishingRodSvg bite={st === 'bite'} />
            <div className="font-display text-3xl font-black mt-2">
              {st === 'idle'
                ? 'FLICK FORWARD TO CAST!'
                : st === 'waiting'
                ? 'HOLD STEADY… WAITING…'
                : st === 'bite'
                ? 'BITE! YANK UPWARD!'
                : st === 'reeling'
                ? 'SHAKE / CRANK TO REEL!'
                : 'NICE CATCH!'}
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
            className="tactile-btn btn-3d-sky flex-1 rounded-3xl font-display font-black text-3xl flex flex-col items-center justify-center gap-2"
          >
            <FishingRodSvg bite={st === 'bite'} />
            <span>{st === 'idle' ? 'CAST LINE' : st === 'bite' ? 'YANK UP!' : 'REEL IN!'}</span>
          </button>
        )}

        {renderMotionFooter()}
      </div>
    );
  }

  // ======================================================
  // 10. MARIO KART WII STEERING WHEEL (SLEIGH & CHIMNEY)
  // ======================================================
  if (layout === 'steer' || layout === 'chimney') {
    const isSleigh = layout === 'steer';
    // Aurora Grand Prix shares the steering wheel with the sleigh; only the wording differs.
    const isKart = snapshot.gameId === 'kart';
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
        <div className="flex items-center justify-between px-3 py-2 rounded-xl glass-dark text-xs font-extrabold">
          {isSleigh ? (
            <>
              <span data-testid="steer-progress">
                {!isKart
                  ? `${Number(meRacer?.pct ?? 0)}% Downhill`
                  : meRacer?.fall !== undefined
                  ? 'Off the ribbon! Balloon rescue…'
                  : `${['1st', '2nd', '3rd'][Number(meRacer?.pos ?? 1) - 1] ?? `${Number(meRacer?.pos)}th`} · Lap ${Number(
                      meRacer?.lap ?? 1
                    )}/${Number(snapshot.state.laps ?? 3)}`}
              </span>
              <span className="text-amber-300 inline-flex items-center gap-1">
                <Flame className="w-3.5 h-3.5" />
                <span>Turbo {turboEnergy}%</span>
              </span>
            </>
          ) : (
            <>
              <span>Rooftop Flight</span>
              <span className="text-amber-300">Delivered: {Number(mePilot?.deliveries ?? 0)}</span>
            </>
          )}
        </div>

        {!touchFallback ? (
          <div
            data-testid="wii-wheel-surface"
            className="flex-1 rounded-[2rem] wii-chassis border-2 border-sky-400/50 flex flex-col items-center justify-center text-center p-5"
          >
            <WiiWheelSvg steerVal={steerVal} mode={isKart ? 'kart' : isSleigh ? 'sleigh' : 'chimney'} turboPct={isSleigh ? turboEnergy : 0} />
            <div className="font-display text-2xl font-black mt-3">TILT PHONE TO STEER!</div>
            <p className="text-xs font-bold text-amber-300 mt-1.5 max-w-xs">
              {lastSwingFeedback ||
                (isSleigh
                  ? turboEnergy >= 45
                    ? 'FLICK UP / SHAKE FOR TURBO BOOST!'
                    : isKart
                    ? 'Grab star shards to charge Turbo!'
                    : 'Weave through Candy Gates to charge Turbo!'
                  : 'FLICK DOWN / SHAKE TO DROP PRESENT!')}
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
                className="tactile-btn wii-chassis rounded-3xl border-2 border-white/25 text-white font-display font-black text-3xl"
              >
                ◀ LEFT
              </button>
              <button
                data-testid="steer-right-btn"
                onPointerDown={() => setSteer(1)}
                onPointerUp={() => setSteer(0)}
                onPointerCancel={() => setSteer(0)}
                className="tactile-btn wii-chassis rounded-3xl border-2 border-white/25 text-white font-display font-black text-3xl"
              >
                RIGHT ▶
              </button>
            </div>
            <button
              data-testid="primary-action-btn"
              onPointerDown={() => sendInput({ type: isSleigh ? 'turbo' : 'drop' })}
              className="tactile-btn btn-3d-gold py-5 rounded-3xl font-display font-black text-2xl"
            >
              {isSleigh ? `TURBO BOOST (${turboEnergy}%)` : 'DROP PRESENT'}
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
          <div className="p-2.5 rounded-2xl bg-amber-400/20 border border-amber-300/50 flex items-center justify-between text-xs font-black gap-2">
            <span className="text-amber-300">ORDER:</span>
            <span className="flex items-center gap-1.5 flex-wrap justify-end">
              <CookieShapeSvg shapeId={order.shape} size={18} />
              <span>{shapes[order.shape]?.label}</span>
              <span>·</span>
              <span
                className="w-3 h-3 rounded-full border border-white inline-block"
                style={{ backgroundColor: frostings[order.frosting]?.color }}
              />
              <span>{frostings[order.frosting]?.label}</span>
              <span>·</span>
              <CookieToppingSvg toppingId={order.topping} size={16} />
              <span>{toppings[order.topping]?.label}</span>
            </span>
          </div>
        )}

        <div>
          <div className="text-[11px] font-black uppercase tracking-wider opacity-75 mb-1">1. Cookie Shape</div>
          <div className="grid grid-cols-4 gap-1.5">
            {shapes.map((s) => (
              <button
                type="button"
                key={s.id}
                data-testid={`cookie-shape-${s.id}`}
                onPointerDown={(e) => {
                  e.preventDefault();
                  vibrate(10);
                  sendInput({ type: 'select', slot: 'shape', value: s.id });
                }}
                className={`tactile-btn touch-none py-2 rounded-xl font-bold text-xs border flex flex-col items-center gap-1 ${
                  me?.selShape === s.id ? 'btn-3d-gold !transform-none !shadow' : 'bg-white/10 border-white/15'
                }`}
              >
                <CookieShapeSvg shapeId={s.id} size={26} />
                <span>{s.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="text-[11px] font-black uppercase tracking-wider opacity-75 mb-1">2. Frosting Glaze</div>
          <div className="grid grid-cols-4 gap-1.5">
            {frostings.map((f) => (
              <button
                type="button"
                key={f.id}
                data-testid={`cookie-frosting-${f.id}`}
                onPointerDown={(e) => {
                  e.preventDefault();
                  vibrate(10);
                  sendInput({ type: 'select', slot: 'frosting', value: f.id });
                }}
                className={`tactile-btn touch-none py-2 rounded-xl font-bold text-xs border flex flex-col items-center gap-1 ${
                  me?.selFrosting === f.id ? 'ring-2 ring-white bg-white/25 border-white' : 'bg-white/10 border-white/15'
                }`}
              >
                <span className="w-6 h-6 rounded-full border-2 border-white shadow" style={{ backgroundColor: f.color }} />
                <span>{f.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="text-[11px] font-black uppercase tracking-wider opacity-75 mb-1">3. Topping</div>
          <div className="grid grid-cols-4 gap-1.5">
            {toppings.map((t) => (
              <button
                type="button"
                key={t.id}
                data-testid={`cookie-topping-${t.id}`}
                onPointerDown={(e) => {
                  e.preventDefault();
                  vibrate(10);
                  sendInput({ type: 'select', slot: 'topping', value: t.id });
                }}
                className={`tactile-btn touch-none py-2 rounded-xl font-bold text-xs border flex flex-col items-center gap-1 ${
                  me?.selTopping === t.id ? 'btn-3d-gold !transform-none !shadow' : 'bg-white/10 border-white/15'
                }`}
              >
                <CookieToppingSvg toppingId={t.id} size={24} />
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          data-testid="primary-action-btn"
          onPointerDown={(e) => {
            e.preventDefault();
            vibrate(25);
            sendInput({ type: 'bake' });
          }}
          className={`tactile-btn touch-none py-4 rounded-2xl font-display font-black text-2xl flex items-center justify-center gap-2 ${
            readyToBake ? 'btn-3d-emerald' : 'btn-3d-gold'
          }`}
        >
          <Sparkles className="w-6 h-6" />
          <span>BAKE COOKIE!</span>
        </button>
      </div>
    );
  }

  // ======================================================
  // 12. MOTION-FIRST BAT (1-AT-A-TIME WII BASEBALL) / TUG / QUICK DRAW + GIFT STACK DROP
  // ======================================================
  if (layout === 'swing') {
    const batters = (snapshot.state.batters as Array<Record<string, unknown>>) || [];
    const activeBatterId = String(snapshot.state.activeBatterId ?? player.id);
    const onDeckId = String(snapshot.state.onDeckId ?? '');
    const isMyAtBat = !snapshot.state.activeBatterId || activeBatterId === player.id;
    const activeBatter = batters.find((b) => b.playerId === activeBatterId) ?? batters[0];
    const isPitchHot = isMyAtBat && Boolean(snapshot.state.inZone);
    const isSweet = isMyAtBat && Boolean(snapshot.state.sweetSpot);
    const stage = String(snapshot.state.stage || 'pitch');

    if (!isMyAtBat && activeBatter) {
      const isNext = onDeckId === player.id;
      return (
        <div data-testid="baseball-spectator-card" className="controller-surface flex-1 flex flex-col justify-between p-4 gap-3">
          <div className="glass-dark rounded-2xl p-3 flex items-center justify-between text-xs font-black">
            <span className={isNext ? 'text-amber-300 animate-pulse' : 'text-sky-300'}>
              {isNext ? 'ON DECK — YOU BAT NEXT!' : 'DUGOUT · WATCH TV'}
            </span>
            <span>
              Pitch {String(snapshot.state.pitchNumber ?? 1)}/{String(snapshot.state.totalPitches ?? 5)}
            </span>
          </div>

          <div className="flex-1 rounded-[2rem] wii-chassis border-2 border-white/22 flex flex-col items-center justify-center text-center p-6 gap-3">
            <div
              className="w-16 h-16 rounded-full border-4 border-white shadow-xl flex items-center justify-center font-display font-black text-2xl"
              style={{ backgroundColor: String(activeBatter.color || '#F59E0B') }}
            >
              {String(activeBatter.name || 'B')[0]}
            </div>
            <div className="text-[11px] font-black uppercase tracking-widest text-amber-300">
              Now Batting on the Big Screen
            </div>
            <div className="font-display text-3xl font-black tracking-tight">
              {String(activeBatter.name || 'Batter')}
            </div>
            <p className="text-xs font-bold opacity-85">
              {Number(activeBatter.homeRuns ?? 0)} HR · Best {Number(activeBatter.bestFt ?? 0)} ft · {String(snapshot.state.pitchName || '')}
            </p>
            {Boolean(activeBatter.lastCallout) && (
              <div className="px-4 py-1.5 rounded-full bg-amber-400 text-slate-950 font-display font-black text-sm">
                {String(activeBatter.lastCallout)}
              </div>
            )}
            <button
              type="button"
              data-testid="spectator-cheer-btn"
              onClick={() => {
                vibrate(18);
                sendInput({ type: 'cheer' });
                showSwingFlash('CROWD CHEER SENT!');
              }}
              className="tactile-btn btn-3d-gold mt-2 px-7 py-3.5 rounded-2xl font-display font-black text-lg"
            >
              {lastSwingFeedback || 'CHEER!'}
            </button>
          </div>

          {renderMotionFooter()}
        </div>
      );
    }

    const toggleHand = (hand: 'right' | 'left') => {
      setBatHand(hand);
      sendInput({ type: 'stance', hand });
      vibrate(10);
    };

    return (
      <div className="controller-surface flex-1 flex flex-col p-4 gap-3">
        <div className="py-2 px-3 rounded-xl glass-dark flex items-center justify-between gap-2 text-xs font-extrabold">
          <div>
            <span className="text-emerald-300">AT BAT · </span>
            <span>
              Pitch {String(snapshot.state.pitchNumber ?? 1)}/{String(snapshot.state.totalPitches ?? 5)}
            </span>
          </div>
          <span className="text-amber-300 truncate">
            {String(snapshot.state.pitchName ?? '')} {snapshot.state.pitchMph ? `${snapshot.state.pitchMph} MPH` : ''}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            {(['right', 'left'] as const).map((hMode) => (
              <button
                key={hMode}
                type="button"
                data-testid={`bat-hand-${hMode}`}
                onClick={() => toggleHand(hMode)}
                className={`px-2 py-0.5 rounded-lg text-[10px] font-black border ${
                  batHand === hMode ? 'bg-amber-400 text-slate-950 border-white' : 'bg-white/10 border-white/20 text-white/80'
                }`}
              >
                {hMode === 'right' ? 'R' : 'L'}
              </button>
            ))}
          </div>
        </div>

        {renderMotionPromptBanner()}
        {!touchFallback ? (
          <div
            data-testid="motion-hero-surface"
            onPointerDown={() => {
              if (motion.status === 'prompt') {
                void motion.requestPermission();
              }
            }}
            className={`touch-none flex-1 rounded-[2rem] border-2 flex flex-col items-center justify-center text-center p-6 transition ${
              isSweet
                ? 'bg-gradient-to-br from-yellow-300 via-amber-400 to-rose-500 text-slate-950 border-white animate-pulse shadow-[0_0_42px_rgba(250,204,21,0.6)]'
                : isPitchHot
                ? 'bg-gradient-to-br from-emerald-400 to-amber-400 text-slate-950 border-white shadow-[0_0_32px_rgba(52,211,153,0.5)]'
                : 'wii-chassis text-white border-white/22'
            }`}
          >
            <div
              className="transition-transform duration-75"
              style={{
                transform: `rotate(${motion.liveTilt.rawRollDeg * 0.9}deg) scale(${1 + motion.liveIntensity * 0.22})`,
              }}
            >
              <SluggerBatSvg hot={isPitchHot} />
            </div>
            <div className="font-display text-3xl font-black mt-2">
              {isSweet
                ? 'CRUSH IT NOW!'
                : isPitchHot
                ? 'SWING BAT NOW!'
                : stage === 'windup'
                ? 'PITCHER WINDING UP…'
                : 'HOLD LIKE A BAT!'}
            </div>
            <p className="text-xs font-bold opacity-90 mt-2 max-w-xs">
              {lastSwingFeedback ||
                'Your bat on the TV copies your phone live! Whip smoothly as the pitch enters the strike zone.'}
            </p>
            <div className="w-48 h-2.5 rounded-full bg-black/35 overflow-hidden mt-4 border border-white/25">
              <div
                className="h-full bg-white transition-all duration-75"
                style={{ width: `${Math.round(motion.liveIntensity * 100)}%` }}
              />
            </div>
          </div>
        ) : (
          <button
            data-testid="primary-action-btn"
            onPointerDown={() => {
              vibrate(isPitchHot ? 35 : 18);
              sendInput({ type: 'swing', power: 0.9 });
            }}
            className={`tactile-btn flex-1 rounded-[2rem] font-display font-black text-3xl flex flex-col items-center justify-center gap-3 text-center p-6 ${
              isPitchHot ? 'btn-3d-gold animate-pulse' : 'btn-3d-primary text-white'
            }`}
          >
            <SluggerBatSvg hot={isPitchHot} />
            <span>{isPitchHot ? 'SWING NOW!' : 'SWING BAT!'}</span>
          </button>
        )}

        {renderMotionFooter()}
      </div>
    );
  }

  const isDrawNow = layout === 'reflex' && snapshot.state.duelPhase === 'draw';
  const isGoldenTug = layout === 'tug' && Boolean(snapshot.state.goldenWindow);
  const isHotNow = isDrawNow || isGoldenTug;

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

  if (isMotionFirst && !touchFallback) {
    const headline =
      layout === 'reflex'
        ? isDrawNow
          ? 'WHIP PHONE UP NOW!'
          : 'HOLD STILL AT YOUR HIP…'
        : isGoldenTug
        ? 'YANK BACK NOW!'
        : 'HOLD ROPE · WAIT FOR GOLD RING';

    const sub =
      lastSwingFeedback ||
      (layout === 'reflex'
        ? 'Don’t flinch on fake-outs — whip upward fast on DRAW!'
        : 'Yank your phone backward on every golden pulse for 2x Surge!');

    return (
      <div className="controller-surface flex-1 flex flex-col p-4 gap-3">
        {layout === 'tug' && myTug && (
          <div
            className={`py-2 px-4 rounded-xl text-center font-display font-black text-sm border border-white/25 ${
              Number(myTug.team) === 0 ? 'bg-rose-600' : 'bg-blue-600'
            }`}
          >
            {Number(myTug.team) === 0 ? 'LEFT SQUAD' : 'RIGHT SQUAD'} · Heat {String(snapshot.state.heat ?? 1)}/3
          </div>
        )}

        {renderMotionPromptBanner()}
        <div
          data-testid="motion-hero-surface"
          onPointerDown={() => {
            if (motion.status === 'prompt') {
              void motion.requestPermission();
              return;
            }
            // In Quick Draw, tapping the glowing DRAW! card during the DRAW window acts as an instant
            // backup if a whip was borderline, while never causing accidental false starts during WAIT!
            if (layout === 'reflex' && isDrawNow) {
              vibrate(32);
              sendInput({ type: 'draw' });
              showSwingFlash('QUICK DRAW!');
            }
          }}
          className={`touch-none flex-1 rounded-[2rem] border-2 flex flex-col items-center justify-center text-center p-6 transition ${
            isHotNow
              ? 'bg-gradient-to-br from-yellow-300 via-amber-400 to-rose-500 text-slate-950 border-white animate-pulse shadow-[0_0_40px_rgba(250,204,21,0.55)]'
              : 'wii-chassis text-white border-white/22'
          }`}
        >
          {layout === 'tug' ? (
            <TugRopeSvg golden={isGoldenTug} />
          ) : (
            <QuickDrawCrestSvg drawNow={isDrawNow} />
          )}
          <div className="font-display text-3xl font-black mt-2">{headline}</div>
          <p className="text-xs font-bold opacity-85 mt-2 max-w-xs">{sub}</p>
          <div className="w-48 h-2.5 rounded-full bg-black/35 overflow-hidden mt-4 border border-white/25">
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
        <div className="py-2.5 px-4 rounded-xl glass-dark flex items-center justify-between text-xs font-extrabold">
          <span>Tower Height: {String(myTower.height ?? 1)}</span>
          <span className="text-amber-300">
            {Number(myTower.combo ?? 0) > 0 ? `${myTower.combo}x Perfect Streak!` : 'Align dead center!'}
          </span>
        </div>
      )}

      <button
        data-testid="primary-action-btn"
        onPointerDown={() => {
          vibrate(isHotNow ? 35 : 18);
          sendInput({ type: packetType });
        }}
        className={`tactile-btn flex-1 rounded-[2rem] font-display font-black text-3xl flex flex-col items-center justify-center gap-3 text-center p-6 ${
          isHotNow ? 'btn-3d-gold animate-pulse' : 'btn-3d-primary text-white'
        }`}
      >
        <GameEmblem gameId={snapshot.gameId} size={86} />
        <span>{layout === 'drop' ? 'DROP PRESENT!' : layout === 'reflex' ? 'DRAW!' : def.actionLabel || 'ACT!'}</span>
      </button>

      {isMotionFirst && renderMotionFooter()}
    </div>
  );
};
