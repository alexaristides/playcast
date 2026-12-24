import React, { useEffect, useMemo, useState } from 'react';
import { CUPS } from '@shared/cups';
import { CATEGORY_LABELS, GAME_MAP, GAMES } from '@shared/games';
import type {
  GameCategory,
  GameId,
  GameSnapshot,
  LobbyReactionEvent,
  PartyTheme,
  RoomSnapshot,
} from '@shared/types';
import {
  Bot,
  CheckCircle2,
  Clock,
  Crown,
  Dice5,
  Gamepad2,
  Home,
  Maximize2,
  Minimize2,
  Play,
  Rocket,
  Shuffle,
  Smartphone,
  Snowflake,
  Sparkles,
  Sun,
  Trophy,
  Tv,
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

export const TvApp: React.FC = () => {
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [gameSnap, setGameSnap] = useState<GameSnapshot | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [activeCategory, setActiveCategory] = useState<'all' | GameCategory>('all');
  const [lobbyTab, setLobbyTab] = useState<'modes' | 'games'>('modes');
  const [errorToast, setErrorToast] = useState<string>('');
  const [reactions, setReactions] = useState<LobbyReactionEvent[]>([]);
  const [showTvGuide, setShowTvGuide] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useWakeLock(true);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowTvGuide(false);
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  // Connect TV socket and create/attach room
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
    };

    const onReaction = (raw: unknown) => {
      const ev = raw as LobbyReactionEvent;
      setReactions((prev) => [...prev.slice(-18), ev]);
      audioEngine.playSfx(ev.kind === 'bell' ? 'bell' : 'pop');
      setTimeout(() => {
        setReactions((prev) => prev.filter((item) => item.id !== ev.id));
      }, 1800);
    };

    const onReconnect = () => {
      const savedCode = sessionStorage.getItem('playcast_tv_room') || undefined;
      if (savedCode) {
        socket.emit('host:create_room', { preferredCode: savedCode, originUrl: window.location.origin });
      }
    };

    socket.on('room:state', onRoomState);
    socket.on('game:state', onGameState);
    socket.on('lobby:reaction', onReaction);
    socket.on('connect', onReconnect);

    createOrAttach();

    const unlockAudio = () => audioEngine.unlock();
    window.addEventListener('pointerdown', unlockAudio, { once: true });

    return () => {
      socket.off('connect', onReconnect);
      socket.off('room:state', onRoomState);
      socket.off('game:state', onGameState);
      socket.off('lobby:reaction', onReaction);
      window.removeEventListener('pointerdown', unlockAudio);
      audioEngine.stopLobbyBgm();
    };
  }, []);

  // Fetch crisp QR code whenever joinUrl changes
  useEffect(() => {
    if (!room?.joinUrl) return;
    fetch(`/api/qr?url=${encodeURIComponent(room.joinUrl)}`)
      .then((r) => r.json())
      .then((data) => {
        if (data?.dataUrl) setQrDataUrl(data.dataUrl);
      })
      .catch(() => {});
  }, [room?.joinUrl]);

  // Subtle background chimes in lobby when unmuted
  useEffect(() => {
    if (room?.phase === 'lobby' && !room.muted) {
      audioEngine.startLobbyBgm();
    } else {
      audioEngine.stopLobbyBgm();
    }
  }, [room?.phase, room?.muted]);

  const showError = (msg: string) => {
    setErrorToast(msg);
    setTimeout(() => setErrorToast(''), 3500);
  };

  const emitControl = (event: string, payload?: Record<string, unknown>) => {
    audioEngine.unlock();
    getSocket().emit(event, payload ?? {}, (resp?: { ok?: boolean; error?: string }) => {
      if (resp && resp.ok === false && resp.error) {
        showError(resp.error);
      }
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
    if (cat === 'sports') return <Trophy className="w-3.5 h-3.5" />;
    if (cat === 'party') return <Zap className="w-3.5 h-3.5" />;
    if (cat === 'skill') return <Sparkles className="w-3.5 h-3.5" />;
    return <Snowflake className="w-3.5 h-3.5" />;
  };

  if (!room) {
    return (
      <div className={`h-screen w-screen flex items-center justify-center ${themeClass}`}>
        <div className="text-center flex flex-col items-center gap-4">
          <div className="animate-bounce-soft">
            <BrandCrest theme="christmas" size={84} />
          </div>
          <h1 className="font-display text-4xl font-black tracking-tight">Launching PLAYCAST…</h1>
          <p className="opacity-70 text-sm font-medium">Preparing your Living Room Party Console</p>
        </div>
      </div>
    );
  }

  return (
    <div className={`relative h-screen w-screen overflow-hidden flex flex-col ${themeClass}`}>
      <AmbientBackdrop theme={theme} />

      {/* Error Toast */}
      {errorToast && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-50 px-6 py-3 rounded-2xl bg-rose-600 text-white font-bold shadow-2xl border border-rose-300 animate-pop-in">
          {errorToast}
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
            <div className="drop-shadow-[0_6px_14px_rgba(0,0,0,0.4)]">
              <ReactionBadgeSvg kind={ev.kind} size={52} />
            </div>
            <span
              className="mt-1 px-2.5 py-0.5 rounded-full text-xs font-extrabold text-white shadow-lg border border-white/40"
              style={{ backgroundColor: ev.color }}
            >
              {ev.playerName}
            </span>
          </div>
        ))}
      </div>

      {/* TV Setup & Casting Guide Modal */}
      {showTvGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-6">
          <div className="max-w-2xl w-full rounded-[2rem] p-7 glass-dark text-white border border-white/25 shadow-2xl animate-pop-in space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-400 to-blue-600 flex items-center justify-center shadow-lg border border-white/30">
                  <Tv className="w-6 h-6 text-white" />
                </div>
                <div>
                  <h2 className="font-display text-2xl font-black">Living Room TV &amp; Phone Setup</h2>
                  <p className="text-xs text-slate-300 font-medium">Zero-lag Wii Motion couch play in 30 seconds</p>
                </div>
              </div>
              <button
                onClick={() => setShowTvGuide(false)}
                className="tactile-btn p-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15"
                aria-label="Close TV Guide"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
              <div className="p-4 rounded-2xl bg-white/6 border border-white/12 space-y-1.5">
                <div className="font-display font-black text-amber-300">1. Put PLAYCAST on your TV</div>
                <p className="text-xs text-slate-200 leading-relaxed">
                  <strong>Best:</strong> Plug laptop into TV via HDMI and press Fullscreen, cast via AirPlay / Chromecast, or open{' '}
                  <code className="text-sky-300 font-bold">{room.joinUrl.replace(`/play/${room.code}`, '')}</code> on any Smart TV browser.
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-white/6 border border-white/12 space-y-1.5">
                <div className="font-display font-black text-emerald-300">2. Scan QR with 2–8 Phones</div>
                <p className="text-xs text-slate-200 leading-relaxed">
                  Point any iPhone or Android camera at the TV QR code (or type{' '}
                  <code className="text-amber-300 font-bold">{room.joinUrl}</code>). Tap Allow Motion for real Wii swing &amp; steering controls!
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-white/6 border border-white/12 space-y-1.5">
                <div className="font-display font-black text-sky-300">3. Control Everything from the Couch</div>
                <p className="text-xs text-slate-200 leading-relaxed">
                  Player 1 automatically receives the <strong>VIP TV Remote</strong> on their phone — launch Christmas Board, Cups, or all 20 games from the sofa.
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-white/6 border border-white/12 space-y-1.5">
                <div className="font-display font-black text-rose-300">4. Motion Calibration Built-In</div>
                <p className="text-xs text-slate-200 leading-relaxed">
                  Tap the <strong>Gyro</strong> pill in any phone&apos;s top bar to zero-center tilt, tune swing sensitivity, or toggle Touch Backup at any time.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-white/10">
              <a
                href={`/play/${room.code}`}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-extrabold text-sky-300 hover:underline"
              >
                Open Test Controller Tab → /play/{room.code}
              </a>
              <button
                onClick={() => setShowTvGuide(false)}
                className="tactile-btn btn-3d-gold px-7 py-2.5 rounded-xl font-display font-black text-sm"
              >
                Got It!
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================== */}
      {/* PHASE 1: LIVING ROOM TV LOBBY                       */}
      {/* =================================================== */}
      {room.phase === 'lobby' && (
        <div className="relative z-10 flex-1 flex flex-col p-5 gap-4 min-h-0">
          {/* Top Console Bar */}
          <header className={`flex items-center justify-between px-5 py-3 rounded-[1.75rem] ${glass}`}>
            <div className="flex items-center gap-3.5">
              <BrandCrest theme={theme} size={48} />
              <div>
                <div className="flex items-center gap-2.5">
                  <h1 className="font-display text-2xl md:text-3xl font-black tracking-tight leading-none">PLAYCAST</h1>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-black tracking-wider border ${
                      theme === 'christmas'
                        ? 'bg-rose-500/20 text-rose-300 border-rose-400/40'
                        : theme === 'wii'
                        ? 'bg-sky-500/15 text-sky-700 border-sky-400/40'
                        : 'bg-fuchsia-500/20 text-fuchsia-300 border-fuchsia-400/40'
                    }`}
                  >
                    {theme === 'christmas' ? 'CHRISTMAS EDITION' : theme === 'wii' ? 'WII PLAZA' : 'ARCADE NEON'}
                  </span>
                </div>
                <p className="text-xs md:text-sm opacity-75 font-medium mt-0.5">
                  20 Motion Living Room Games · 2–8 Players · Phones Are Your Wii Controllers
                </p>
              </div>
            </div>

            {/* Theme Switcher + Bot Quick-Fill + Audio + Fullscreen */}
            <div className="flex items-center gap-2">
              <div
                className={`flex items-center p-1 rounded-2xl border ${
                  isLight ? 'bg-slate-200/75 border-slate-300/70' : 'bg-black/25 border-white/12'
                }`}
              >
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
                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition flex items-center gap-1.5 ${
                      theme === id
                        ? 'btn-3d-gold !shadow-md !transform-none'
                        : isLight
                        ? 'text-slate-600 hover:text-slate-950'
                        : 'opacity-70 hover:opacity-100'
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
                className={`tactile-btn flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-extrabold disabled:opacity-40 ${
                  isLight
                    ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-500/40 text-emerald-900'
                    : 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/40 text-emerald-200'
                }`}
                title="Add an AI Bot player to test or fill seats"
              >
                <Bot className="w-4 h-4" />
                <span>+ Bot</span>
              </button>

              {room.players.some((p) => p.isBot) && (
                <button
                  onClick={() => emitControl('control:remove_bot')}
                  className={`tactile-btn px-3 py-2 rounded-xl text-xs font-extrabold border ${
                    isLight
                      ? 'bg-slate-900/5 hover:bg-slate-900/10 border-slate-300'
                      : 'bg-white/10 hover:bg-white/20 border-white/15'
                  }`}
                >
                  - Bot
                </button>
              )}

              <button
                onClick={() => emitControl('control:set_muted', { muted: !room.muted })}
                className={`tactile-btn p-2.5 rounded-xl border ${
                  isLight
                    ? 'bg-slate-900/5 hover:bg-slate-900/10 border-slate-300'
                    : 'bg-white/10 hover:bg-white/20 border-white/15'
                }`}
                aria-label="Toggle Sound"
                title="Toggle TV Sound"
              >
                {room.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>

              <button
                data-testid="tv-guide-btn"
                onClick={() => setShowTvGuide(true)}
                className={`tactile-btn flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-extrabold ${
                  isLight
                    ? 'bg-sky-500/15 hover:bg-sky-500/25 border-sky-500/35 text-sky-900'
                    : 'bg-sky-500/20 hover:bg-sky-500/30 border-sky-400/40 text-sky-200'
                }`}
                title="Connect to TV & Wi-Fi Setup Guide"
              >
                <Tv className="w-4 h-4" />
                <span>TV Setup</span>
              </button>

              <button
                data-testid="fullscreen-btn"
                onClick={toggleFullscreen}
                className={`tactile-btn p-2.5 rounded-xl border ${
                  isLight
                    ? 'bg-slate-900/5 hover:bg-slate-900/10 border-slate-300'
                    : 'bg-white/10 hover:bg-white/20 border-white/15'
                }`}
                aria-label="Toggle Fullscreen"
                title="Fullscreen TV Mode"
              >
                {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
            </div>
          </header>

          {/* Main 2-Column Lobby Workspace */}
          <div className="flex-1 grid grid-cols-12 gap-4 min-h-0">
            {/* LEFT COLUMN: Luminous Apple QR Card + 8-Slot Player Roster */}
            <div className="col-span-12 lg:col-span-4 flex flex-col gap-4 min-h-0">
              {/* Giant Apple-Clean QR Card */}
              <div className={`rounded-[1.75rem] p-4 flex items-center gap-4 relative overflow-hidden ${glass}`}>
                <div className="qr-bezel p-2.5 rounded-2xl shrink-0 relative">
                  {qrDataUrl ? (
                    <img src={qrDataUrl} alt="Scan to join PLAYCAST" className="w-32 h-32 md:w-36 md:h-36 rounded-xl block" />
                  ) : (
                    <div className="w-32 h-32 md:w-36 md:h-36 flex items-center justify-center text-slate-500 text-xs font-bold">
                      Loading QR…
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider bg-emerald-500/20 text-emerald-400 border border-emerald-400/35 mb-1.5">
                    <Wifi className="w-3 h-3" />
                    <span>Scan to Play</span>
                  </div>
                  <div className="text-[11px] opacity-65 font-extrabold tracking-widest uppercase">Room Code</div>
                  <div
                    data-testid="room-code"
                    className={`font-display text-4xl md:text-5xl font-black tracking-[0.16em] leading-none my-1 ${
                      isLight ? 'text-blue-600' : 'text-amber-400 drop-shadow-[0_2px_10px_rgba(251,191,36,0.35)]'
                    }`}
                  >
                    {room.code}
                  </div>
                  <div
                    className={`text-[11px] truncate mt-2 px-2.5 py-1 rounded-lg font-mono font-semibold ${
                      isLight ? 'bg-slate-200/80 text-slate-700' : 'bg-black/30 text-slate-200 border border-white/10'
                    }`}
                    title={room.joinUrl}
                  >
                    {room.joinUrl.replace(/^https?:\/\//, '')}
                  </div>
                </div>
              </div>

              {/* 8-Player Living Room Roster */}
              <div className={`flex-1 rounded-[1.75rem] p-4 flex flex-col min-h-0 ${glass}`}>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-sky-500/20 border border-sky-400/35 flex items-center justify-center">
                      <Users className="w-4 h-4 text-sky-400" />
                    </div>
                    <h2 className="font-display font-black text-lg">
                      Players ({room.players.length}/{room.maxPlayers})
                    </h2>
                  </div>
                  <span
                    className={`text-[11px] font-extrabold px-2.5 py-1 rounded-full flex items-center gap-1.5 border ${
                      room.players.length >= 2
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                        : isLight
                        ? 'bg-slate-200/80 text-slate-600 border-slate-300'
                        : 'bg-white/8 text-slate-300 border-white/12'
                    }`}
                  >
                    {room.players.length >= 2 && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
                    <span>{room.players.length >= 2 ? 'Ready to Play!' : 'Need 2+ Players'}</span>
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5 overflow-y-auto pr-1 flex-1 content-start">
                  {Array.from({ length: 8 }).map((_, slotIdx) => {
                    const p = room.players[slotIdx];
                    if (!p) {
                      return (
                        <div
                          key={slotIdx}
                          className={`rounded-2xl p-2.5 border border-dashed flex items-center gap-2.5 ${
                            isLight
                              ? 'border-slate-300 bg-white/40 text-slate-500'
                              : 'border-white/16 bg-white/[0.03] text-slate-400'
                          }`}
                        >
                          <div
                            className={`w-10 h-10 rounded-full flex items-center justify-center text-xs font-black border ${
                              isLight ? 'bg-slate-100 border-slate-300' : 'bg-white/6 border-white/12'
                            }`}
                          >
                            P{slotIdx + 1}
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] font-extrabold opacity-80">Open Seat</div>
                            <div className="text-[10px] opacity-60 truncate">Scan QR to join</div>
                          </div>
                        </div>
                      );
                    }
                    return (
                      <div
                        key={p.id}
                        className={`relative overflow-hidden rounded-2xl p-2.5 border flex items-center gap-2.5 animate-pop-in ${
                          isLight ? 'bg-white/95 border-slate-200/90 shadow-sm' : 'bg-white/10 border-white/18 shadow-md'
                        }`}
                        style={{
                          boxShadow: isLight ? undefined : `inset 3px 0 0 ${p.color}, 0 8px 20px rgba(0,0,0,0.22)`,
                        }}
                      >
                        <PlayerAvatar avatarId={p.avatarId} hatId={p.hatId} color={p.color} size={46} bounce={p.connected} />
                        <div className="min-w-0 flex-1">
                          <div className="font-display font-black text-sm truncate flex items-center gap-1">
                            <span>{p.name}</span>
                            {p.isVip && <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                          </div>
                          <div className="text-[11px] opacity-75 font-bold flex items-center gap-1.5 mt-0.5">
                            <span
                              className={`w-2 h-2 rounded-full ${
                                p.connected ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]' : 'bg-rose-400'
                              }`}
                            />
                            <span className="truncate">
                              {p.isBot ? 'AI Bot' : p.connected ? (p.isVip ? 'VIP Remote' : 'Connected') : 'Reconnecting'}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: Party Modes + All 20 Games Browser */}
            <div className={`col-span-12 lg:col-span-8 rounded-[1.75rem] p-5 flex flex-col min-h-0 ${glass}`}>
              {/* Top Mode vs All 20 Games Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div
                  className={`flex items-center gap-1.5 p-1 rounded-2xl border ${
                    isLight ? 'bg-slate-200/80 border-slate-300/70' : 'bg-black/25 border-white/12'
                  }`}
                >
                  <button
                    onClick={() => setLobbyTab('modes')}
                    className={`flex items-center gap-2 px-5 py-2 rounded-xl font-display font-extrabold text-sm transition ${
                      lobbyTab === 'modes'
                        ? 'bg-gradient-to-r from-rose-500 via-red-500 to-amber-500 text-white shadow-lg'
                        : isLight
                        ? 'text-slate-600 hover:text-slate-950'
                        : 'opacity-75 hover:opacity-100'
                    }`}
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Christmas &amp; Party Modes</span>
                  </button>
                  <button
                    onClick={() => setLobbyTab('games')}
                    className={`flex items-center gap-2 px-5 py-2 rounded-xl font-display font-extrabold text-sm transition ${
                      lobbyTab === 'games'
                        ? 'bg-gradient-to-r from-sky-500 to-indigo-600 text-white shadow-lg'
                        : isLight
                        ? 'text-slate-600 hover:text-slate-950'
                        : 'opacity-75 hover:opacity-100'
                    }`}
                  >
                    <Gamepad2 className="w-4 h-4" />
                    <span>All 20 Games Library</span>
                  </button>
                </div>

                <div
                  className={`inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-full border ${
                    isLight
                      ? 'bg-amber-500/10 border-amber-500/30 text-amber-900'
                      : 'bg-amber-400/12 border-amber-400/25 text-amber-200'
                  }`}
                >
                  <Crown className="w-3.5 h-3.5 text-amber-400" />
                  <span>Player 1 (VIP) can pick modes directly from their phone</span>
                </div>
              </div>

              {/* TAB 1: FEATURED PARTY MODES */}
              {lobbyTab === 'modes' && (
                <div className="flex-1 overflow-y-auto pr-1 flex flex-col gap-4">
                  {/* Hero Feature: Mario-Party Style Christmas Board */}
                  <div className="relative overflow-hidden rounded-[1.75rem] p-6 bg-gradient-to-br from-rose-600 via-red-600 to-amber-500 text-white shadow-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border border-white/30">
                    {/* Decorative alpine pine & star backdrop art */}
                    <svg
                      viewBox="0 0 420 180"
                      className="absolute right-0 bottom-0 h-full w-auto opacity-20 pointer-events-none select-none"
                      aria-hidden="true"
                    >
                      <polygon points="330,22 280,105 305,105 262,175 398,175 355,105 380,105" fill="#FFFFFF" />
                      <polygon points="240,56 205,120 222,120 190,175 290,175 258,120 275,120" fill="#FEF08A" />
                      <circle cx="330" cy="18" r="8" fill="#FEF08A" />
                      <circle cx="150" cy="40" r="3" fill="#FFFFFF" />
                      <circle cx="190" cy="24" r="4" fill="#FEF08A" />
                      <circle cx="290" cy="36" r="3" fill="#FFFFFF" />
                    </svg>

                    <div className="relative z-10 max-w-xl">
                      <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/20 border border-white/25 text-[11px] font-black uppercase tracking-wider mb-2.5">
                        <GoldStarSvg size={14} />
                        <span>Signature Holiday Mode · 2–8 Players</span>
                      </div>
                      <h2 className="font-display text-3xl font-black leading-tight drop-shadow-sm">
                        North Pole Star Trail (Party Board)
                      </h2>
                      <p className="text-sm text-white/92 mt-1.5 font-medium leading-relaxed">
                        Shake your phone to roll 3D dice across 24 festive tiles, open Mystery Gifts, battle in surprise Wii minigames every turn, and collect Golden Christmas Stars!
                      </p>
                    </div>
                    <div className="relative z-10 flex flex-wrap gap-2.5 shrink-0">
                      {[5, 8, 12].map((turns) => (
                        <button
                          key={turns}
                          onClick={() => emitControl('control:start_board', { maxTurns: turns })}
                          className="tactile-btn btn-3d-white px-4 py-3 rounded-2xl font-display font-black text-sm flex items-center gap-1.5"
                        >
                          <Dice5 className="w-4 h-4 text-rose-600" />
                          <span>{turns} Turns</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Grand Prix 5-Game Championship Cups */}
                  <div>
                    <div className="flex items-center justify-between mb-2.5">
                      <h3 className="font-display font-black text-lg flex items-center gap-2">
                        <TrophyCrestSvg size={24} />
                        <span>5-Game Holiday Grand Prix Cups</span>
                      </h3>
                      <button
                        onClick={() => emitControl('control:start_shuffle')}
                        className="tactile-btn btn-3d-sky flex items-center gap-1.5 px-4 py-2 rounded-xl font-display font-extrabold text-xs"
                      >
                        <Shuffle className="w-3.5 h-3.5" />
                        <span>Endless Party Shuffle</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {CUPS.map((cup) => (
                        <button
                          key={cup.id}
                          onClick={() => emitControl('control:start_cup', { cupId: cup.id })}
                          className={`tactile-btn group text-left p-4 rounded-2xl border transition flex items-start gap-3.5 relative overflow-hidden ${
                            isLight
                              ? 'bg-white/95 border-slate-200 hover:border-sky-400 shadow-sm'
                              : 'bg-white/[0.07] border-white/14 hover:bg-white/[0.13] hover:border-amber-400/60 shadow-lg'
                          }`}
                        >
                          <div
                            className="w-14 h-14 rounded-2xl flex items-center justify-center shrink-0 shadow-inner border border-white/25"
                            style={{
                              background: `radial-gradient(circle at 30% 25%, ${cup.accent}55, ${cup.accent}20)`,
                            }}
                          >
                            <CupEmblemSvg cupId={cup.id} size={44} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="font-display font-black text-base group-hover:text-amber-400 transition">
                              {cup.title}
                            </div>
                            <div className="text-xs opacity-75 mt-0.5">{cup.subtitle}</div>
                            <div className="flex flex-wrap gap-1.5 mt-2.5">
                              {cup.games.map((gid) => (
                                <span
                                  key={gid}
                                  className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-lg font-bold border ${
                                    isLight
                                      ? 'bg-slate-100 border-slate-200 text-slate-700'
                                      : 'bg-black/25 border-white/10 text-slate-200'
                                  }`}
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

                  {/* Quick Jump Favorites Strip */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <h3 className="font-display font-black text-base flex items-center gap-1.5">
                        <Zap className="w-4 h-4 text-amber-400" />
                        <span>Instant Couch Favorites</span>
                      </h3>
                      <button
                        onClick={() => setLobbyTab('games')}
                        className="text-xs font-extrabold text-sky-400 hover:underline"
                      >
                        Browse all 20 games →
                      </button>
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
                      {(['bowling', 'tennis', 'snowball', 'bumper'] as GameId[]).map((gid) => {
                        const g = GAME_MAP[gid];
                        return (
                          <button
                            key={gid}
                            onClick={() => emitControl('control:start_game', { gameId: gid })}
                            className={`tactile-btn group p-3 rounded-2xl border text-left flex items-center gap-3 ${
                              isLight
                                ? 'bg-white/95 border-slate-200 hover:border-sky-400 shadow-sm'
                                : 'bg-white/[0.08] border-white/14 hover:bg-white/[0.15] hover:border-amber-400/50'
                            }`}
                          >
                            <div
                              className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border border-white/20"
                              style={{ background: `radial-gradient(circle at 30% 25%, ${g.accentColor}48, ${g.accentColor}15)` }}
                            >
                              <GameEmblem gameId={gid} size={34} />
                            </div>
                            <div className="min-w-0">
                              <div className="font-display font-black text-sm truncate group-hover:text-amber-400 transition">
                                {g.title}
                              </div>
                              <div className="text-[11px] font-bold text-emerald-400 flex items-center gap-1 mt-0.5">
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

              {/* TAB 2: ALL 20 GAMES LIBRARY */}
              {lobbyTab === 'games' && (
                <div className="flex-1 flex flex-col min-h-0">
                  {/* Category Filter Pills */}
                  <div className="flex flex-wrap gap-2 mb-3">
                    <button
                      onClick={() => setActiveCategory('all')}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition flex items-center gap-1.5 ${
                        activeCategory === 'all'
                          ? 'btn-3d-gold !shadow-md !transform-none'
                          : isLight
                          ? 'bg-slate-200/80 text-slate-700 hover:bg-slate-300/80'
                          : 'bg-white/10 opacity-80 hover:opacity-100'
                      }`}
                    >
                      <Gamepad2 className="w-3.5 h-3.5" />
                      <span>All 20 Games</span>
                    </button>
                    {(['sports', 'party', 'skill', 'holiday'] as GameCategory[]).map((cat) => (
                      <button
                        key={cat}
                        onClick={() => setActiveCategory(cat)}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition flex items-center gap-1.5 ${
                          activeCategory === cat
                            ? 'btn-3d-gold !shadow-md !transform-none'
                            : isLight
                            ? 'bg-slate-200/80 text-slate-700 hover:bg-slate-300/80'
                            : 'bg-white/10 opacity-80 hover:opacity-100'
                        }`}
                      >
                        {categoryIcon(cat)}
                        <span>{CATEGORY_LABELS[cat].label}</span>
                      </button>
                    ))}
                  </div>

                  {/* Scrollable 20-Game Grid */}
                  <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 auto-rows-max gap-3 overflow-y-auto pr-1 flex-1 content-start pb-2">
                    {filteredGames.map((g) => (
                      <button
                        key={g.id}
                        data-testid={`game-card-${g.id}`}
                        onClick={() => emitControl('control:start_game', { gameId: g.id })}
                        className={`tactile-btn group text-left p-3.5 rounded-2xl border flex flex-col justify-between gap-2 min-h-[158px] transition relative ${
                          isLight
                            ? 'bg-white/95 border-slate-200 hover:border-sky-500 shadow-sm'
                            : 'bg-white/[0.07] border-white/14 hover:bg-white/[0.14] hover:border-amber-400/60 shadow-lg'
                        }`}
                      >
                        {/* Subtle top color glaze */}
                        <div
                          className="absolute inset-x-3 top-0 h-1 rounded-b-full opacity-85"
                          style={{ backgroundColor: g.accentColor }}
                        />
                        <div className="flex items-start justify-between gap-2 pt-0.5">
                          <div
                            className="w-13 h-13 p-1.5 rounded-2xl flex items-center justify-center shadow-inner border"
                            style={{
                              background: `radial-gradient(circle at 30% 25%, ${g.accentColor}44, ${g.accentColor}12)`,
                              borderColor: `${g.accentColor}66`,
                            }}
                          >
                            <GameEmblem gameId={g.id} size={40} />
                          </div>
                          {g.supportsMotion && (
                            <span
                              className={`inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full border ${
                                isLight
                                  ? 'bg-sky-500/15 text-sky-700 border-sky-400/40'
                                  : 'bg-sky-500/20 text-sky-300 border-sky-400/35'
                              }`}
                            >
                              <Smartphone className="w-2.5 h-2.5" />
                              <span>MOTION</span>
                            </span>
                          )}
                        </div>
                        <div>
                          <div className="font-display font-black text-sm leading-tight group-hover:text-amber-400 transition">
                            {g.title}
                          </div>
                          <div className="text-[11px] opacity-70 mt-0.5 line-clamp-2 leading-snug">{g.subtitle}</div>
                        </div>
                        <div
                          className={`flex items-center justify-between text-[11px] font-extrabold pt-2 border-t ${
                            isLight ? 'border-slate-200/80' : 'border-white/10'
                          }`}
                        >
                          <span className="opacity-70">2–8 Players</span>
                          <span className="flex items-center gap-1 text-emerald-400">
                            <Play className="w-3 h-3 fill-current" /> Play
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
              <TrophyCrestSvg size={82} />
            </div>
            <h1 className="font-display text-4xl md:text-5xl font-black tracking-tight">{room.cup.title}</h1>
            <p className="opacity-80 mt-2 text-base md:text-lg font-medium">
              5 Back-to-Back Events · Event #5 awards <span className="text-amber-400 font-extrabold">1.5x Finale Points</span>!
            </p>

            <div className="grid grid-cols-5 gap-3 my-7">
              {room.cup.gameIds.map((gid, idx) => {
                const g = GAME_MAP[gid];
                return (
                  <div
                    key={gid}
                    className={`p-3 rounded-2xl border flex flex-col items-center gap-2 ${
                      isLight ? 'bg-white/90 border-slate-200' : 'bg-white/10 border-white/15'
                    }`}
                  >
                    <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-400">
                      #{idx + 1}
                    </span>
                    <GameEmblem gameId={gid} size={44} />
                    <span className="font-display font-bold text-xs leading-tight">{g.title}</span>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-center gap-4">
              <button
                onClick={() => emitControl('control:continue')}
                className="tactile-btn btn-3d-primary px-10 py-4 rounded-2xl text-white font-display font-black text-2xl flex items-center gap-2.5"
              >
                <Rocket className="w-6 h-6" />
                <span>Start Event #1!</span>
              </button>
              <button
                onClick={() => emitControl('control:return_lobby')}
                className="tactile-btn px-6 py-4 rounded-2xl bg-white/10 hover:bg-white/20 font-bold border border-white/15"
              >
                Back
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================== */}
      {/* PHASE 3: CHRISTMAS PARTY BOARD                      */}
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
          {/* Sleek Minimal Apple-TV Top HUD */}
          <div className={`flex items-center justify-between px-4 py-2 rounded-2xl ${glass}`}>
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border border-white/20"
                style={{
                  background: `radial-gradient(circle at 30% 25%, ${GAME_MAP[gameSnap.gameId]?.accentColor ?? '#38BDF8'}44, transparent)`,
                }}
              >
                <GameEmblem gameId={gameSnap.gameId} size={34} />
              </div>
              <div className="min-w-0">
                <h2 className="font-display font-black text-xl leading-none truncate">
                  {GAME_MAP[gameSnap.gameId]?.title}
                </h2>
                <p className="text-xs font-semibold opacity-80 mt-0.5 truncate">{gameSnap.hudMessage}</p>
              </div>
            </div>

            {/* Live Top Scores Strip with Real Avatars */}
            <div className="hidden xl:flex items-center gap-2">
              {[...room.players]
                .sort((a, b) => (gameSnap.scores[b.id] ?? 0) - (gameSnap.scores[a.id] ?? 0))
                .slice(0, 5)
                .map((p, idx) => (
                  <div
                    key={p.id}
                    className={`flex items-center gap-1.5 pl-1.5 pr-2.5 py-1 rounded-xl border text-xs font-bold ${
                      idx === 0
                        ? 'bg-amber-400/20 border-amber-400/50'
                        : isLight
                        ? 'bg-white/80 border-slate-200'
                        : 'bg-black/25 border-white/12'
                    }`}
                  >
                    <PlayerAvatar avatarId={p.avatarId} hatId={p.hatId} color={p.color} size={24} />
                    <span className="max-w-[68px] truncate">{p.name}</span>
                    <span className="text-amber-400 font-black">{gameSnap.scores[p.id] ?? 0}</span>
                  </div>
                ))}
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <div
                className={`px-4 py-1.5 rounded-xl font-display font-black text-xl flex items-center gap-1.5 shadow-lg ${
                  gameSnap.remaining <= 10
                    ? 'bg-rose-600 text-white animate-pulse border border-rose-300'
                    : 'btn-3d-gold !shadow-md !transform-none'
                }`}
              >
                <Clock className="w-4 h-4" />
                <span>{Math.ceil(gameSnap.remaining)}s</span>
              </div>
              <button
                onClick={() => emitControl('control:return_lobby')}
                className="tactile-btn p-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15"
                title="Exit to Lobby"
              >
                <Home className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* 60fps Canvas Stage + Sculpted Intro Overlay */}
          <div className="relative flex-1 min-h-0">
            <GameCanvas snapshot={gameSnap} players={room.players} />

            {room.phase === 'game_intro' && (
              <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/75 backdrop-blur-md rounded-3xl p-6">
                <div className="max-w-2xl w-full rounded-[2rem] p-8 glass-dark border border-white/25 text-white text-center shadow-2xl animate-pop-in">
                  <div className="flex justify-center mb-3">
                    <div
                      className="w-24 h-24 rounded-3xl flex items-center justify-center shadow-2xl border border-white/30"
                      style={{
                        background: `radial-gradient(circle at 30% 25%, ${GAME_MAP[gameSnap.gameId]?.accentColor ?? '#38BDF8'}55, rgba(15,23,42,0.8))`,
                      }}
                    >
                      <GameEmblem gameId={gameSnap.gameId} size={74} />
                    </div>
                  </div>
                  <h2 className="font-display text-4xl font-black tracking-tight">
                    {GAME_MAP[gameSnap.gameId]?.title}
                  </h2>
                  <p className="text-amber-300 font-bold text-lg mt-1">{GAME_MAP[gameSnap.gameId]?.subtitle}</p>

                  <div className="mt-5 text-left space-y-2.5 bg-white/6 rounded-2xl p-5 border border-white/12">
                    {GAME_MAP[gameSnap.gameId]?.howToPlay.map((tip, i) => (
                      <div key={i} className="flex items-start gap-3 text-base font-medium">
                        <span className="w-6 h-6 rounded-full bg-amber-400 text-slate-950 font-black text-xs flex items-center justify-center shrink-0 mt-0.5 shadow">
                          {i + 1}
                        </span>
                        <span>{tip}</span>
                      </div>
                    ))}
                  </div>

                  <div className="mt-6 flex items-center justify-center gap-4">
                    <div className="px-6 py-3 rounded-2xl btn-3d-gold !transform-none font-display font-black text-2xl">
                      Starting in {Math.max(1, Math.ceil(gameSnap.introRemaining))}…
                    </div>
                    <button
                      onClick={() => emitControl('control:skip_intro')}
                      className="tactile-btn px-5 py-3 rounded-2xl bg-white/15 hover:bg-white/25 border border-white/20 font-extrabold text-sm"
                    >
                      Skip →
                    </button>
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
          onContinue={() => emitControl('control:continue')}
          onReplay={() => emitControl('control:replay')}
          onEndShuffle={() => emitControl('control:end_shuffle')}
          onLobby={() => emitControl('control:return_lobby')}
        />
      )}
    </div>
  );
};
