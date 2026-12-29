import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CUPS } from '@shared/cups';
import { CATEGORY_LABELS, COOP_GAMES, GAME_MAP, GAMES } from '@shared/games';
import { getGameInstructions } from '@shared/instructions';
import type {
  CoopGameId,
  CoopSaveData,
  GameCategory,
  GameId,
  GameSnapshot,
  LobbyReactionEvent,
  PartyTheme,
  RoomSnapshot,
} from '@shared/types';
import {
  ArrowLeft,
  Bot,
  CheckCircle2,
  Clock,
  Crosshair,
  Crown,
  Dice5,
  Flame,
  Gamepad2,
  Home,
  Maximize2,
  Minimize2,
  Monitor,
  Pause,
  Play,
  Rocket,
  RotateCcw,
  Save,
  Shield,
  Shuffle,
  Smartphone,
  Snowflake,
  Sparkles,
  Sun,
  Target,
  Trash2,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import {
  BrandCrest,
  CupEmblemSvg,
  GameEmblem,
  GoldStarSvg,
  ReactionBadgeSvg,
  TrophyCrestSvg,
} from '../components/GameArtwork';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { useWakeLock } from '../controller/useMotion';
import { getSocket } from '../lib/socket';
import { AmbientBackdrop } from './AmbientBackdrop';
import { audioEngine } from './audio';
import { BoardView } from './BoardView';
import { PodiumView } from './PodiumView';
import { GameCanvas } from './renderers/GameCanvas';
import { ingestPose, setPoseNetworkDelay } from './livePose';
import { useTvGamepads } from './useGamepads';

interface CoopCareerStats {
  bestScore: number;
  highestLoop: number;
  totalKills: number;
  bossesDefeated: number;
  runsPlayed: number;
}

const COOP_CAREER_KEY = 'playcast_coop_career_v1';
const COOP_SAVE_KEY_PREFIX = 'playcast_coop_save_v1_';

function loadCoopCareer(): CoopCareerStats {
  try {
    const raw = JSON.parse(localStorage.getItem(COOP_CAREER_KEY) || '{}') as Partial<CoopCareerStats>;
    return {
      bestScore: Number(raw.bestScore) || 0,
      highestLoop: Number(raw.highestLoop) || 0,
      totalKills: Number(raw.totalKills) || 0,
      bossesDefeated: Number(raw.bossesDefeated) || 0,
      runsPlayed: Number(raw.runsPlayed) || 0,
    };
  } catch {
    return { bestScore: 0, highestLoop: 0, totalKills: 0, bossesDefeated: 0, runsPlayed: 0 };
  }
}

function loadCoopSaves(): Partial<Record<CoopGameId, CoopSaveData>> {
  const out: Partial<Record<CoopGameId, CoopSaveData>> = {};
  for (const gid of ['deadsector', 'quackocalypse'] as CoopGameId[]) {
    try {
      const raw = localStorage.getItem(`${COOP_SAVE_KEY_PREFIX}${gid}`);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as CoopSaveData;
      if (parsed && parsed.version === 1 && parsed.gameId === gid) {
        out[gid] = parsed;
      }
    } catch {
      // ignore corrupted storage
    }
  }
  return out;
}

function writeCoopSave(save: CoopSaveData): void {
  try {
    localStorage.setItem(`${COOP_SAVE_KEY_PREFIX}${save.gameId}`, JSON.stringify(save));
  } catch {
    // ignore private browsing quota errors
  }
}

function removeCoopSave(gameId: CoopGameId): void {
  try {
    localStorage.removeItem(`${COOP_SAVE_KEY_PREFIX}${gameId}`);
  } catch {
    // ignore
  }
}

function formatSavedAgo(ts: number): string {
  const diffMin = Math.max(0, Math.floor((Date.now() - ts) / 60000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const hrs = Math.floor(diffMin / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

/** Rich Nintendo box-art poster gradients for all games */
const GAME_POSTER_BG: Record<GameId, string> = {
  bowling: 'linear-gradient(145deg, #2563EB 0%, #1E40AF 55%, #0F172A 100%)',
  tennis: 'linear-gradient(145deg, #10B981 0%, #047857 58%, #064E3B 100%)',
  archery: 'linear-gradient(145deg, #0EA5E9 0%, #0369A1 58%, #0C4A6E 100%)',
  golf: 'linear-gradient(145deg, #22C55E 0%, #15803D 58%, #065F46 100%)',
  homerun: 'linear-gradient(145deg, #F59E0B 0%, #C2410C 58%, #7C2D12 100%)',
  bumper: 'linear-gradient(145deg, #06B6D4 0%, #0284C7 55%, #1E3A8A 100%)',
  coinrush: 'linear-gradient(145deg, #EAB308 0%, #B45309 55%, #78350F 100%)',
  tugofwar: 'linear-gradient(145deg, #EF4444 0%, #7C3AED 55%, #1D4ED8 100%)',
  fishing: 'linear-gradient(145deg, #14B8A6 0%, #0284C7 58%, #0F172A 100%)',
  rhythm: 'linear-gradient(145deg, #D946EF 0%, #7E22CE 58%, #3B0764 100%)',
  reflex: 'linear-gradient(145deg, #FACC15 0%, #EA580C 58%, #7C2D12 100%)',
  memory: 'linear-gradient(145deg, #6366F1 0%, #4338CA 58%, #1E1B4B 100%)',
  trivia: 'linear-gradient(145deg, #8B5CF6 0%, #2563EB 58%, #1E1B4B 100%)',
  snowball: 'linear-gradient(145deg, #38BDF8 0%, #2563EB 58%, #1E1B4B 100%)',
  sleigh: 'linear-gradient(145deg, #E11D48 0%, #B91C1C 58%, #0F766E 100%)',
  giftstack: 'linear-gradient(145deg, #10B981 0%, #059669 52%, #BE123C 100%)',
  chimney: 'linear-gradient(145deg, #312E81 0%, #1E3A8A 55%, #0F766E 100%)',
  cookie: 'linear-gradient(145deg, #D97706 0%, #92400E 58%, #451A03 100%)',
  kart: 'linear-gradient(145deg, #0D9488 0%, #4338CA 55%, #BE185D 100%)',
  deadsector: 'linear-gradient(145deg, #DC2626 0%, #7F1D1D 52%, #090D16 100%)',
  quackocalypse: 'linear-gradient(145deg, #9333EA 0%, #DB2777 52%, #F59E0B 100%)',
};

const CUP_POSTER_BG: Record<string, string> = {
  christmas_gala: 'linear-gradient(135deg, rgba(225,29,72,0.92) 0%, rgba(153,27,27,0.9) 52%, rgba(6,95,70,0.92) 100%)',
  wii_sports_open: 'linear-gradient(135deg, rgba(14,165,233,0.92) 0%, rgba(37,99,235,0.9) 55%, rgba(15,118,110,0.92) 100%)',
  party_mayhem: 'linear-gradient(135deg, rgba(249,115,22,0.94) 0%, rgba(234,88,12,0.9) 52%, rgba(190,18,60,0.92) 100%)',
  ultimate_mix: 'linear-gradient(135deg, rgba(139,92,246,0.94) 0%, rgba(126,34,206,0.9) 55%, rgba(219,39,119,0.92) 100%)',
};

/**
 * The how-to-play card shown before every game. The rules are on the TV; each phone shows the exact
 * controls for that phone. It counts down, and starts early once every connected player taps Ready.
 * On small screens (a phone or tablet acting as the TV) it takes the whole screen and scrolls.
 */
const GameIntroPoster: React.FC<{
  room: RoomSnapshot;
  gameSnap: GameSnapshot;
  onStartNow: () => void;
  onExit: () => void;
}> = ({ room, gameSnap, onStartNow, onExit }) => {
  const def = GAME_MAP[gameSnap.gameId];
  const info = getGameInstructions(gameSnap.gameId);
  const ready = new Set(gameSnap.readyPlayers ?? []);
  const humans = room.players.filter((p) => !p.isBot && p.id in gameSnap.scores);
  const waitingOn = humans.filter((p) => p.connected && !ready.has(p.id));
  const everyoneReady = humans.some((p) => p.connected) && waitingOn.length === 0;
  const total = Math.max(0.1, gameSnap.introTotal ?? gameSnap.introRemaining);
  const progress = Math.max(0, Math.min(1, gameSnap.introRemaining / total));

  return (
    <div
      data-testid="tv-game-intro"
      className="fixed inset-0 z-40 console:absolute console:z-30 flex items-start console:items-center justify-center bg-slate-950/85 backdrop-blur-md console:rounded-3xl p-3 console:p-6 overflow-y-auto overscroll-contain"
    >
      <div className="max-w-3xl w-full my-auto rounded-[1.75rem] console:rounded-[2rem] p-4 console:p-7 glass-dark text-white shadow-2xl animate-pop-in">
        <div className="flex items-center gap-3 console:gap-5 text-left">
          <div
            className="w-16 h-16 console:w-24 console:h-24 rounded-2xl console:rounded-3xl flex items-center justify-center shadow-2xl border-2 border-white/55 shrink-0"
            style={{ background: GAME_POSTER_BG[gameSnap.gameId] }}
          >
            <GameEmblem gameId={gameSnap.gameId} size={56} />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] console:text-sm font-black uppercase tracking-[0.2em] text-amber-300">
              How to play
            </div>
            <h2 className="font-arcade text-2xl console:text-4xl tracking-wide game-stroke-lg leading-tight">
              {def?.title}
            </h2>
            <p data-testid="tv-intro-goal" className="text-amber-100 font-display font-bold text-sm console:text-lg mt-1 leading-snug">
              {info.goal}
            </p>
          </div>
        </div>

        <div
          data-testid="tv-intro-tips"
          className="mt-4 text-left space-y-2 console:space-y-2.5 bg-white/10 rounded-2xl p-3.5 console:p-5 border-2 border-white/15"
        >
          {def?.howToPlay.map((tip, i) => (
            <div key={i} className="flex items-start gap-3 text-sm console:text-lg font-bold leading-snug">
              <span className="w-6 h-6 console:w-7 console:h-7 rounded-full btn-3d-gold !transform-none !shadow font-display font-bold text-xs flex items-center justify-center shrink-0">
                {i + 1}
              </span>
              <span>{tip}</span>
            </div>
          ))}
        </div>

        <div className="mt-3 flex items-start gap-3 text-left bg-sky-500/15 border-2 border-sky-300/30 rounded-2xl p-3.5 console:px-5 console:py-4">
          <Smartphone className="w-6 h-6 console:w-7 console:h-7 text-sky-300 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <div className="font-display font-bold text-sm console:text-lg leading-snug">{def?.controlsSummary}</div>
            <div className="text-xs console:text-sm font-semibold opacity-80 mt-0.5">
              Your phone shows your exact controls. Tap <span className="text-amber-300 font-black">I&rsquo;m Ready!</span>{' '}
              when you have read them.
            </div>
          </div>
        </div>

        {humans.length > 0 && (
          <div data-testid="tv-intro-ready-row" className="mt-3 flex flex-wrap items-center justify-center gap-2">
            {humans.map((p) => {
              const isReady = ready.has(p.id);
              const shooterInfo =
                gameSnap.gameId === 'deadsector'
                  ? ((gameSnap.state.players as Array<{ playerId: string; classId?: string }>) || []).find(
                      (sp) => sp.playerId === p.id
                    )
                  : undefined;
              return (
                <div
                  key={p.id}
                  data-testid={`tv-intro-player-${isReady ? 'ready' : 'waiting'}`}
                  className={`flex items-center gap-1.5 pl-1.5 pr-3 py-1 rounded-full border-2 text-xs console:text-sm font-black transition-colors ${
                    isReady
                      ? 'bg-emerald-500/30 border-emerald-300 text-white'
                      : p.connected
                      ? 'bg-black/30 border-white/25 text-white/80'
                      : 'bg-black/20 border-white/10 text-white/40'
                  }`}
                >
                  <PlayerAvatar avatarId={p.avatarId} hatId={p.hatId} color={p.color} size={26} />
                  <span className="max-w-[96px] truncate">{p.name}</span>
                  {shooterInfo?.classId && (
                    <span className="px-1.5 py-0.5 rounded-md bg-amber-300 text-slate-950 text-[10px] font-black uppercase">
                      {shooterInfo.classId}
                    </span>
                  )}
                  {isReady ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                  ) : (
                    <span className="opacity-70">{p.connected ? '…' : 'away'}</span>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
          <div className="relative overflow-hidden px-5 console:px-6 py-2.5 console:py-3 rounded-2xl btn-3d-gold !transform-none font-display font-bold text-lg console:text-2xl">
            <span data-testid="tv-intro-countdown" className="relative z-10">
              {everyoneReady
                ? 'Everyone’s ready!'
                : `Starting in ${Math.max(1, Math.ceil(gameSnap.introRemaining))}…`}
            </span>
            <span
              className="absolute left-0 bottom-0 h-1.5 bg-slate-950/35 transition-[width] duration-200 ease-linear"
              style={{ width: `${progress * 100}%` }}
            />
          </div>
          <button
            data-testid="tv-intro-start-btn"
            onClick={onStartNow}
            className="tactile-btn px-5 py-2.5 console:py-3 rounded-2xl bg-white/15 hover:bg-white/25 border-2 border-white/25 font-black text-sm console:text-base"
          >
            Start now →
          </button>
          <button
            data-testid="tv-intro-back-btn"
            onClick={onExit}
            title="Exit to Lobby"
            className="tactile-btn px-4 py-2.5 console:py-3 rounded-2xl bg-white/5 hover:bg-white/15 border-2 border-white/15 font-bold text-sm console:text-base flex items-center gap-1.5 opacity-85"
          >
            <Home className="w-4 h-4" />
            <span>Lobby</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export const TvApp: React.FC = () => {
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [gameSnap, setGameSnap] = useState<GameSnapshot | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [hubSection, setHubSection] = useState<'home' | 'party' | 'coop'>('home');
  const [coopStage, setCoopStage] = useState<number>(1);
  const [coopDifficulty, setCoopDifficulty] = useState<'normal' | 'hardcore'>('normal');
  const [selectedCoopGame, setSelectedCoopGame] = useState<CoopGameId>('deadsector');
  const [coopCareer, setCoopCareer] = useState<CoopCareerStats>(() => loadCoopCareer());
  const [coopSaves, setCoopSaves] = useState<Partial<Record<CoopGameId, CoopSaveData>>>(() => loadCoopSaves());
  const [saveToast, setSaveToast] = useState<string>('');
  const saveToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savedResultKeyRef = useRef<string>('');
  const [activeCategory, setActiveCategory] = useState<'all' | GameCategory>('all');
  const [lobbyTab, setLobbyTab] = useState<'modes' | 'games' | 'practice'>('modes');
  const [errorToast, setErrorToast] = useState<string>('');
  const [reactions, setReactions] = useState<LobbyReactionEvent[]>([]);
  const [showTvGuide, setShowTvGuide] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const phaseRef = useRef<RoomSnapshot['phase'] | undefined>(undefined);
  phaseRef.current = room?.phase;

  const flashSaveToast = (msg: string) => {
    if (saveToastTimerRef.current) clearTimeout(saveToastTimerRef.current);
    setSaveToast(msg);
    saveToastTimerRef.current = setTimeout(() => setSaveToast(''), 3200);
  };

  useWakeLock(true);
  const { pads: connectedPads, joinGamepad } = useTvGamepads(room, gameSnap);

  // Remember which hub section (Co-Op vs Party) the player launched from, persist Co-Op career records,
  // and clear completed run save slots once a run ends!
  useEffect(() => {
    if (!room) return;
    if (room.phase === 'playing' || room.phase === 'game_intro') {
      setHubSection(room.mode === 'coop' ? 'coop' : 'party');
    }
    if (room.phase === 'game_results' && room.mode === 'coop' && room.lastGameResults) {
      const gid = room.lastGameResults.gameId as CoopGameId;
      if (gid === 'deadsector' || gid === 'quackocalypse') {
        removeCoopSave(gid);
        setCoopSaves((prev) => {
          if (!prev[gid]) return prev;
          const copy = { ...prev };
          delete copy[gid];
          return copy;
        });
      }
      const key = `${room.lastGameResults.gameId}:${room.lastGameResults.headline}:${room.lastGameResults.entries.reduce((a, e) => a + e.score, 0)}`;
      if (key !== savedResultKeyRef.current) {
        savedResultKeyRef.current = key;
        const runScore = room.lastGameResults.entries.reduce((sum, e) => sum + e.score, 0);
        const runKills = Number(gameSnap?.state.squadKills ?? 0);
        const runLoop = Number(gameSnap?.state.loop ?? 1);
        const runBosses = Number(gameSnap?.state.bossesDefeated ?? 0);
        setCoopCareer((prev) => {
          const next: CoopCareerStats = {
            bestScore: Math.max(prev.bestScore, runScore),
            highestLoop: Math.max(prev.highestLoop, runLoop),
            totalKills: prev.totalKills + runKills,
            bossesDefeated: prev.bossesDefeated + runBosses,
            runsPlayed: prev.runsPlayed + 1,
          };
          try {
            localStorage.setItem(COOP_CAREER_KEY, JSON.stringify(next));
          } catch {
            // ignore private browsing
          }
          return next;
        });
      }
    }
  }, [room?.phase, room?.mode, room?.lastGameResults]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showTvGuide) {
          setShowTvGuide(false);
        } else if (phaseRef.current === 'playing') {
          getSocket().emit('control:toggle_pause', {});
        }
      } else if ((e.key === 'p' || e.key === 'P') && phaseRef.current === 'playing') {
        getSocket().emit('control:toggle_pause', {});
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKey);
    };
  }, [showTvGuide]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  useEffect(() => {
    const socket = getSocket();

    const createOrAttach = () => {
      const savedCode = sessionStorage.getItem('playcast_tv_room') || undefined;
      socket.emit(
        'host:create_room',
        { preferredCode: savedCode, originUrl: window.location.origin },
        (resp: { ok?: boolean; room?: RoomSnapshot }) => {
          if (resp?.ok && resp.room) {
            sessionStorage.setItem('playcast_tv_room', resp.room.code);
            setRoom(resp.room);
          }
        }
      );
    };

    const onRoomState = (snap: unknown) => {
      const s = snap as RoomSnapshot;
      setRoom(s);
      audioEngine.setMuted(s.muted);
    };

    const onGameState = (snap: unknown) => {
      const s = snap as GameSnapshot;
      setGameSnap(s);
      audioEngine.playCue(s.soundCue);
      audioEngine.playImpact(s.impact);
    };

    const onCoopSaveData = (raw: unknown) => {
      const msg = raw as { save?: CoopSaveData; manual?: boolean } | null;
      if (!msg?.save || msg.save.version !== 1) return;
      const sv = msg.save;
      writeCoopSave(sv);
      setCoopSaves((prev) => ({ ...prev, [sv.gameId]: sv }));
      flashSaveToast(
        msg.manual
          ? `✓ Run Saved! Loop ${sv.loopNum} · Stage ${sv.stage}/4`
          : `✓ Auto-Saved · Loop ${sv.loopNum} · Stage ${sv.stage}/4`
      );
    };

    const onReaction = (raw: unknown) => {
      const ev = raw as LobbyReactionEvent;
      setReactions((prev) => [...prev.slice(-18), ev]);
      audioEngine.playSfx(ev.kind === 'bell' ? 'bell' : 'pop');
      setTimeout(() => {
        setReactions((prev) => prev.filter((item) => item.id !== ev.id));
      }, 1800);
    };

    // Every time the connection (re)opens, claim the room again. This also covers a first connect
    // that only succeeds after the original request has timed out (slow start, flaky Wi-Fi).
    const onReconnect = () => createOrAttach();

    // Live phone poses go straight to the canvas renderers (no React state: they arrive up to 60
    // times a second per player and only the next animation frame needs them).
    const onPose = (raw: unknown) => {
      const msg = raw as { id?: unknown; p?: unknown } | null;
      if (msg && typeof msg.id === 'string') {
        // Slower connection, longer look-ahead, so the picture stays in step with the hand.
        setPoseNetworkDelay(socket.rttMs);
        ingestPose(msg.id, msg.p);
      }
    };

    socket.on('room:state', onRoomState);
    socket.on('game:state', onGameState);
    socket.on('coop:save_data', onCoopSaveData);
    socket.on('lobby:reaction', onReaction);
    socket.on('game:pose', onPose);
    socket.on('connect', onReconnect);

    createOrAttach();

    const unlockAudio = () => audioEngine.unlock();
    window.addEventListener('pointerdown', unlockAudio, { once: true });

    return () => {
      socket.off('connect', onReconnect);
      socket.off('room:state', onRoomState);
      socket.off('game:state', onGameState);
      socket.off('coop:save_data', onCoopSaveData);
      socket.off('lobby:reaction', onReaction);
      socket.off('game:pose', onPose);
      window.removeEventListener('pointerdown', unlockAudio);
      audioEngine.stopLobbyBgm();
    };
  }, []);

  useEffect(() => {
    if (!room?.joinUrl) return;
    fetch(`/api/qr?url=${encodeURIComponent(room.joinUrl)}`)
      .then((r) => r.json())
      .then((data) => {
        if (data?.dataUrl) setQrDataUrl(data.dataUrl);
      })
      .catch(() => {});
  }, [room?.joinUrl]);

  useEffect(() => {
    if (room?.phase === 'lobby' && !room.muted) {
      audioEngine.startLobbyBgm();
    } else {
      audioEngine.stopLobbyBgm();
    }
  }, [room?.phase, room?.muted]);

  const errorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearError = () => {
    if (errorTimerRef.current) clearTimeout(errorTimerRef.current);
    errorTimerRef.current = null;
    setErrorToast('');
  };
  const showError = (msg: string) => {
    if (errorTimerRef.current) clearTimeout(errorTimerRef.current);
    setErrorToast(msg);
    errorTimerRef.current = setTimeout(clearError, 3500);
  };
  // A message about the last screen has no business hanging over the next one.
  const phaseForToast = room?.phase;
  useEffect(() => {
    clearError();
  }, [phaseForToast]);

  const emitControl = (event: string, payload?: Record<string, unknown>) => {
    audioEngine.unlock();
    getSocket().emit(event, payload ?? {}, (resp?: { ok?: boolean; error?: string }) => {
      if (resp && resp.ok === false && resp.error) {
        showError(resp.error);
      }
    });
  };

  const triggerManualSave = (exitToLobby = false) => {
    audioEngine.unlock();
    getSocket().emit('control:save_coop', {}, (resp?: { ok?: boolean; save?: CoopSaveData; error?: string }) => {
      if (resp?.ok && resp.save) {
        writeCoopSave(resp.save);
        setCoopSaves((prev) => ({ ...prev, [resp.save!.gameId]: resp.save! }));
        flashSaveToast(`✓ Run Saved! Loop ${resp.save.loopNum} · Stage ${resp.save.stage}/4`);
        if (exitToLobby) {
          emitControl('control:return_lobby');
        }
      } else if (resp?.error) {
        showError(resp.error);
      }
    });
  };

  const deleteSavedRun = (gameId: CoopGameId) => {
    removeCoopSave(gameId);
    setCoopSaves((prev) => {
      const next = { ...prev };
      delete next[gameId];
      return next;
    });
  };

  const filteredGames = useMemo(
    () => (activeCategory === 'all' ? GAMES : GAMES.filter((g) => g.category === activeCategory)),
    [activeCategory]
  );

  const theme: PartyTheme = room?.theme ?? 'christmas';
  const isLight = theme === 'wii';
  const glass = isLight ? 'glass-light' : 'glass-dark';
  const themeClass = theme === 'christmas' ? 'theme-christmas' : theme === 'wii' ? 'theme-wii' : 'theme-neon';

  const categoryIcon = (cat: GameCategory) => {
    if (cat === 'sports') return <Trophy className="w-4 h-4" />;
    if (cat === 'party') return <Zap className="w-4 h-4" />;
    if (cat === 'skill') return <Sparkles className="w-4 h-4" />;
    return <Snowflake className="w-4 h-4" />;
  };

  if (!room) {
    return (
      <div className={`h-viewport w-screen flex items-center justify-center ${themeClass}`}>
        <AmbientBackdrop theme="christmas" />
        <div className="relative z-10 text-center flex flex-col items-center gap-4">
          <div className="animate-bounce-soft">
            <BrandCrest theme="christmas" size={92} />
          </div>
          <h1 className="game-logo-text text-5xl tracking-wide">PLAYCAST</h1>
          <p className="font-display text-lg font-bold text-amber-200 game-stroke-sm">
            Booting Your Party Game Console…
          </p>
        </div>
      </div>
    );
  }

  const codeChars = room.code.split('');
  const emptySeats = Math.max(0, 8 - room.players.length);
  const anyCoopSaveCount = Object.keys(coopSaves).length;
  const activeCoopDef = COOP_GAMES.find((g) => g.id === selectedCoopGame) ?? COOP_GAMES[0];
  const activeCoopSave = coopSaves[selectedCoopGame];

  return (
    <div className={`relative h-viewport w-screen overflow-hidden flex flex-col ${themeClass}`}>
      <AmbientBackdrop theme={theme} showLights={room.phase === 'lobby'} />

      {/* Error Toast */}
      {errorToast && (
        <button
          type="button"
          data-testid="tv-error-toast"
          onClick={clearError}
          title="Tap to dismiss"
          className="fixed top-3 sm:top-5 inset-x-3 mx-auto w-fit max-w-lg z-[60] px-5 sm:px-6 py-3 rounded-2xl btn-3d-primary !transform-none font-display font-bold text-sm sm:text-base text-center shadow-2xl animate-pop-in"
        >
          {errorToast}
        </button>
      )}

      {/* Save / Auto-Save Confirmation Toast */}
      {saveToast && !errorToast && (
        <div
          data-testid="tv-save-toast"
          className="fixed top-3 sm:top-5 right-4 z-[60] px-4 py-2 rounded-2xl bg-emerald-500 text-slate-950 border-2 border-white font-display font-black text-xs sm:text-sm shadow-2xl flex items-center gap-2 animate-pop-in"
        >
          <Save className="w-4 h-4" />
          <span>{saveToast}</span>
        </div>
      )}

      {/* Floating Vector Lobby Toy Reactions from Phones */}
      <div className="fixed inset-0 pointer-events-none z-40 overflow-hidden">
        {reactions.map((ev) => (
          <div
            key={ev.id}
            style={{ left: `${ev.x}%`, top: `${ev.y}%` }}
            className="absolute animate-reaction flex flex-col items-center"
          >
            <div className="drop-shadow-[0_6px_14px_rgba(0,0,0,0.45)]">
              <ReactionBadgeSvg kind={ev.kind} size={56} />
            </div>
            <span
              className="mt-1 px-3 py-0.5 rounded-full text-xs font-black text-white shadow-lg border-2 border-white/75"
              style={{ backgroundColor: ev.color }}
            >
              {ev.playerName}
            </span>
          </div>
        ))}
      </div>

      {/* Any-Screen Setup & Casting Guide Modal */}
      {showTvGuide && (
        <div
          data-testid="tv-guide-modal"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-md p-3 sm:p-6"
          onClick={() => setShowTvGuide(false)}
        >
          <div
            className="max-w-2xl w-full max-h-full overflow-y-auto overscroll-contain rounded-[2rem] p-5 sm:p-7 glass-dark text-white animate-pop-in space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3.5">
                <div className="w-13 h-13 p-2.5 rounded-2xl btn-3d-sky !transform-none flex items-center justify-center">
                  <Monitor className="w-6 h-6 text-white" />
                </div>
                <div>
                  <h2 className="font-display text-2xl font-bold game-stroke-sm">Any Screen &amp; Phone Setup</h2>
                  <p className="text-xs text-sky-200 font-bold">Works on a TV, iPad, Laptop, Monitor, or Projector!</p>
                </div>
              </div>
              <button
                onClick={() => setShowTvGuide(false)}
                className="tactile-btn p-2.5 rounded-xl bg-white/15 hover:bg-white/25 border-2 border-white/25"
                aria-label="Close Screen Guide"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
              <div className="p-4 rounded-2xl bg-sky-500/18 border-2 border-sky-300/35 space-y-1.5">
                <div className="font-display font-bold text-amber-300 text-base">1. Use ANY Spare Screen!</div>
                <p className="text-xs text-white/90 leading-relaxed font-semibold">
                  No TV needed! Open{' '}
                  <code className="text-amber-200 font-extrabold">{room.joinUrl.replace(`/play/${room.code}`, '')}</code> on a{' '}
                  <strong>TV</strong> (HDMI, AirPlay, Chromecast, Smart TV), an <strong>iPad/tablet</strong> propped on the table, a{' '}
                  <strong>laptop</strong>, a <strong>monitor</strong>, or a <strong>projector</strong> — then tap Fullscreen!
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-emerald-500/18 border-2 border-emerald-300/35 space-y-1.5">
                <div className="font-display font-bold text-emerald-300 text-base">2. Scan QR with 2–8 Phones</div>
                <p className="text-xs text-white/90 leading-relaxed font-semibold">
                  Point any iPhone or Android camera at the QR code (works over Wi-Fi OR 4G/5G!). Tap <strong>Allow Motion</strong> for authentic Wii swing, spin, and steering controls.
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-amber-500/18 border-2 border-amber-300/35 space-y-1.5">
                <div className="font-display font-bold text-amber-200 text-base">3. Couch VIP Remote</div>
                <p className="text-xs text-white/90 leading-relaxed font-semibold">
                  Player 1 automatically gets the <strong>VIP Remote</strong> right on their phone — launch Christmas Board, Cups, or any of the {GAMES.length} games from across the room!
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-rose-500/18 border-2 border-rose-300/35 space-y-1.5">
                <div className="font-display font-bold text-rose-200 text-base">4. Built-In Motion Calibration</div>
                <p className="text-xs text-white/90 leading-relaxed font-semibold">
                  Tap <strong>Gyro</strong> on any phone to zero-center tilt, choose Gentle / Standard / Pro sensitivity, or toggle Touch Backup anytime.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-white/15">
              <a
                href={`/play/${room.code}`}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-extrabold text-amber-300 hover:underline"
              >
                Open Test Controller Tab → /play/{room.code}
              </a>
              <button
                onClick={() => setShowTvGuide(false)}
                className="tactile-btn btn-3d-gold px-7 py-2.5 rounded-2xl font-display font-bold text-base"
              >
                Got It!
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================== */}
      {/* PHASE 1: CONSOLE MODE HUB (PARTY vs CO-OP) & LOBBY  */}
      {/* =================================================== */}
      {room.phase === 'lobby' && hubSection === 'home' && (
        <div
          data-testid="tv-mode-hub"
          className="relative z-10 flex-1 flex flex-col justify-between px-4 sm:px-7 pt-4 pb-6 gap-4 min-h-0 overflow-y-auto overscroll-contain console:overflow-hidden"
        >
          {/* Top Brand Bar */}
          <header className="shrink-0 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <div className="animate-wiggle-soft">
                <BrandCrest theme={theme} size={58} />
              </div>
              <div>
                <div className="flex items-center gap-2.5">
                  <h1 className={`text-3xl md:text-4xl leading-none ${isLight ? 'game-logo-text-plaza' : 'game-logo-text'}`}>
                    PLAYCAST
                  </h1>
                  <span className="px-3 py-0.5 rounded-full text-[11px] font-black tracking-wider border-2 bg-amber-400 text-slate-950 border-white shadow-md">
                    PARTY &amp; CO-OP CONSOLE
                  </span>
                </div>
                <p
                  className={`text-xs md:text-sm font-extrabold mt-0.5 ${
                    isLight ? 'text-slate-800 drop-shadow-[0_1px_0_rgba(255,255,255,0.9)]' : 'text-amber-100/95 game-stroke-sm'
                  }`}
                >
                  Choose Your Mode · Use iPhones &amp; Androids as Motion Controllers!
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className={`flex items-center p-1 rounded-2xl ${glass}`}>
                {(
                  [
                    { id: 'christmas', label: 'Holiday', Icon: Snowflake },
                    { id: 'wii', label: 'Plaza', Icon: Sun },
                    { id: 'neon', label: 'Neon', Icon: Sparkles },
                  ] as Array<{ id: PartyTheme; label: string; Icon: React.ComponentType<{ className?: string }> }>
                ).map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    onClick={() => emitControl('control:set_theme', { theme: id })}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition flex items-center gap-1.5 ${
                      theme === id
                        ? 'btn-3d-gold !shadow !transform-none !border'
                        : isLight
                        ? 'text-slate-700 hover:text-slate-950'
                        : 'text-white/80 hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
              <button
                onClick={() => emitControl('control:set_muted', { muted: !room.muted })}
                className={`tactile-btn p-2.5 rounded-2xl ${glass}`}
                aria-label="Toggle Sound"
                title="Toggle Sound"
              >
                {room.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <button
                data-testid="tv-guide-btn"
                onClick={() => setShowTvGuide(true)}
                className="tactile-btn btn-3d-sky flex items-center gap-1.5 px-3.5 py-2 rounded-2xl text-xs font-black"
              >
                <Monitor className="w-4 h-4" />
                <span>Any Screen</span>
              </button>
              {document.fullscreenEnabled && (
                <button
                  data-testid="fullscreen-btn"
                  onClick={toggleFullscreen}
                  className={`tactile-btn p-2.5 rounded-2xl ${glass}`}
                  aria-label="Toggle Fullscreen"
                >
                  {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
              )}
            </div>
          </header>

          {/* CENTER: TWO GIANT ARCADE MODE PORTALS (PARTY vs CO-OP) */}
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch min-h-0 max-w-6xl w-full mx-auto py-1">
            {/* PORTAL 1: PARTY MODE */}
            <button
              type="button"
              data-testid="hub-party-btn"
              onClick={() => {
                audioEngine.unlock();
                audioEngine.playSfx('pop');
                setHubSection('party');
              }}
              className="cartridge-card group relative rounded-[2.25rem] p-6 sm:p-8 text-left text-white overflow-hidden flex flex-col justify-between gap-5 min-h-[280px]"
              style={{
                background: 'linear-gradient(145deg, #E11D48 0%, #9F1239 48%, #1E3A8A 100%)',
              }}
            >
              <img
                src="/art/hero-board-banner.jpg"
                alt=""
                aria-hidden="true"
                className="absolute inset-0 w-full h-full object-cover opacity-35 group-hover:scale-105 transition-transform duration-500"
              />
              <div
                className="absolute inset-0"
                style={{
                  background: 'linear-gradient(155deg, rgba(159,18,57,0.88) 0%, rgba(30,58,138,0.84) 100%)',
                }}
              />

              <div className="relative z-10 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-amber-300 text-slate-950 text-xs font-black uppercase tracking-wider shadow">
                    <Trophy className="w-3.5 h-3.5" />
                    <span>2–8 Players · 1P Practice</span>
                  </span>
                  <div className="flex -space-x-2">
                    <GameEmblem gameId="bowling" size={38} />
                    <GameEmblem gameId="tennis" size={38} />
                    <GameEmblem gameId="kart" size={38} />
                  </div>
                </div>

                <div>
                  <h2 className="font-arcade text-4xl sm:text-5xl tracking-wide game-stroke-lg">PARTY</h2>
                  <p className="font-display font-bold text-base sm:text-lg text-amber-100 mt-1.5 leading-snug game-stroke-sm">
                    {GAMES.length} Wii-style Motion Minigames, North Pole Star Board &amp; Grand Prix Cups!
                  </p>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  {['North Pole Board', 'Bowling & Tennis', 'Aurora Grand Prix', 'Endless Shuffle'].map((tag) => (
                    <span
                      key={tag}
                      className="px-2.5 py-1 rounded-xl bg-black/30 border border-white/25 text-xs font-extrabold"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>

              <div className="relative z-10 flex items-center justify-between pt-3 border-t border-white/25">
                <span className="text-xs font-black uppercase tracking-wider text-amber-200">
                  All {GAMES.length} Classic Games Ready
                </span>
                <span className="px-5 py-2.5 rounded-2xl btn-3d-gold !transform-none font-display font-black text-base flex items-center gap-2">
                  <Play className="w-4 h-4 fill-current" />
                  <span>Enter Party →</span>
                </span>
              </div>
            </button>

            {/* PORTAL 2: CO-OP CAMPAIGNS */}
            <button
              type="button"
              data-testid="hub-coop-btn"
              onClick={() => {
                audioEngine.unlock();
                audioEngine.playSfx('pop', 1.15);
                setHubSection('coop');
              }}
              className="cartridge-card group relative rounded-[2.25rem] p-6 sm:p-8 text-left text-white overflow-hidden flex flex-col justify-between gap-5 min-h-[280px]"
              style={{
                background: 'linear-gradient(145deg, #111827 0%, #7F1D1D 52%, #090D16 100%)',
              }}
            >
              {/* Atmospheric tactical red laser grid overlay */}
              <div
                className="absolute inset-0 opacity-25 pointer-events-none"
                style={{
                  backgroundImage:
                    'radial-gradient(circle at 75% 25%, rgba(239,68,68,0.75) 0%, transparent 55%), linear-gradient(rgba(255,255,255,0.08) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.08) 1px, transparent 1px)',
                  backgroundSize: '100% 100%, 36px 36px, 36px 36px',
                }}
              />

              <div className="relative z-10 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-rose-500 text-white text-xs font-black uppercase tracking-wider border border-rose-200 shadow">
                      <Crosshair className="w-3.5 h-3.5" />
                      <span>1–4 Players · Phones or Gamepads</span>
                    </span>
                    {anyCoopSaveCount > 0 ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-400 text-slate-950 text-[11px] font-black uppercase shadow">
                        <Save className="w-3 h-3" />
                        <span>Saved Run Ready!</span>
                      </span>
                    ) : (
                      <span className="px-2.5 py-1 rounded-full bg-amber-300 text-slate-950 text-[11px] font-black uppercase shadow">
                        2 CAMPAIGNS!
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <div className="w-12 h-12 rounded-2xl bg-black/40 border-2 border-rose-300/60 flex items-center justify-center shadow-xl group-hover:scale-110 transition-transform">
                      <GameEmblem gameId="deadsector" size={40} />
                    </div>
                    <div className="w-12 h-12 rounded-2xl bg-black/40 border-2 border-fuchsia-300/60 flex items-center justify-center shadow-xl group-hover:scale-110 transition-transform">
                      <GameEmblem gameId="quackocalypse" size={40} />
                    </div>
                  </div>
                </div>

                <div>
                  <h2 className="font-arcade text-4xl sm:text-5xl tracking-wide game-stroke-lg text-rose-100">CO-OP</h2>
                  <p className="font-display font-bold text-base sm:text-lg text-rose-100/95 mt-1.5 leading-snug game-stroke-sm">
                    2–3 Hour Sofa Campaigns · Upgrade Drafts · Endless Loops · Save Anytime!
                  </p>
                </div>

                {/* Both Co-Op Campaigns Preview */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="rounded-2xl bg-black/45 border border-rose-400/45 p-3">
                    <div className="text-[10px] font-black uppercase tracking-wider text-amber-300">
                      📱 iPhone Light-Gun · Split-Screen
                    </div>
                    <div className="font-arcade text-lg text-white leading-tight mt-0.5">Dead Sector: Crisis</div>
                    <div className="text-[11px] font-bold text-rose-100/80 mt-0.5">
                      Time Crisis × Resident Evil · Point, shoot, cover &amp; draft perks!
                    </div>
                  </div>
                  <div className="rounded-2xl bg-black/45 border border-fuchsia-400/45 p-3">
                    <div className="text-[10px] font-black uppercase tracking-wider text-fuchsia-300">
                      🎮 Bluetooth Controller · Wacky!
                    </div>
                    <div className="font-arcade text-lg text-white leading-tight mt-0.5">Quackocalypse</div>
                    <div className="text-[11px] font-bold text-fuchsia-100/85 mt-0.5">
                      Laser Ducks vs Rogue Roombas &amp; Mega-Toaster 9000!
                    </div>
                  </div>
                </div>
              </div>

              <div className="relative z-10 flex items-center justify-between pt-3 border-t border-white/25">
                <span className="text-xs font-black uppercase tracking-wider text-rose-200">
                  Pause · Auto-Save · Continues · Endless Loops
                </span>
                <span className="px-5 py-2.5 rounded-2xl btn-3d-primary !transform-none font-display font-black text-base flex items-center gap-2">
                  <Crosshair className="w-4 h-4" />
                  <span>Enter Co-Op →</span>
                </span>
              </div>
            </button>
          </div>

          {/* BOTTOM LIVE ROOM TICKET (Phones can scan & join right from the Home Screen!) */}
          <div className={`shrink-0 max-w-6xl w-full mx-auto rounded-[1.75rem] px-4 py-3 flex flex-wrap items-center justify-between gap-4 ${glass}`}>
            <div className="flex items-center gap-3.5">
              <div className="qr-bezel p-1.5 rounded-xl shrink-0">
                {qrDataUrl ? (
                  <img src={qrDataUrl} alt="Scan to join PLAYCAST" className="w-16 h-16 rounded-lg block" />
                ) : (
                  <div className="w-16 h-16 flex items-center justify-center text-slate-500 text-[10px] font-black">
                    QR…
                  </div>
                )}
              </div>
              <div>
                <div className="text-[10px] font-black uppercase tracking-widest opacity-75">
                  Join Anytime With Phones
                </div>
                <div className="flex items-center gap-2 mt-0.5">
                  <div data-testid="room-code" className="flex items-center gap-1" aria-label={room.code}>
                    {codeChars.map((ch, idx) => (
                      <span
                        key={idx}
                        className="code-tile font-arcade text-lg w-7 h-8 rounded-lg flex items-center justify-center"
                      >
                        {ch}
                      </span>
                    ))}
                  </div>
                  <span className="text-xs font-extrabold opacity-85 hidden sm:inline">
                    {room.joinUrl.replace(/^https?:\/\//, '')}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {room.players.length === 0 ? (
                <span className="text-xs font-extrabold opacity-80 px-3 py-1.5 rounded-xl bg-black/25 border border-white/15">
                  Scan QR on 1–8 phones (or add bots inside Party / Co-Op!)
                </span>
              ) : (
                <>
                  <span className="text-xs font-black uppercase tracking-wider text-emerald-300">
                    {room.players.length} Connected:
                  </span>
                  {room.players.slice(0, 6).map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center gap-1.5 pl-1 pr-2.5 py-1 rounded-full bg-black/35 border border-white/25 text-xs font-black"
                    >
                      <PlayerAvatar avatarId={p.avatarId} hatId={p.hatId} color={p.color} size={24} />
                      <span className="max-w-[72px] truncate">{p.name}</span>
                    </div>
                  ))}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =================================================== */}
      {/* PHASE 1B: CO-OP CAMPAIGNS LOBBY (1–4 PLAYERS)       */}
      {/* =================================================== */}
      {room.phase === 'lobby' && hubSection === 'coop' && (
        <div
          data-testid="tv-coop-lobby"
          className="relative z-10 flex-1 flex flex-col px-3 sm:px-5 pt-4 pb-6 console:pb-4 gap-3.5 min-h-0 overflow-y-auto overscroll-contain console:overflow-hidden"
        >
          {/* Co-Op Header */}
          <header className="shrink-0 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                data-testid="back-to-hub-btn"
                onClick={() => setHubSection('home')}
                className={`tactile-btn px-3.5 py-2 rounded-2xl text-xs font-black flex items-center gap-1.5 ${glass}`}
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Modes</span>
              </button>
              <button
                type="button"
                onClick={() => setHubSection('party')}
                className={`tactile-btn px-3.5 py-2 rounded-2xl text-xs font-black flex items-center gap-1.5 ${glass}`}
              >
                <Trophy className="w-3.5 h-3.5 text-amber-300" />
                <span>Switch to Party</span>
              </button>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className={`text-2xl md:text-3xl leading-none ${isLight ? 'game-logo-text-plaza' : 'game-logo-text'}`}>
                    CO-OP CAMPAIGNS
                  </h1>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black tracking-wider border-2 bg-rose-600 text-white border-rose-200 shadow">
                    1–4P SPLIT SCREEN
                  </span>
                </div>
                <p className="text-xs font-extrabold opacity-90 mt-0.5">
                  Play Solo or Team Up with up to 4 Friends · Point Phones at Screen to Aim!
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={() => emitControl('control:add_bot')}
                disabled={room.players.length >= 4}
                className="tactile-btn btn-3d-emerald flex items-center gap-1.5 px-3.5 py-2 rounded-2xl text-xs font-black disabled:opacity-45"
                title="Add an AI Ally teammate"
              >
                <Bot className="w-4 h-4" />
                <span>+ AI Ally</span>
              </button>
              {room.players.some((p) => p.isBot) && (
                <button
                  onClick={() => emitControl('control:remove_bot')}
                  className={`tactile-btn px-3 py-2 rounded-2xl text-xs font-black ${glass}`}
                >
                  - Bot
                </button>
              )}
              <button
                onClick={() => emitControl('control:set_muted', { muted: !room.muted })}
                className={`tactile-btn p-2.5 rounded-2xl ${glass}`}
                aria-label="Toggle Sound"
              >
                {room.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              {document.fullscreenEnabled && (
                <button
                  data-testid="fullscreen-btn"
                  onClick={toggleFullscreen}
                  className={`tactile-btn p-2.5 rounded-2xl ${glass}`}
                  aria-label="Toggle Fullscreen"
                >
                  {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
              )}
            </div>
          </header>

          {/* 2-Column Co-Op Stage */}
          <div className="shrink-0 console:shrink console:flex-1 grid grid-cols-12 gap-4 console:min-h-0">
            {/* LEFT COLUMN: QR Join Ticket + 1–4P Squad Roster */}
            <div className="col-span-12 md:col-span-5 lg:col-span-4 flex flex-col gap-3.5 console:min-h-0">
              <div className={`shrink-0 rounded-[2rem] p-4 flex items-center gap-4 ${glass}`}>
                <div className="qr-bezel p-2 rounded-2xl shrink-0">
                  {qrDataUrl ? (
                    <img src={qrDataUrl} alt="Scan to join PLAYCAST" className="w-28 h-28 xl:w-36 xl:h-36 rounded-xl block" />
                  ) : (
                    <div className="w-28 h-28 xl:w-36 xl:h-36 flex items-center justify-center text-slate-500 text-xs font-black">
                      Loading QR…
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-rose-500 text-white shadow mb-1.5">
                    <Crosshair className="w-3 h-3" />
                    <span>1–4 Light-Gun Phones</span>
                  </div>
                  <div className="text-[11px] font-black uppercase tracking-widest opacity-80">Room Code</div>
                  <div data-testid="room-code" className="flex items-center gap-1.5 my-1.5" aria-label={room.code}>
                    {codeChars.map((ch, idx) => (
                      <span
                        key={idx}
                        className="code-tile font-arcade text-2xl xl:text-3xl w-9 h-11 xl:w-11 xl:h-12 rounded-xl flex items-center justify-center"
                      >
                        {ch}
                      </span>
                    ))}
                  </div>
                  <div className="text-[11px] leading-tight break-all px-2.5 py-1 rounded-xl font-extrabold border bg-black/35 border-white/15 text-amber-200">
                    {room.joinUrl.replace(/^https?:\/\//, '')}
                  </div>
                </div>
              </div>

              <div className={`console:flex-1 rounded-[2rem] p-4 flex flex-col justify-between gap-2 console:min-h-0 ${glass}`}>
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl btn-3d-primary !transform-none !shadow flex items-center justify-center">
                      <Users className="w-4 h-4 text-white" />
                    </div>
                    <h2 className="font-display font-bold text-lg">Squad ({room.players.length}/4)</h2>
                  </div>
                  <span
                    className={`text-[11px] font-black px-3 py-1 rounded-full border-2 shadow-sm ${
                      room.players.length >= 1 && room.players.length <= 4
                        ? 'bg-emerald-400 text-slate-950 border-white'
                        : room.players.length > 4
                        ? 'bg-rose-500 text-white border-rose-200'
                        : 'bg-amber-400/25 text-amber-200 border-amber-300/50'
                    }`}
                  >
                    {room.players.length === 0
                      ? 'Need 1–4 Players'
                      : room.players.length === 1
                      ? 'Solo Ready!'
                      : room.players.length <= 4
                      ? `${room.players.length}P Split-Screen!`
                      : 'Max 4 for Co-Op'}
                  </span>
                </div>

                {room.players.length === 0 ? (
                  <div className="console:flex-1 flex flex-col items-center justify-center text-center px-3 py-3 gap-2.5">
                    <div className="w-14 h-14 rounded-2xl bg-rose-500/20 border-2 border-rose-400/50 flex items-center justify-center">
                      <GameEmblem gameId={selectedCoopGame} size={46} />
                    </div>
                    <div>
                      <div className="font-display text-lg font-bold">Ready Your Squad!</div>
                      <p className="text-xs font-bold opacity-85 mt-0.5 max-w-[260px]">
                        Scan QR with 1–4 phones OR press <strong className="text-amber-300">A / Start</strong> on any paired Bluetooth controller!
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => emitControl('control:add_bot')}
                      className="tactile-btn btn-3d-gold px-4 py-2 rounded-2xl font-display font-bold text-xs flex items-center gap-1.5"
                    >
                      <Bot className="w-4 h-4" />
                      <span>Quick Demo: Add AI Squadmate</span>
                    </button>
                  </div>
                ) : (
                  <div className="console:flex-1 console:overflow-y-auto grid grid-cols-2 gap-2 content-start py-1">
                    {room.players.map((p, idx) => (
                      <div
                        key={p.id}
                        className="relative rounded-2xl p-2 border-2 flex items-center gap-2 shadow-lg group"
                        style={{
                          background: `linear-gradient(145deg, ${p.color}38 0%, rgba(15,23,42,0.82) 100%)`,
                          borderColor: idx < 4 ? `${p.color}cc` : '#F43F5E',
                        }}
                      >
                        <PlayerAvatar avatarId={p.avatarId} hatId={p.hatId} color={p.color} size={40} bounce={p.connected} />
                        <div className="min-w-0 flex-1 pr-4">
                          <div className="font-display font-bold text-xs sm:text-sm truncate flex items-center gap-1">
                            <span>{p.name}</span>
                            {p.isVip && <Crown className="w-3 h-3 text-amber-400 shrink-0" />}
                          </div>
                          <div className="text-[10px] font-extrabold opacity-85">
                            {idx < 4 ? (p.id.startsWith('pad_') ? `🎮 Pad P${idx + 1}` : `Seat P${idx + 1}`) : 'Over 4P limit'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => emitControl('control:kick_player', { playerId: p.id })}
                          title={`Remove ${p.name}`}
                          className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-black/50 hover:bg-rose-600 text-white/80 hover:text-white flex items-center justify-center transition"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Bluetooth Controller Detection Bar */}
                <div
                  data-testid="coop-gamepad-bar"
                  className="rounded-2xl bg-black/30 border border-white/15 p-2.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] font-black">
                    <span className="flex items-center gap-1.5 text-fuchsia-300">
                      <Gamepad2 className="w-3.5 h-3.5" />
                      <span>Bluetooth Controllers ({connectedPads.length})</span>
                    </span>
                    <span className="text-[10px] font-bold opacity-75">PS5 · Xbox · Switch · 8BitDo</span>
                  </div>
                  {connectedPads.length === 0 ? (
                    <div className="text-[10px] font-semibold opacity-75">
                      Pair a controller to this device &amp; press any button (A/Start) to join!
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {connectedPads.map((pad) => (
                        <button
                          key={pad.index}
                          type="button"
                          disabled={Boolean(pad.playerId) || room.players.length >= 4}
                          onClick={() => joinGamepad(pad.index, pad.name)}
                          className={`px-2.5 py-1 rounded-xl text-[10px] font-black border transition ${
                            pad.playerId
                              ? 'bg-emerald-500/25 border-emerald-400/50 text-emerald-200'
                              : 'bg-fuchsia-500/30 border-fuchsia-300 text-white hover:bg-fuchsia-500/50'
                          }`}
                        >
                          {pad.playerId ? `✓ ${pad.name}` : `+ Join ${pad.name}`}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-1.5 border-t border-white/15 flex items-center justify-between text-[11px] font-bold opacity-80">
                  <span>{selectedCoopGame === 'deadsector' ? 'Split-Screen Layout:' : 'Arena Mode:'}</span>
                  <span className="text-amber-300 font-black">
                    {selectedCoopGame === 'quackocalypse'
                      ? `${Math.max(1, room.players.length)}P Shared Chaos Mall`
                      : room.players.length <= 1
                      ? '1P Full Screen'
                      : room.players.length === 2
                      ? '2P Side-by-Side'
                      : '3–4P Quad Split'}
                  </span>
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: CO-OP CAMPAIGN SELECTOR, SAVED RUN RESUME & LAUNCHER */}
            <div className={`col-span-12 md:col-span-7 lg:col-span-8 rounded-[2rem] p-4 xl:p-5 flex flex-col gap-3.5 console:min-h-0 console:overflow-y-auto ${glass}`}>
              {/* Campaign Picker Tabs (Phone Light-Gun vs Bluetooth Controller Wacky) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 shrink-0">
                {COOP_GAMES.map((cg) => {
                  const isSel = selectedCoopGame === cg.id;
                  const hasSave = Boolean(coopSaves[cg.id as CoopGameId]);
                  const isWacky = cg.id === 'quackocalypse';
                  return (
                    <button
                      key={cg.id}
                      type="button"
                      data-testid={`coop-select-${cg.id}`}
                      onClick={() => setSelectedCoopGame(cg.id as CoopGameId)}
                      className={`tactile-btn rounded-2xl p-3 text-left border-2 flex items-center gap-3 transition relative overflow-hidden ${
                        isSel
                          ? isWacky
                            ? 'bg-gradient-to-r from-fuchsia-600/90 to-amber-500/80 border-white text-white shadow-xl'
                            : 'bg-gradient-to-r from-rose-700/90 to-slate-900/90 border-amber-300 text-white shadow-xl'
                          : 'bg-black/35 border-white/20 text-white/85 hover:bg-white/10'
                      }`}
                    >
                      <div className="w-12 h-12 rounded-2xl bg-black/40 border border-white/30 flex items-center justify-center shrink-0">
                        <GameEmblem gameId={cg.id} size={40} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-black/45 text-amber-200">
                            {isWacky ? '🎮 Controller + Phone' : '📱 iPhone Gun + Pad'}
                          </span>
                          {hasSave && (
                            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-400 text-slate-950">
                              SAVED
                            </span>
                          )}
                        </div>
                        <div className="font-arcade text-lg leading-tight truncate mt-0.5">{cg.title}</div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* SAVED RUN RESUME CARD (Shown whenever a saved run exists for the selected Co-Op campaign!) */}
              {activeCoopSave && (
                <div
                  data-testid="coop-saved-run-card"
                  className="rounded-2xl p-3.5 sm:p-4 bg-gradient-to-r from-emerald-950/90 via-teal-900/85 to-slate-950/90 border-2 border-emerald-400/80 text-white flex flex-wrap items-center justify-between gap-3 shadow-xl animate-pop-in shrink-0"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-400 text-slate-950 text-[10px] font-black uppercase tracking-wider">
                        <Save className="w-3 h-3" />
                        <span>Saved Run · {formatSavedAgo(activeCoopSave.savedAt)}</span>
                      </span>
                      <span className="text-xs font-black text-amber-300">
                        LOOP {activeCoopSave.loopNum} · STAGE {activeCoopSave.stage}/4
                      </span>
                      <span className="text-[11px] font-bold text-emerald-200">
                        ⏱ {formatClock(activeCoopSave.elapsed)} · ⚡ {activeCoopSave.continuesLeft} Cont.
                      </span>
                    </div>
                    <div className="text-xs font-bold text-white/90">
                      Score: <strong className="text-amber-300">{activeCoopSave.squadScore.toLocaleString()}</strong> ·{' '}
                      {activeCoopSave.squadKills} Eliminated · Saved Squad:{' '}
                      <span className="text-emerald-200">
                        {activeCoopSave.players.map((sp) => sp.name).join(', ')}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      data-testid="coop-resume-save-btn"
                      onClick={() =>
                        emitControl('control:start_coop', {
                          gameId: activeCoopSave.gameId,
                          savedState: activeCoopSave,
                        })
                      }
                      className="tactile-btn btn-3d-emerald px-5 py-2.5 rounded-2xl font-arcade text-base tracking-wide flex items-center gap-2"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      <span>RESUME SAVE</span>
                    </button>
                    <button
                      type="button"
                      data-testid="coop-delete-save-btn"
                      onClick={() => deleteSavedRun(activeCoopSave.gameId)}
                      title="Delete Saved Run"
                      className="tactile-btn p-2.5 rounded-xl bg-rose-600/40 hover:bg-rose-600/70 border border-rose-400/50 text-white"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

              {/* Active Selected Co-Op Campaign Card */}
              <div
                className={`relative rounded-[1.75rem] p-5 xl:p-6 text-white border-[3px] shadow-2xl overflow-hidden flex flex-col gap-4 ${
                  selectedCoopGame === 'quackocalypse' ? 'border-fuchsia-400/75' : 'border-rose-400/65'
                }`}
                style={{
                  background:
                    selectedCoopGame === 'quackocalypse'
                      ? 'linear-gradient(145deg, #2E1065 0%, #831843 52%, #1E1B4B 100%)'
                      : 'linear-gradient(145deg, #1E1B2E 0%, #4C0519 52%, #090D16 100%)',
                }}
              >
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="w-18 h-18 p-2 rounded-3xl bg-black/45 border-2 border-white/40 flex items-center justify-center shadow-2xl shrink-0">
                      <GameEmblem gameId={activeCoopDef.id} size={58} />
                    </div>
                    <div>
                      <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-amber-300 text-slate-950 text-[10px] font-black uppercase tracking-wider mb-1">
                        <Flame className="w-3 h-3" />
                        <span>
                          {selectedCoopGame === 'quackocalypse'
                            ? 'Bluetooth Controller Roguelite · Mad Weird & Wacky!'
                            : 'Time Crisis × Resident Evil · 1–4P Split-Screen'}
                        </span>
                      </div>
                      <h2 className="font-arcade text-2xl xl:text-4xl leading-none game-stroke-lg">{activeCoopDef.title}</h2>
                      <p className="text-xs xl:text-sm font-bold text-white/90 mt-1 max-w-xl">
                        {selectedCoopGame === 'quackocalypse'
                          ? 'Pilot shopping-cart Mutant Laser Ducks against Rogue Disco Roombas, Laser Flamingos, Baguette Golems & Mega-Toaster 9000! Draft absurd mutations every wave!'
                          : 'Point your iPhone at the TV like a light gun to aim, tap to shoot, hold COVER to dodge & reload, and draft Armory weapon & perk cards every zone!'}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Key Mechanics Highlights */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                  {selectedCoopGame === 'quackocalypse' ? (
                    <>
                      <div className="p-3 rounded-2xl bg-black/35 border border-white/15 flex items-start gap-2.5">
                        <Gamepad2 className="w-5 h-5 text-fuchsia-300 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-display font-bold text-amber-200">Twin-Stick Chaos</div>
                          <div className="opacity-85 font-semibold mt-0.5">Bluetooth Pads (L-Stick move, R-Stick aim, R2 fire, L2 Belly-Flop) or Phones!</div>
                        </div>
                      </div>
                      <div className="p-3 rounded-2xl bg-black/35 border border-white/15 flex items-start gap-2.5">
                        <Sparkles className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-display font-bold text-fuchsia-200">Wacky Mutations</div>
                          <div className="opacity-85 font-semibold mt-0.5">Orbiting Rubber Ducks, Cheese-Grater Gatling, Sneeze Bullets &amp; Mega-Honk!</div>
                        </div>
                      </div>
                      <div className="p-3 rounded-2xl bg-black/35 border border-white/15 flex items-start gap-2.5">
                        <Save className="w-5 h-5 text-emerald-300 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-display font-bold text-emerald-200">Auto-Save &amp; Loops</div>
                          <div className="opacity-85 font-semibold mt-0.5">Save anytime from Pause, keep mutations into Endless Loop 2/3/4+!</div>
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="p-3 rounded-2xl bg-black/35 border border-white/15 flex items-start gap-2.5">
                        <Crosshair className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-display font-bold text-amber-200">Point &amp; Tap to Shoot</div>
                          <div className="opacity-85 font-semibold mt-0.5">Gyro pointer aiming + Touch Aim backup + Bluetooth Gamepad support!</div>
                        </div>
                      </div>
                      <div className="p-3 rounded-2xl bg-black/35 border border-white/15 flex items-start gap-2.5">
                        <Shield className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-display font-bold text-sky-200">Armory &amp; Cover Pedal</div>
                          <div className="opacity-85 font-semibold mt-0.5">Pick Classes, hold COVER to dodge &amp; reload, draft 1 of 3 perks every zone!</div>
                        </div>
                      </div>
                      <div className="p-3 rounded-2xl bg-black/35 border border-white/15 flex items-start gap-2.5">
                        <Save className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-display font-bold text-emerald-200">Pause &amp; Save Anytime</div>
                          <div className="opacity-85 font-semibold mt-0.5">Auto-saves every zone! Pause from TV, Phone, Keyboard (P), or Start!</div>
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* Starting Stage & Difficulty Selectors */}
                <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-end pt-1">
                  <div className="xl:col-span-8 space-y-1.5">
                    <div className="text-[11px] font-black uppercase tracking-wider text-amber-200">
                      Starting Stage
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {(selectedCoopGame === 'quackocalypse'
                        ? [
                            { stage: 1, title: '1. Aisle 9', sub: 'Roombas' },
                            { stage: 2, title: '2. Bakery', sub: 'Baguettes' },
                            { stage: 3, title: '3. Frozen', sub: 'Flamingos' },
                            { stage: 4, title: '4. Checkout', sub: 'Mega-Toaster' },
                          ]
                        : [
                            { stage: 1, title: '1. Alley', sub: 'Outbreak' },
                            { stage: 2, title: '2. Mansion', sub: 'Lickers' },
                            { stage: 3, title: '3. Bio-Lab', sub: 'Mutants' },
                            { stage: 4, title: '4. Helipad', sub: 'Tyrant Boss' },
                          ]
                      ).map((st) => (
                        <button
                          key={st.stage}
                          type="button"
                          onClick={() => setCoopStage(st.stage)}
                          className={`tactile-btn px-3 py-2 rounded-xl text-left border-2 transition ${
                            coopStage === st.stage
                              ? 'bg-amber-300 text-slate-950 border-white shadow-lg'
                              : 'bg-black/35 text-white border-white/20 hover:bg-white/10'
                          }`}
                        >
                          <div className="font-display font-black text-xs leading-tight">{st.title}</div>
                          <div className={`text-[10px] font-bold ${coopStage === st.stage ? 'text-slate-800' : 'opacity-70'}`}>
                            {st.sub}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="xl:col-span-4 space-y-1.5">
                    <div className="text-[11px] font-black uppercase tracking-wider text-amber-200">Difficulty</div>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { id: 'normal', label: 'Standard' },
                          { id: 'hardcore', label: 'Hardcore' },
                        ] as const
                      ).map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => setCoopDifficulty(d.id)}
                          className={`tactile-btn py-2.5 px-3 rounded-xl font-display font-black text-xs border-2 ${
                            coopDifficulty === d.id
                              ? d.id === 'hardcore'
                                ? 'bg-rose-500 text-white border-white'
                                : 'bg-emerald-400 text-slate-950 border-white'
                              : 'bg-black/35 text-white border-white/20'
                          }`}
                        >
                          {d.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Big Launch CTA */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/15">
                  <div className="text-xs font-bold text-white/85">
                    {room.players.length === 0
                      ? 'Join with 1–4 phones, press A on a Bluetooth pad, or click "+ AI Ally"!'
                      : room.players.length === 1
                      ? `Deploying Solo ${activeCoopDef.title} (add friends or AI Ally anytime!)`
                      : `Deploying ${room.players.length}-Player Co-Op Squad!`}
                  </div>
                  <button
                    type="button"
                    data-testid={`coop-start-${activeCoopDef.id}`}
                    onClick={() =>
                      emitControl('control:start_coop', {
                        gameId: activeCoopDef.id,
                        startStage: coopStage,
                        difficulty: coopDifficulty,
                      })
                    }
                    className="tactile-btn btn-3d-primary px-7 py-3.5 rounded-2xl font-arcade text-xl tracking-wide flex items-center gap-2.5"
                  >
                    <Play className="w-5 h-5 fill-current" />
                    <span>{selectedCoopGame === 'quackocalypse' ? 'LAUNCH CHAOS!' : 'DEPLOY NEW RUN'}</span>
                  </button>
                </div>
              </div>

              {/* Persistent Sofa Career Record Strip */}
              <div
                data-testid="coop-career-bar"
                className="rounded-2xl bg-black/30 border border-white/15 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0"
              >
                <div className="flex items-center gap-2 font-black text-amber-300 uppercase tracking-wider">
                  <Trophy className="w-4 h-4" />
                  <span>Sofa Co-Op Career</span>
                </div>
                <div className="flex items-center gap-4 flex-wrap font-bold">
                  <span>
                    Best Score: <strong className="text-amber-300">{coopCareer.bestScore.toLocaleString()}</strong>
                  </span>
                  <span>
                    Highest Loop: <strong className="text-sky-300">{coopCareer.highestLoop > 0 ? `Loop ${coopCareer.highestLoop}` : '—'}</strong>
                  </span>
                  <span>
                    Total Kills: <strong className="text-rose-300">{coopCareer.totalKills.toLocaleString()}</strong>
                  </span>
                  <span>
                    Bosses Slain: <strong className="text-emerald-300">{coopCareer.bossesDefeated}</strong>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =================================================== */}
      {/* PHASE 1C: PARTY MODE CONSOLE LOBBY                  */}
      {/* =================================================== */}
      {room.phase === 'lobby' && hubSection === 'party' && (
        <div
          data-testid="tv-lobby"
          className="relative z-10 flex-1 flex flex-col px-3 sm:px-5 pt-4 pb-6 console:pb-4 gap-3.5 min-h-0 overflow-y-auto overscroll-contain console:overflow-hidden"
        >
          {/* Floating Arcade Header (No corporate full-width SaaS navbar box!) */}
          <header className="shrink-0 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3.5">
              <button
                type="button"
                data-testid="back-to-hub-btn"
                onClick={() => setHubSection('home')}
                className={`tactile-btn px-3 py-2 rounded-2xl text-xs font-black flex items-center gap-1.5 ${glass}`}
                title="Back to Party / Co-Op Mode Select"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Modes</span>
              </button>
              <div className="animate-wiggle-soft">
                <BrandCrest theme={theme} size={52} />
              </div>
              <div>
                <div className="flex items-center gap-2.5">
                  <h1 className={`text-3xl md:text-4xl leading-none ${isLight ? 'game-logo-text-plaza' : 'game-logo-text'}`}>
                    PLAYCAST
                  </h1>
                  <span
                    className={`px-3 py-0.5 rounded-full text-[11px] font-black tracking-wider border-2 shadow-md ${
                      theme === 'christmas'
                        ? 'bg-rose-600 text-white border-amber-200'
                        : theme === 'wii'
                        ? 'bg-sky-500 text-white border-white'
                        : 'bg-fuchsia-600 text-white border-cyan-300'
                    }`}
                  >
                    {theme === 'christmas' ? 'PARTY · HOLIDAY' : theme === 'wii' ? 'PARTY · PLAZA' : 'PARTY · NEON'}
                  </span>
                </div>
                <p
                  className={`text-xs md:text-sm font-extrabold mt-0.5 ${
                    isLight ? 'text-slate-800 drop-shadow-[0_1px_0_rgba(255,255,255,0.9)]' : 'text-amber-100/95 game-stroke-sm'
                  }`}
                >
                  {GAMES.length} Motion Party Games · 2–8 Players · Any Screen + Phones!
                </p>
              </div>
            </div>

            {/* Chunky Floating Arcade Controls */}
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                data-testid="switch-to-coop-btn"
                onClick={() => setHubSection('coop')}
                className="tactile-btn btn-3d-primary flex items-center gap-1.5 px-3.5 py-2 rounded-2xl text-xs font-black"
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>Co-Op Mode</span>
              </button>
              <div className={`flex items-center p-1 rounded-2xl ${glass}`}>
                {(
                  [
                    { id: 'christmas', label: 'Holiday', Icon: Snowflake },
                    { id: 'wii', label: 'Plaza', Icon: Sun },
                    { id: 'neon', label: 'Neon', Icon: Sparkles },
                  ] as Array<{ id: PartyTheme; label: string; Icon: React.ComponentType<{ className?: string }> }>
                ).map(({ id, label, Icon }) => (
                  <button
                    key={id}
                    onClick={() => emitControl('control:set_theme', { theme: id })}
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition flex items-center gap-1.5 ${
                      theme === id
                        ? 'btn-3d-gold !shadow !transform-none !border'
                        : isLight
                        ? 'text-slate-700 hover:text-slate-950'
                        : 'text-white/80 hover:text-white'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>

              <button
                onClick={() => emitControl('control:add_bot')}
                disabled={room.players.length >= 8}
                className="tactile-btn btn-3d-emerald flex items-center gap-1.5 px-3.5 py-2 rounded-2xl text-xs font-black disabled:opacity-45"
                title="Add an AI Bot player to test or fill seats"
              >
                <Bot className="w-4 h-4" />
                <span>+ Bot</span>
              </button>

              {room.players.some((p) => p.isBot) && (
                <button
                  onClick={() => emitControl('control:remove_bot')}
                  className={`tactile-btn px-3 py-2 rounded-2xl text-xs font-black ${glass}`}
                >
                  - Bot
                </button>
              )}

              <button
                onClick={() => emitControl('control:set_muted', { muted: !room.muted })}
                className={`tactile-btn p-2.5 rounded-2xl ${glass}`}
                aria-label="Toggle Sound"
                title="Toggle Sound"
              >
                {room.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>

              <button
                data-testid="tv-guide-btn"
                onClick={() => setShowTvGuide(true)}
                className="tactile-btn btn-3d-sky flex items-center gap-1.5 px-3.5 py-2 rounded-2xl text-xs font-black"
                title="Play on TV, Laptop, iPad, Monitor or Projector"
              >
                <Monitor className="w-4 h-4" />
                <span>Any Screen</span>
              </button>

              {/* iPhones cannot put a web page in fullscreen: no button there rather than one that does nothing. */}
              {document.fullscreenEnabled && (
                <button
                  data-testid="fullscreen-btn"
                  onClick={toggleFullscreen}
                  className={`tactile-btn p-2.5 rounded-2xl ${glass}`}
                  aria-label="Toggle Fullscreen"
                  title="Fullscreen Mode"
                >
                  {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
              )}
            </div>
          </header>

          {/* Main 2-Column Game Stage (Responsive for TV, Laptop, iPad, and Half-Screen!) */}
          <div className="shrink-0 console:shrink console:flex-1 grid grid-cols-12 gap-4 console:min-h-0">
            {/* LEFT COLUMN: Arcade Join Ticket + Live Character Stage */}
            <div className="col-span-12 md:col-span-5 lg:col-span-4 flex flex-col gap-3.5 console:min-h-0">
              {/* Glowing Nintendo Arcade Join Ticket */}
              <div className={`shrink-0 rounded-[2rem] p-4 flex items-center gap-4 relative overflow-hidden ${glass}`}>
                <div className="qr-bezel p-2 rounded-2xl shrink-0">
                  {qrDataUrl ? (
                    <img src={qrDataUrl} alt="Scan to join PLAYCAST" className="w-28 h-28 xl:w-36 xl:h-36 rounded-xl block" />
                  ) : (
                    <div className="w-28 h-28 xl:w-36 xl:h-36 flex items-center justify-center text-slate-500 text-xs font-black">
                      Loading QR…
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-emerald-500 text-slate-950 shadow mb-1.5">
                    <Wifi className="w-3 h-3" />
                    <span>Scan With Phones</span>
                  </div>
                  <div className="text-[11px] font-black uppercase tracking-widest opacity-80">Room Code</div>

                  {/* 4 Chunky Arcade Letter Tiles! */}
                  <div data-testid="room-code" className="flex items-center gap-1.5 my-1.5" aria-label={room.code}>
                    {codeChars.map((ch, idx) => (
                      <span
                        key={idx}
                        className="code-tile font-arcade text-2xl xl:text-3xl w-9 h-11 xl:w-11 xl:h-12 rounded-xl flex items-center justify-center"
                      >
                        {ch}
                      </span>
                    ))}
                  </div>

                  <div
                    className={`text-[11px] leading-tight break-all px-2.5 py-1 rounded-xl font-extrabold border ${
                      isLight
                        ? 'bg-sky-100/90 border-sky-300 text-sky-900'
                        : 'bg-black/35 border-white/15 text-amber-200'
                    }`}
                    title={room.joinUrl}
                  >
                    {room.joinUrl.replace(/^https?:\/\//, '')}
                  </div>
                </div>
              </div>

              {/* LIVE CHARACTER STAGE (Replaces boring SaaS Open-Seat Table!) */}
              <div
                data-testid="tv-players-card"
                className={`console:flex-1 rounded-[2rem] p-4 flex flex-col justify-between gap-2 console:min-h-0 relative overflow-hidden ${glass}`}
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl btn-3d-sky !transform-none !shadow flex items-center justify-center">
                      <Users className="w-4 h-4 text-white" />
                    </div>
                    <h2 className="font-display font-bold text-lg">
                      Players ({room.players.length}/{room.maxPlayers})
                    </h2>
                  </div>
                  <span
                    className={`text-[11px] font-black px-3 py-1 rounded-full flex items-center gap-1.5 border-2 shadow-sm ${
                      room.players.length >= 2
                        ? 'bg-emerald-400 text-slate-950 border-white'
                        : room.players.length === 1
                        ? 'bg-sky-400 text-slate-950 border-white'
                        : 'bg-amber-400/25 text-amber-200 border-amber-300/50'
                    }`}
                  >
                    {room.players.length >= 1 && <CheckCircle2 className="w-3.5 h-3.5" />}
                    <span>
                      {room.players.length >= 2
                        ? 'Ready to Play!'
                        : room.players.length === 1
                        ? 'Solo Practice Ready!'
                        : '1P Practice · 2–8P Party'}
                    </span>
                  </span>
                </div>

                {/* Stage Floor Area: Joined Players Stand & Bounce Proudly! */}
                {room.players.length === 0 ? (
                  <div className="console:flex-1 flex flex-col items-center justify-center text-center px-3 py-3 gap-3">
                    <div className="flex items-center -space-x-3 animate-bounce-soft">
                      <PlayerAvatar avatarId="joy" hatId="santa" color="#E63946" size={58} />
                      <PlayerAvatar avatarId="frosty" hatId="antlers" color="#2563EB" size={64} />
                      <PlayerAvatar avatarId="penguin" hatId="crown" color="#F59E0B" size={58} />
                    </div>
                    <div>
                      <div className="font-display text-xl font-bold game-stroke-sm">Grab Your Phones!</div>
                      <p className="text-xs font-bold opacity-85 mt-1 max-w-[260px] leading-relaxed">
                        Scan the QR code with 2–8 iPhones or Androids to hop onto the stage and start playing!
                      </p>
                    </div>
                    <button
                      onClick={() => {
                        emitControl('control:add_bot');
                        setTimeout(() => emitControl('control:add_bot'), 120);
                      }}
                      className="tactile-btn btn-3d-gold px-4 py-2 rounded-2xl font-display font-bold text-xs flex items-center gap-1.5"
                    >
                      <Bot className="w-4 h-4" />
                      <span>Quick Demo: Add 2 AI Players</span>
                    </button>
                  </div>
                ) : (
                  <div className="console:flex-1 console:overflow-y-auto pr-1 grid grid-cols-2 gap-2.5 content-start py-1">
                    {room.players.map((p) => (
                      <div
                        key={p.id}
                        className="relative rounded-2xl p-2.5 border-2 flex items-center gap-2.5 animate-pop-in shadow-lg"
                        style={{
                          background: isLight
                            ? `linear-gradient(145deg, #FFFFFF 0%, ${p.colorLight}45 100%)`
                            : `linear-gradient(145deg, ${p.color}38 0%, rgba(15,23,42,0.78) 100%)`,
                          borderColor: `${p.color}cc`,
                          boxShadow: `0 4px 0 ${p.colorDark}88, 0 8px 18px rgba(0,0,0,0.28)`,
                        }}
                      >
                        <PlayerAvatar avatarId={p.avatarId} hatId={p.hatId} color={p.color} size={48} bounce={p.connected} />
                        <div className="min-w-0 flex-1">
                          <div className="font-display font-bold text-sm truncate flex items-center gap-1">
                            <span>{p.name}</span>
                            {p.isVip && <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                          </div>
                          <div className="text-[11px] font-extrabold opacity-85 flex items-center gap-1.5 mt-0.5">
                            <span
                              className={`w-2 h-2 rounded-full ${
                                p.connected ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]' : 'bg-rose-400'
                              }`}
                            />
                            <span className="truncate">
                              {p.isBot ? 'AI Star' : p.connected ? (p.isVip ? 'VIP Remote' : 'Ready!') : 'Rejoining'}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}

                    {/* Helpful 1-Player Solo Practice Callout right inside the stage! */}
                    {room.players.length === 1 && (
                      <div className="col-span-2 mt-2 rounded-2xl p-3.5 bg-emerald-500/20 border-2 border-emerald-300/60 text-center space-y-2 animate-pop-in">
                        <div className="font-display font-bold text-sm text-emerald-200">
                          Want to warm up solo right now?
                        </div>
                        <button
                          onClick={() => setLobbyTab('practice')}
                          className="tactile-btn btn-3d-emerald w-full py-2.5 px-4 rounded-xl font-display font-bold text-sm flex items-center justify-center gap-2"
                        >
                          <Target className="w-4 h-4" />
                          <span>Practice Any Game Solo!</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Compact Glowing Controller Dock Strip for Remaining Open Seats */}
                {emptySeats > 0 && (
                  <div className="pt-2.5 mt-1 border-t border-white/15 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black uppercase tracking-wider opacity-75">
                      +{emptySeats} Open {emptySeats === 1 ? 'Spot' : 'Spots'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {Array.from({ length: 8 }).map((_, i) => {
                        const filled = i < room.players.length;
                        return (
                          <span
                            key={i}
                            className={`w-5 h-5 rounded-full text-[9px] font-black flex items-center justify-center border transition ${
                              filled
                                ? 'border-white text-white shadow'
                                : isLight
                                ? 'border-slate-300 bg-white/70 text-slate-500'
                                : 'border-white/25 bg-white/8 text-white/55'
                            }`}
                            style={filled ? { backgroundColor: room.players[i].color } : undefined}
                          >
                            {i + 1}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT COLUMN: Full-Color Nintendo Game Select Stage */}
            <div
              data-testid="tv-game-select"
              className={`col-span-12 md:col-span-7 lg:col-span-8 rounded-[2rem] p-3 sm:p-4 xl:p-5 flex flex-col console:min-h-0 ${glass}`}
            >
              {/* Big Chunky Game Mode Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 mb-3.5">
                <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                  <button
                    data-testid="lobby-tab-modes"
                    onClick={() => setLobbyTab('modes')}
                    className={`tactile-btn flex-1 sm:flex-none flex items-center justify-center gap-2 px-3 sm:px-4 py-2.5 rounded-2xl font-display font-bold text-sm whitespace-nowrap transition ${
                      lobbyTab === 'modes'
                        ? 'btn-3d-primary text-white'
                        : isLight
                        ? 'bg-white/85 border-2 border-slate-200 text-slate-700'
                        : 'bg-white/12 border-2 border-white/20 text-white/85'
                    }`}
                  >
                    <Sparkles className="w-4 h-4 shrink-0" />
                    <span className="sm:hidden">Party Modes</span>
                    <span className="hidden sm:inline">Christmas &amp; Party Modes</span>
                  </button>
                  <button
                    data-testid="lobby-tab-games"
                    onClick={() => setLobbyTab('games')}
                    className={`tactile-btn flex-1 sm:flex-none flex items-center justify-center gap-2 px-3 sm:px-4 py-2.5 rounded-2xl font-display font-bold text-sm whitespace-nowrap transition ${
                      lobbyTab === 'games'
                        ? 'btn-3d-sky text-white'
                        : isLight
                        ? 'bg-white/85 border-2 border-slate-200 text-slate-700'
                        : 'bg-white/12 border-2 border-white/20 text-white/85'
                    }`}
                  >
                    <Gamepad2 className="w-4 h-4 shrink-0" />
                    <span className="sm:hidden">All {GAMES.length} Games</span>
                    <span className="hidden sm:inline">All {GAMES.length} Games Library</span>
                  </button>
                  <button
                    data-testid="practice-tab-btn"
                    onClick={() => setLobbyTab('practice')}
                    className={`tactile-btn flex-1 sm:flex-none flex items-center justify-center gap-2 px-3 sm:px-4 py-2.5 rounded-2xl font-display font-bold text-sm whitespace-nowrap transition ${
                      lobbyTab === 'practice'
                        ? 'btn-3d-emerald'
                        : isLight
                        ? 'bg-emerald-50 border-2 border-emerald-300 text-emerald-900'
                        : 'bg-emerald-500/20 border-2 border-emerald-300/50 text-emerald-200'
                    }`}
                  >
                    <Target className="w-4 h-4 shrink-0" />
                    <span>Practice Mode</span>
                  </button>
                </div>

                <div
                  className={`hidden xl:inline-flex items-center gap-1.5 text-xs font-extrabold px-3 py-1.5 rounded-full border-2 ${
                    isLight
                      ? 'bg-amber-100 border-amber-300 text-amber-900'
                      : 'bg-amber-400/20 border-amber-300/45 text-amber-200'
                  }`}
                >
                  <Crown className="w-3.5 h-3.5 text-amber-400" />
                  <span>Player 1 (VIP) can pick modes from their phone</span>
                </div>
              </div>

              {/* TAB 1: FEATURED STUDIO-ILLUSTRATED PARTY MODES */}
              {lobbyTab === 'modes' && (
                <div className="console:flex-1 console:overflow-y-auto console:pr-1 flex flex-col gap-3.5">
                  {/* Hero Cover-Art Poster: North Pole Star Trail */}
                  <div className="relative shrink-0 overflow-hidden rounded-[1.75rem] p-5 xl:p-6 text-white shadow-2xl flex flex-col xl:flex-row items-start xl:items-center justify-between gap-4 border-[3px] border-amber-200/80">
                    {/* Genuine Pixar/Nintendo Studio Key Art */}
                    <img
                      src="/art/hero-board-banner.jpg"
                      alt=""
                      aria-hidden="true"
                      className="absolute inset-0 w-full h-full object-cover object-right"
                    />
                    <div
                      className="absolute inset-0"
                      style={{
                        background:
                          'linear-gradient(95deg, rgba(136,19,55,0.92) 0%, rgba(153,27,27,0.78) 48%, rgba(153,27,27,0.18) 100%)',
                      }}
                    />

                    <div className="relative z-10 max-w-lg">
                      <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-300 text-slate-950 text-[11px] font-black uppercase tracking-wider mb-2 shadow">
                        <GoldStarSvg size={14} />
                        <span>Signature Holiday Board · 2–8 Players</span>
                      </div>
                      <h2 className="font-arcade text-2xl xl:text-3xl leading-tight game-stroke-lg">
                        North Pole Star Trail
                      </h2>
                      <p className="text-xs xl:text-sm text-amber-50 mt-1.5 font-bold leading-snug game-stroke-sm">
                        Shake phones to roll 3D dice across our illustrated snowy island, battle in surprise minigames every turn, and race for Golden Stars!
                      </p>
                    </div>

                    <div className="relative z-10 flex flex-wrap gap-2.5 shrink-0">
                      {[5, 8, 12].map((turns) => (
                        <button
                          key={turns}
                          onClick={() => emitControl('control:start_board', { maxTurns: turns })}
                          className="tactile-btn btn-3d-white px-4 py-3 rounded-2xl font-display font-bold text-sm flex items-center gap-1.5"
                        >
                          <Dice5 className="w-4 h-4 text-rose-600" />
                          <span>{turns} Turns</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* 4 Vibrant Box-Art Grand Prix Cups */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <h3 className="font-display font-bold text-lg flex items-center gap-2">
                        <TrophyCrestSvg size={26} />
                        <span>5-Game Holiday Grand Prix Cups</span>
                      </h3>
                      <button
                        onClick={() => emitControl('control:start_shuffle')}
                        className="tactile-btn btn-3d-purple flex items-center gap-1.5 px-4 py-2 rounded-2xl font-display font-bold text-xs"
                      >
                        <Shuffle className="w-3.5 h-3.5" />
                        <span>Endless Party Shuffle</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
                      {CUPS.map((cup) => (
                        <button
                          key={cup.id}
                          onClick={() => emitControl('control:start_cup', { cupId: cup.id })}
                          style={{ background: CUP_POSTER_BG[cup.id] ?? CUP_POSTER_BG.ultimate_mix }}
                          className="cartridge-card text-left p-4 rounded-[1.5rem] text-white flex items-start gap-3.5 overflow-hidden"
                        >
                          {/* Subtle glossy diagonal top highlight */}
                          <div className="absolute -top-10 -right-10 w-28 h-28 rounded-full bg-white/15 blur-xl pointer-events-none" />
                          <div className="w-14 h-14 rounded-2xl bg-black/25 border-2 border-white/40 flex items-center justify-center shrink-0 shadow-lg">
                            <CupEmblemSvg cupId={cup.id} size={46} />
                          </div>
                          <div className="min-w-0 flex-1 relative z-10">
                            <div className="font-display font-bold text-base leading-tight game-stroke-sm">
                              {cup.title}
                            </div>
                            <div className="text-xs text-white/90 font-semibold mt-0.5">{cup.subtitle}</div>
                            <div className="flex flex-wrap gap-1.5 mt-2">
                              {cup.games.map((gid) => (
                                <span
                                  key={gid}
                                  className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-lg font-extrabold bg-black/30 border border-white/25 text-white"
                                >
                                  <GameEmblem gameId={gid} size={14} />
                                  <span>{GAME_MAP[gid].title.split(' ')[0]}</span>
                                </span>
                              ))}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Quick Jump Favorites Cartridges */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <h3 className="font-display font-bold text-base flex items-center gap-1.5">
                        <Zap className="w-4 h-4 text-amber-400" />
                        <span>Instant Favorites</span>
                      </h3>
                      <button
                        onClick={() => setLobbyTab('games')}
                        className={`text-xs font-black hover:underline ${isLight ? 'text-blue-700' : 'text-amber-300'}`}
                      >
                        Browse all {GAMES.length} games →
                      </button>
                    </div>
                    <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5">
                      {(['bowling', 'tennis', 'snowball', 'bumper'] as GameId[]).map((gid) => {
                        const g = GAME_MAP[gid];
                        return (
                          <button
                            key={gid}
                            onClick={() => emitControl('control:start_game', { gameId: gid })}
                            style={{ background: GAME_POSTER_BG[gid] }}
                            className="cartridge-card p-3 rounded-2xl text-white text-left flex items-center gap-2.5"
                          >
                            <div className="w-11 h-11 rounded-xl bg-white/20 border border-white/40 flex items-center justify-center shrink-0">
                              <GameEmblem gameId={gid} size={36} />
                            </div>
                            <div className="min-w-0">
                              <div className="font-display font-bold text-sm truncate game-stroke-sm">{g.title}</div>
                              <div className="text-[11px] font-black text-amber-200 flex items-center gap-1 mt-0.5">
                                <Play className="w-2.5 h-2.5 fill-current" />
                                <span>{g.supportsMotion ? 'Wii Motion' : 'Play Now'}</span>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: ALL 21 COLORFUL GAME CARTRIDGE POSTERS */}
              {lobbyTab === 'games' && (
                <div className="console:flex-1 flex flex-col console:min-h-0">
                  {/* Chunky Category Filter Pills */}
                  <div className="flex flex-wrap gap-2 mb-3">
                    <button
                      onClick={() => setActiveCategory('all')}
                      className={`tactile-btn px-4 py-1.5 rounded-2xl text-xs font-black transition flex items-center gap-1.5 ${
                        activeCategory === 'all'
                          ? 'btn-3d-gold !shadow !transform-none'
                          : isLight
                          ? 'bg-white/85 border-2 border-slate-200 text-slate-700'
                          : 'bg-white/12 border-2 border-white/20 text-white/90'
                      }`}
                    >
                      <Gamepad2 className="w-3.5 h-3.5" />
                      <span>All {GAMES.length} Games</span>
                    </button>
                    {(['sports', 'party', 'skill', 'holiday'] as GameCategory[]).map((cat) => (
                      <button
                        key={cat}
                        onClick={() => setActiveCategory(cat)}
                        className={`tactile-btn px-4 py-1.5 rounded-2xl text-xs font-black transition flex items-center gap-1.5 ${
                          activeCategory === cat
                            ? 'btn-3d-gold !shadow !transform-none'
                            : isLight
                            ? 'bg-white/85 border-2 border-slate-200 text-slate-700'
                            : 'bg-white/12 border-2 border-white/20 text-white/90'
                        }`}
                      >
                        {categoryIcon(cat)}
                        <span>{CATEGORY_LABELS[cat].label}</span>
                      </button>
                    ))}
                  </div>

                  {/* Vivid Full-Color 20-Game Cartridge Grid */}
                  <div
                    data-testid="tv-game-grid"
                    className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 auto-rows-max gap-3 console:overflow-y-auto console:pr-1 console:flex-1 content-start pb-2"
                  >
                    {filteredGames.map((g) => (
                      <button
                        key={g.id}
                        data-testid={`game-card-${g.id}`}
                        onClick={() => emitControl('control:start_game', { gameId: g.id })}
                        style={{ background: GAME_POSTER_BG[g.id] }}
                        className="cartridge-card group text-left p-3.5 rounded-[1.5rem] text-white flex flex-col justify-between gap-2 min-h-[164px] overflow-hidden"
                      >
                        {/* Glossy light orb behind artwork */}
                        <div className="absolute -top-8 -left-8 w-28 h-28 rounded-full bg-white/20 blur-xl pointer-events-none" />

                        <div className="relative z-10 flex items-start justify-between gap-2">
                          <div className="w-14 h-14 rounded-2xl bg-black/25 border-2 border-white/45 flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                            <GameEmblem gameId={g.id} size={46} />
                          </div>
                          {g.supportsMotion && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-300 text-slate-950 shadow">
                              <Smartphone className="w-2.5 h-2.5" />
                              <span>MOTION</span>
                            </span>
                          )}
                        </div>

                        <div className="relative z-10">
                          <div className="font-display font-bold text-base leading-tight game-stroke-sm">
                            {g.title}
                          </div>
                          <div className="text-[11px] text-white/85 font-semibold mt-0.5 line-clamp-2 leading-snug">
                            {g.subtitle}
                          </div>
                        </div>

                        <div className="relative z-10 flex items-center justify-between text-[11px] font-black pt-2 border-t border-white/25">
                          <span className="text-white/85">2–8 Players</span>
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white text-slate-950 shadow">
                            <Play className="w-2.5 h-2.5 fill-current" /> Play
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB 3: SOLO & WARM-UP PRACTICE MODE (1–8 PLAYERS, 3-MIN FREE PRACTICE!) */}
              {lobbyTab === 'practice' && (
                <div className="flex-1 flex flex-col min-h-0 gap-3">
                  {/* Practice Training Header Banner */}
                  <div className="shrink-0 rounded-[1.5rem] p-4 bg-gradient-to-r from-emerald-600 via-teal-600 to-sky-600 text-white border-2 border-emerald-200/75 shadow-xl flex flex-col xl:flex-row items-start xl:items-center justify-between gap-3">
                    <div>
                      <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-amber-300 text-slate-950 text-[10px] font-black uppercase tracking-wider mb-1">
                        <Target className="w-3 h-3" />
                        <span>Solo &amp; Warm-Up Training · 1–8 Players</span>
                      </div>
                      <h2 className="font-arcade text-2xl leading-tight game-stroke-sm">
                        Practice Any Game (Even Solo!)
                      </h2>
                      <p className="text-xs text-emerald-50 font-bold mt-0.5">
                        3-minute relaxed sessions · Auto Practice Coach partner if solo · Instant Restart · Won&apos;t affect Party scores!
                      </p>
                    </div>
                    {room.players.length === 0 && (
                      <div className="px-3.5 py-2 rounded-xl bg-black/30 border border-white/30 text-xs font-black shrink-0">
                        Scan the QR code with 1 phone to start!
                      </div>
                    )}
                  </div>

                  {/* All 20 Games Practice Cartridge Grid */}
                  <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 auto-rows-max gap-3 overflow-y-auto pr-1 flex-1 content-start pb-2">
                    {GAMES.map((g) => (
                      <button
                        key={g.id}
                        data-testid={`practice-card-${g.id}`}
                        onClick={() => emitControl('control:start_practice', { gameId: g.id })}
                        style={{ background: GAME_POSTER_BG[g.id] }}
                        className="cartridge-card group text-left p-3.5 rounded-[1.5rem] text-white flex flex-col justify-between gap-2 min-h-[158px] overflow-hidden"
                      >
                        <div className="absolute -top-8 -left-8 w-28 h-28 rounded-full bg-white/20 blur-xl pointer-events-none" />
                        <div className="relative z-10 flex items-start justify-between gap-2">
                          <div className="w-13 h-13 p-1 rounded-2xl bg-black/25 border-2 border-white/45 flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                            <GameEmblem gameId={g.id} size={42} />
                          </div>
                          <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-300 text-slate-950 shadow">
                            <Target className="w-2.5 h-2.5" />
                            <span>{g.supportsMotion ? 'MOTION DRILL' : '1–8P DRILL'}</span>
                          </span>
                        </div>
                        <div className="relative z-10">
                          <div className="font-display font-bold text-base leading-tight game-stroke-sm">
                            {g.title}
                          </div>
                          <div className="text-[11px] text-white/85 font-semibold mt-0.5 line-clamp-2 leading-snug">
                            {g.controlsSummary}
                          </div>
                        </div>
                        <div className="relative z-10 flex items-center justify-between text-[11px] font-black pt-2 border-t border-white/25">
                          <span className="text-emerald-200">3-Min Practice</span>
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-300 text-slate-950 shadow">
                            <Play className="w-2.5 h-2.5 fill-current" /> Practice
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =================================================== */}
      {/* PHASE 2: CUP INTRO SPLASH                           */}
      {/* =================================================== */}
      {room.phase === 'cup_intro' && room.cup && (
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center p-8 text-center gap-6">
          <div className={`max-w-3xl w-full rounded-[2rem] p-8 ${glass} animate-pop-in`}>
            <div className="flex justify-center mb-3 animate-bounce-soft">
              <TrophyCrestSvg size={88} />
            </div>
            <h1 className="font-arcade text-4xl md:text-5xl game-stroke-lg">{room.cup.title}</h1>
            <p className="opacity-90 mt-2 text-base md:text-lg font-bold">
              5 Back-to-Back Events · Event #5 awards <span className="text-amber-300 font-black">1.5x Finale Points</span>!
            </p>

            <div className="grid grid-cols-5 gap-3 my-7">
              {room.cup.gameIds.map((gid, idx) => {
                const g = GAME_MAP[gid];
                return (
                  <div
                    key={gid}
                    style={{ background: GAME_POSTER_BG[gid] }}
                    className="p-3 rounded-2xl border-2 border-white/45 text-white flex flex-col items-center gap-2 shadow-xl"
                  >
                    <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-amber-300 text-slate-950">
                      #{idx + 1}
                    </span>
                    <GameEmblem gameId={gid} size={46} />
                    <span className="font-display font-bold text-xs leading-tight game-stroke-sm">{g.title}</span>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-center gap-4">
              <button
                onClick={() => emitControl('control:continue')}
                className="tactile-btn btn-3d-primary px-10 py-4 rounded-2xl text-white font-display font-bold text-2xl flex items-center gap-2.5"
              >
                <Rocket className="w-6 h-6" />
                <span>Start Event #1!</span>
              </button>
              <button
                onClick={() => emitControl('control:return_lobby')}
                className="tactile-btn px-6 py-4 rounded-2xl bg-white/15 hover:bg-white/25 font-extrabold border-2 border-white/25"
              >
                Back
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================== */}
      {/* PHASE 3: ILLUSTRATED NORTH POLE BOARD               */}
      {/* =================================================== */}
      {room.phase === 'board' && room.board && (
        <BoardView
          board={room.board}
          players={room.players}
          theme={theme}
          onReturnLobby={() => emitControl('control:return_lobby')}
        />
      )}

      {/* =================================================== */}
      {/* PHASE 4: GAME INTRO + ACTIVE 60FPS GAME STAGE       */}
      {/* =================================================== */}
      {(room.phase === 'game_intro' || room.phase === 'playing') && gameSnap && (
        <div className="relative z-10 flex-1 flex flex-col p-4 gap-3 min-h-0">
          {/* Sleek Arcade Top HUD */}
          <div className={`flex items-center justify-between px-4 py-2 rounded-2xl ${glass}`}>
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border-2 border-white/40 shadow"
                style={{ background: GAME_POSTER_BG[gameSnap.gameId] }}
              >
                <GameEmblem gameId={gameSnap.gameId} size={34} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="font-display font-bold text-xl leading-none truncate game-stroke-sm">
                    {GAME_MAP[gameSnap.gameId]?.title}
                  </h2>
                  {room.mode === 'practice' && (
                    <span
                      data-testid="practice-hud-badge"
                      className="px-2.5 py-0.5 rounded-full bg-emerald-400 text-slate-950 text-[10px] font-black uppercase tracking-wider shadow shrink-0"
                    >
                      Practice Mode
                    </span>
                  )}
                  {room.mode === 'coop' && (
                    <span
                      data-testid="coop-hud-badge"
                      className="px-2.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black uppercase tracking-wider shadow shrink-0"
                    >
                      Co-Op · {room.players.length}P
                    </span>
                  )}
                </div>
                <p className="text-xs font-bold opacity-85 mt-0.5 truncate">{gameSnap.hudMessage}</p>
              </div>
            </div>

            {/* Live Top Scores Strip */}
            <div className="hidden xl:flex items-center gap-2">
              {[...room.players]
                .sort((a, b) => (gameSnap.scores[b.id] ?? 0) - (gameSnap.scores[a.id] ?? 0))
                .slice(0, 5)
                .map((p, idx) => (
                  <div
                    key={p.id}
                    className={`flex items-center gap-1.5 pl-1.5 pr-3 py-1 rounded-full border-2 text-xs font-black ${
                      idx === 0
                        ? 'bg-amber-400/25 border-amber-300'
                        : isLight
                        ? 'bg-white/90 border-slate-200'
                        : 'bg-black/30 border-white/20'
                    }`}
                  >
                    <PlayerAvatar avatarId={p.avatarId} hatId={p.hatId} color={p.color} size={24} />
                    <span className="max-w-[68px] truncate">{p.name}</span>
                    <span className="text-amber-400 font-black">{gameSnap.scores[p.id] ?? 0}</span>
                  </div>
                ))}
            </div>

              <div className="flex items-center gap-2 shrink-0">
                {room.mode === 'coop' && (
                  <>
                    <div
                      data-testid="coop-loop-stage-pill"
                      className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-2xl bg-rose-600/35 border border-rose-300/45 font-display font-black text-xs text-amber-200"
                    >
                      <span>LOOP {Number(gameSnap.state.loop ?? 1)}</span>
                      <span className="opacity-60">·</span>
                      <span>
                        STG {Number(gameSnap.state.stage ?? 1)}/{Number(gameSnap.state.maxStages ?? 4)}
                      </span>
                    </div>
                    <div
                      data-testid="coop-continues-pill"
                      className="hidden md:flex items-center gap-1 px-2.5 py-1.5 rounded-2xl bg-amber-400/20 border border-amber-300/45 font-display font-black text-xs text-amber-300"
                      title="Squad Continues Remaining"
                    >
                      <Zap className="w-3.5 h-3.5" />
                      <span>{Number(gameSnap.state.continuesLeft ?? 0)}</span>
                    </div>
                  </>
                )}
                {room.mode === 'practice' && (
                  <button
                    data-testid="restart-practice-btn"
                    onClick={() => emitControl('control:restart_practice')}
                    className="tactile-btn btn-3d-emerald px-3.5 py-2 rounded-2xl font-display font-bold text-xs flex items-center gap-1.5"
                    title="Restart Practice Drill"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Restart</span>
                  </button>
                )}
                {room.mode === 'coop' && room.phase === 'playing' && (
                  <button
                    type="button"
                    data-testid="tv-quick-save-btn"
                    onClick={() => triggerManualSave(false)}
                    className="tactile-btn btn-3d-gold px-3 py-2 rounded-2xl font-display font-bold text-xs flex items-center gap-1.5"
                    title="Save Co-Op Progress"
                  >
                    <Save className="w-4 h-4" />
                    <span className="hidden sm:inline">Save</span>
                  </button>
                )}
                {room.phase === 'playing' && (
                  <button
                    type="button"
                    data-testid="tv-pause-btn"
                    onClick={() => emitControl('control:toggle_pause')}
                    className={`tactile-btn px-3.5 py-2 rounded-2xl font-display font-bold text-xs flex items-center gap-1.5 ${
                      room.paused || gameSnap.paused ? 'btn-3d-emerald' : 'btn-3d-sky'
                    }`}
                    title="Pause / Resume Game (Shortcut: P or Esc)"
                  >
                    {room.paused || gameSnap.paused ? (
                      <>
                        <Play className="w-4 h-4 fill-current" />
                        <span>Resume</span>
                      </>
                    ) : (
                      <>
                        <Pause className="w-4 h-4" />
                        <span>Pause</span>
                      </>
                    )}
                  </button>
                )}
                <div
                  className={`px-4 py-1.5 rounded-2xl font-display font-bold text-xl flex items-center gap-1.5 shadow-lg ${
                    room.mode !== 'coop' && gameSnap.remaining <= 10
                      ? 'btn-3d-primary !transform-none animate-pulse'
                      : 'btn-3d-gold !shadow-md !transform-none'
                  }`}
                >
                  <Clock className="w-4 h-4" />
                  <span>{room.mode === 'coop' ? formatClock(gameSnap.elapsed) : `${Math.ceil(gameSnap.remaining)}s`}</span>
                </div>
                <button
                  onClick={() => emitControl('control:return_lobby')}
                  className="tactile-btn p-2.5 rounded-2xl bg-white/15 hover:bg-white/25 border-2 border-white/25"
                  title="Exit to Lobby"
                >
                  <Home className="w-5 h-5" />
                </button>
              </div>
            </div>

          {/* 60fps Canvas Stage + Arcade Intro Poster + Co-Op Draft/Continue/Loop Overlays + Pause Overlay */}
          <div className="relative flex-1 min-h-0">
            <GameCanvas snapshot={gameSnap} players={room.players} />

            {room.phase === 'game_intro' && (
              <GameIntroPoster
                room={room}
                gameSnap={gameSnap}
                onStartNow={() => emitControl('control:skip_intro')}
                onExit={() => emitControl('control:return_lobby')}
              />
            )}

            {/* CO-OP ARMORY / MUTATION UPGRADE DRAFT OVERLAY */}
            {room.phase === 'playing' &&
              room.mode === 'coop' &&
              !room.paused &&
              !gameSnap.paused &&
              gameSnap.state.phaseMode === 'upgrade' && (() => {
                const isWacky = gameSnap.gameId === 'quackocalypse';
                const pList = (gameSnap.state.players as Array<{
                  playerId: string;
                  name: string;
                  color: string;
                  upgradeChoices?: Array<{ id: string; title: string; desc: string; accent: string; tag: string }>;
                  pickedUpgradeId?: string | null;
                  perksCount?: number;
                }>) || [];
                const timer = Math.ceil(Number(gameSnap.state.phaseTimer ?? 0));
                const padHints = ['X', 'A', 'B'];
                return (
                  <div
                    data-testid="tv-coop-upgrade-overlay"
                    className="absolute inset-0 z-20 flex flex-col justify-between bg-slate-950/82 backdrop-blur-md rounded-3xl p-4 sm:p-6 overflow-y-auto animate-pop-in"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-amber-300 text-slate-950 text-[11px] font-black uppercase tracking-wider">
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>{isWacky ? 'Wacky Mutation Draft' : 'Tactical Armory Draft'}</span>
                        </div>
                        <h2 className="font-arcade text-2xl sm:text-4xl text-white game-stroke-lg mt-1">
                          {isWacky ? 'CHOOSE 1 MUTATION!' : 'PICK YOUR UPGRADE!'}
                        </h2>
                        <p className="text-xs sm:text-sm font-bold text-amber-100/85">
                          Pick on your Phone, press <strong className="text-amber-300">X / A / B</strong> on your Bluetooth Controller, or click below!
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <div className="px-4 py-2 rounded-2xl btn-3d-gold !transform-none font-arcade text-2xl">
                          {timer}s
                        </div>
                        <button
                          type="button"
                          data-testid="tv-skip-upgrades-btn"
                          onClick={() => emitControl('control:coop_action', { action: 'skip_upgrades' })}
                          className="tactile-btn px-4 py-2.5 rounded-2xl bg-white/15 hover:bg-white/25 border-2 border-white/25 font-display font-bold text-xs sm:text-sm text-white"
                        >
                          Auto-Pick &amp; Go →
                        </button>
                      </div>
                    </div>

                    <div
                      className={`grid gap-3 my-3 flex-1 min-h-0 content-center ${
                        pList.length === 1 ? 'grid-cols-1 max-w-3xl mx-auto w-full' : 'grid-cols-1 lg:grid-cols-2'
                      }`}
                    >
                      {pList.map((pl) => {
                        const picked = pl.pickedUpgradeId;
                        const choices = pl.upgradeChoices ?? [];
                        return (
                          <div
                            key={pl.playerId}
                            className="rounded-2xl p-3 sm:p-4 bg-black/50 border-2 space-y-2.5"
                            style={{ borderColor: picked ? '#34D399' : `${pl.color}aa` }}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className="w-3.5 h-3.5 rounded-full shrink-0"
                                  style={{ backgroundColor: pl.color }}
                                />
                                <span className="font-display font-black text-base text-white truncate">
                                  {pl.name}
                                </span>
                                <span className="text-[11px] font-bold text-white/65">
                                  ({pl.perksCount ?? 0} perks)
                                </span>
                              </div>
                              {picked ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-400 text-slate-950 text-[10px] font-black uppercase">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  <span>Locked In!</span>
                                </span>
                              ) : (
                                <span className="text-[11px] font-black text-amber-300 animate-pulse">
                                  Choosing…
                                </span>
                              )}
                            </div>

                            <div className="grid grid-cols-3 gap-2">
                              {choices.map((card, cIdx) => {
                                const isMine = picked === card.id;
                                return (
                                  <button
                                    key={card.id}
                                    type="button"
                                    disabled={Boolean(picked)}
                                    data-testid={`tv-upgrade-card-${pl.playerId}-${cIdx}`}
                                    onClick={() =>
                                      getSocket().emit('control:local_input', {
                                        playerId: pl.playerId,
                                        packet: { type: 'pick_upgrade', upgradeId: card.id },
                                      })
                                    }
                                    className={`tactile-btn rounded-xl p-2.5 text-left border-2 transition flex flex-col justify-between gap-1.5 ${
                                      isMine
                                        ? 'bg-emerald-500/30 border-emerald-300 ring-2 ring-emerald-300 scale-[1.02]'
                                        : picked
                                        ? 'bg-black/30 border-white/10 opacity-40'
                                        : 'bg-slate-900/90 border-white/25 hover:border-amber-300 hover:bg-slate-800'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-1">
                                      <span
                                        className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded-md text-slate-950"
                                        style={{ backgroundColor: card.accent }}
                                      >
                                        {card.tag}
                                      </span>
                                      <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-white/15 text-amber-200">
                                        {padHints[cIdx] ?? cIdx + 1}
                                      </span>
                                    </div>
                                    <div className="font-display font-black text-xs sm:text-sm text-white leading-tight">
                                      {card.title}
                                    </div>
                                    <div className="text-[10px] sm:text-[11px] font-semibold text-white/80 leading-snug">
                                      {card.desc}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

            {/* CO-OP SQUAD DOWN — ARCADE CONTINUE OVERLAY */}
            {room.phase === 'playing' &&
              room.mode === 'coop' &&
              !room.paused &&
              !gameSnap.paused &&
              gameSnap.state.phaseMode === 'continue_prompt' && (
                <div
                  data-testid="tv-coop-continue-overlay"
                  className="absolute inset-0 z-25 flex items-center justify-center bg-rose-950/82 backdrop-blur-md rounded-3xl p-4 animate-pop-in"
                >
                  <div className="max-w-lg w-full rounded-[2rem] p-6 sm:p-8 glass-dark border-2 border-rose-400/80 text-white text-center space-y-5 shadow-2xl">
                    <div className="inline-flex items-center gap-2 px-4 py-1 rounded-full bg-rose-500 text-white text-xs font-black uppercase tracking-wider animate-pulse">
                      <Zap className="w-4 h-4" />
                      <span>{Number(gameSnap.state.continuesLeft ?? 0)} Tactical Drops Left</span>
                    </div>
                    <div>
                      <h2 className="font-arcade text-4xl sm:text-5xl text-rose-200 game-stroke-lg">SQUAD DOWN!</h2>
                      <p className="text-sm font-bold text-white/90 mt-1.5">
                        Redeploy with full HP &amp; keep ALL weapons &amp; upgrades?
                      </p>
                      <div className="font-arcade text-5xl text-amber-300 mt-3">
                        {Math.max(1, Math.ceil(Number(gameSnap.state.phaseTimer ?? 0)))}
                      </div>
                    </div>
                    <div className="space-y-2.5">
                      <button
                        type="button"
                        data-testid="tv-use-continue-btn"
                        onClick={() => emitControl('control:coop_action', { action: 'use_continue' })}
                        className="tactile-btn btn-3d-emerald w-full py-4 rounded-2xl font-arcade text-2xl tracking-wide flex items-center justify-center gap-2"
                      >
                        <Zap className="w-5 h-5" />
                        <span>USE CONTINUE (A)</span>
                      </button>
                      <button
                        type="button"
                        data-testid="tv-decline-continue-btn"
                        onClick={() => emitControl('control:coop_action', { action: 'decline_continue' })}
                        className="tactile-btn w-full py-3 rounded-2xl bg-white/12 hover:bg-white/20 border-2 border-white/20 font-display font-bold text-sm"
                      >
                        End Run &amp; View Results (B)
                      </button>
                    </div>
                  </div>
                </div>
              )}

            {/* CO-OP LOOP CLEARED — OVERDRIVE VS EXTRACT OVERLAY */}
            {room.phase === 'playing' &&
              room.mode === 'coop' &&
              !room.paused &&
              !gameSnap.paused &&
              gameSnap.state.phaseMode === 'loop_choice' && (
                <div
                  data-testid="tv-coop-loop-overlay"
                  className="absolute inset-0 z-25 flex items-center justify-center bg-slate-950/85 backdrop-blur-md rounded-3xl p-4 animate-pop-in"
                >
                  <div className="max-w-xl w-full rounded-[2rem] p-6 sm:p-8 glass-dark border-2 border-amber-300/80 text-white text-center space-y-5 shadow-2xl">
                    <div className="inline-flex items-center gap-2 px-4 py-1 rounded-full bg-amber-300 text-slate-950 text-xs font-black uppercase tracking-wider">
                      <Trophy className="w-4 h-4" />
                      <span>Boss Defeated · Loop {Number(gameSnap.state.loop ?? 1)} Clear!</span>
                    </div>
                    <div>
                      <h2 className="font-arcade text-3xl sm:text-5xl text-amber-200 game-stroke-lg">
                        SECTOR CLEARED!
                      </h2>
                      <p className="text-sm font-bold text-white/90 mt-2">
                        Keep ALL your weapons &amp; upgrades and push into{' '}
                        <strong className="text-amber-300">Loop {Number(gameSnap.state.loop ?? 1) + 1} Overdrive</strong>{' '}
                        (+1 Continue &amp; Mutated Enemies!) or Extract with Victory!
                      </p>
                    </div>
                    <div className="space-y-2.5 pt-1">
                      <button
                        type="button"
                        data-testid="tv-next-loop-btn"
                        onClick={() => emitControl('control:coop_action', { action: 'next_loop' })}
                        className="tactile-btn btn-3d-primary w-full py-4 rounded-2xl font-arcade text-xl sm:text-2xl tracking-wide flex items-center justify-center gap-2"
                      >
                        <Flame className="w-5 h-5" />
                        <span>ENTER LOOP {Number(gameSnap.state.loop ?? 1) + 1} OVERDRIVE! (A)</span>
                      </button>
                      <button
                        type="button"
                        data-testid="tv-extract-win-btn"
                        onClick={() => emitControl('control:coop_action', { action: 'extract_win' })}
                        className="tactile-btn btn-3d-emerald w-full py-3.5 rounded-2xl font-display font-black text-base flex items-center justify-center gap-2"
                      >
                        <Trophy className="w-4 h-4" />
                        <span>Extract &amp; Save Career Record (B)</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

            {room.phase === 'playing' && (room.paused || gameSnap.paused) && (
              <div
                data-testid="tv-pause-overlay"
                className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/80 backdrop-blur-md rounded-3xl p-4"
              >
                <div className="max-w-md w-full rounded-[2rem] p-6 sm:p-8 glass-dark border-2 border-amber-300/60 text-white text-center space-y-4 shadow-2xl animate-pop-in">
                  <div className="inline-flex items-center gap-2 px-4 py-1 rounded-full bg-amber-300 text-slate-950 text-xs font-black uppercase tracking-wider">
                    <Pause className="w-4 h-4" />
                    <span>Paused</span>
                  </div>
                  <div>
                    <h2 className="font-arcade text-4xl sm:text-5xl tracking-wide game-stroke-lg">GAME PAUSED</h2>
                    <p className="text-sm font-bold text-amber-100/90 mt-1.5">
                      {room.pausedBy || gameSnap.pausedBy
                        ? `Paused by ${room.pausedBy || gameSnap.pausedBy}`
                        : 'Press P, Esc, Start, or tap Resume on any phone to continue'}
                    </p>
                  </div>

                  <div className="space-y-2.5 pt-1">
                    <button
                      type="button"
                      data-testid="tv-resume-btn"
                      onClick={() => emitControl('control:set_paused', { paused: false })}
                      className="tactile-btn btn-3d-emerald w-full py-3.5 rounded-2xl font-display font-black text-xl flex items-center justify-center gap-2"
                    >
                      <Play className="w-5 h-5 fill-current" />
                      <span>Resume Game</span>
                    </button>

                    {room.mode === 'coop' && (
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          data-testid="tv-pause-save-btn"
                          onClick={() => triggerManualSave(false)}
                          className="tactile-btn btn-3d-gold py-3 rounded-2xl font-display font-black text-sm flex items-center justify-center gap-1.5"
                        >
                          <Save className="w-4 h-4" />
                          <span>Save Run</span>
                        </button>
                        <button
                          type="button"
                          data-testid="tv-pause-save-exit-btn"
                          onClick={() => triggerManualSave(true)}
                          className="tactile-btn btn-3d-sky py-3 rounded-2xl font-display font-black text-sm flex items-center justify-center gap-1.5"
                        >
                          <Save className="w-4 h-4" />
                          <span>Save &amp; Exit</span>
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      data-testid="tv-pause-restart-btn"
                      onClick={() => emitControl('control:restart_game')}
                      className="tactile-btn w-full py-3 rounded-2xl bg-white/12 hover:bg-white/20 border-2 border-white/25 font-display font-bold text-base flex items-center justify-center gap-2"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>Restart {room.mode === 'coop' ? 'Mission' : 'Game'}</span>
                    </button>

                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => emitControl('control:set_muted', { muted: !room.muted })}
                        className="tactile-btn py-3 rounded-2xl bg-white/12 hover:bg-white/20 border-2 border-white/20 font-bold text-sm flex items-center justify-center gap-1.5"
                      >
                        {room.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                        <span>{room.muted ? 'Unmute' : 'Mute'}</span>
                      </button>
                      <button
                        type="button"
                        data-testid="tv-pause-lobby-btn"
                        onClick={() => emitControl('control:return_lobby')}
                        className="tactile-btn py-3 rounded-2xl bg-rose-600/40 hover:bg-rose-600/60 border-2 border-rose-400/50 font-bold text-sm flex items-center justify-center gap-1.5"
                      >
                        <Home className="w-4 h-4" />
                        <span>Exit Lobby</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =================================================== */}
      {/* PHASE 5: GAME / MODE PODIUM RESULTS                 */}
      {/* =================================================== */}
      {(room.phase === 'game_results' || room.phase === 'mode_results') && (
        <PodiumView
          theme={theme}
          mode={room.mode}
          gameResults={room.lastGameResults}
          modeResults={room.modeResults}
          cup={room.cup}
          board={room.board}
          onContinue={() => emitControl('control:continue')}
          onReplay={() => emitControl('control:replay')}
          onEndShuffle={() => emitControl('control:end_shuffle')}
          onLobby={() => emitControl('control:return_lobby')}
        />
      )}
    </div>
  );
};
