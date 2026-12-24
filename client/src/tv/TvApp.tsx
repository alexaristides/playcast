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
  Crown,
  Dice5,
  Gamepad2,
  Home,
  Maximize2,
  Minimize2,
  Play,
  Shuffle,
  Sparkles,
  Trophy,
  Tv,
  Users,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from 'lucide-react';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { useWakeLock } from '../controller/useMotion';
import { getSocket } from '../lib/socket';
import { AmbientBackdrop } from './AmbientBackdrop';
import { audioEngine } from './audio';
import { BoardView } from './BoardView';
import { PodiumView } from './PodiumView';
import { GameCanvas } from './renderers/GameCanvas';

const REACTION_EMOJI: Record<LobbyReactionEvent['kind'], string> = {
  snowball: '❄️',
  confetti: '🎉',
  cheer: '🙌',
  bell: '🔔',
  star: '⭐',
};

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

    // Immediately create or re-attach room on TV mount!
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

  if (!room) {
    return (
      <div className={`h-screen w-screen flex items-center justify-center ${themeClass}`}>
        <div className="text-center animate-pulse">
          <div className="text-6xl mb-4">🎄</div>
          <h1 className="font-display text-4xl font-black">Launching PLAYCAST…</h1>
          <p className="opacity-70 mt-2">Preparing your Living Room Console</p>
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

      {/* Floating Lobby Toy Reactions from Phones! */}
      <div className="fixed inset-0 pointer-events-none z-40 overflow-hidden">
        {reactions.map((ev) => (
          <div
            key={ev.id}
            style={{ left: `${ev.x}%`, top: `${ev.y}%` }}
            className="absolute animate-reaction flex flex-col items-center"
          >
            <span className="text-5xl drop-shadow-lg">{REACTION_EMOJI[ev.kind]}</span>
            <span
              className="mt-1 px-2.5 py-0.5 rounded-full text-xs font-extrabold text-white shadow"
              style={{ backgroundColor: ev.color }}
            >
              {ev.playerName}
            </span>
          </div>
        ))}
      </div>

      {/* TV Setup & Casting Guide Modal */}
      {showTvGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-md p-6">
          <div className="max-w-2xl w-full rounded-3xl p-7 bg-slate-900 text-white border border-white/20 shadow-2xl animate-pop-in space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="text-3xl">📺</span>
                <div>
                  <h2 className="font-display text-2xl font-black">Living Room TV &amp; Phone Setup</h2>
                  <p className="text-xs text-slate-300">Zero-lag couch play in 30 seconds</p>
                </div>
              </div>
              <button
                onClick={() => setShowTvGuide(false)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20"
                aria-label="Close TV Guide"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
              <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-1.5">
                <div className="font-display font-black text-amber-300">1. Put PLAYCAST on your TV</div>
                <p className="text-xs text-slate-200 leading-relaxed">
                  <strong>Best:</strong> Plug laptop into TV via HDMI and hit Fullscreen (⛶). Or mirror via AirPlay / Chromecast, or open{' '}
                  <code className="text-sky-300">{room.joinUrl.replace(`/play/${room.code}`, '')}</code> on any Smart TV browser!
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-1.5">
                <div className="font-display font-black text-emerald-300">2. Scan QR with 2–8 Phones</div>
                <p className="text-xs text-slate-200 leading-relaxed">
                  Make sure phones are on the <strong>same home Wi-Fi</strong>. Point any iPhone or Android camera at the TV QR code (or type{' '}
                  <code className="text-amber-300">{room.joinUrl}</code>).
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-1.5">
                <div className="font-display font-black text-sky-300">3. Control Everything from the Couch</div>
                <p className="text-xs text-slate-200 leading-relaxed">
                  Player 1 automatically gets the <strong>👑 VIP TV Remote</strong> right on their phone — pick Christmas Board, Cups, or any of the 20 games without walking to the TV!
                </p>
              </div>
              <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-1.5">
                <div className="font-display font-black text-rose-300">4. Can&apos;t Connect on Home Wi-Fi?</div>
                <p className="text-xs text-slate-200 leading-relaxed">
                  On Windows, run <code className="text-amber-300">allow-lan-firewall.ps1</code> once so Windows Firewall allows local phones on port 3000 — or deploy to Render/Docker for HTTPS + anywhere play!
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
                className="tactile-btn px-6 py-2.5 rounded-xl bg-amber-400 text-slate-950 font-display font-black text-sm"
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
        <div className="relative z-10 flex-1 flex flex-col p-6 gap-5 min-h-0">
          {/* Top Console Bar */}
          <header className={`flex items-center justify-between px-6 py-3.5 rounded-3xl ${glass}`}>
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-rose-500 via-amber-500 to-emerald-500 flex items-center justify-center text-2xl shadow-lg">
                {theme === 'christmas' ? '🎄' : theme === 'wii' ? '🎮' : '✨'}
              </div>
              <div>
                <div className="flex items-center gap-2.5">
                  <h1 className="font-display text-2xl md:text-3xl font-black tracking-tight">PLAYCAST</h1>
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-rose-500/20 text-rose-400 border border-rose-400/30">
                    {theme === 'christmas' ? 'CHRISTMAS EDITION' : theme === 'wii' ? 'WII PLAZA' : 'ARCADE NEON'}
                  </span>
                </div>
                <p className="text-xs md:text-sm opacity-75 font-medium">
                  20 Living Room Games · 2–8 Players · Scan TV with Phones to Play!
                </p>
              </div>
            </div>

            {/* Theme Switcher + Bot Quick-Fill + Audio */}
            <div className="flex items-center gap-2.5">
              <div className="flex items-center p-1 rounded-2xl bg-black/15 border border-white/10">
                {(['christmas', 'wii', 'neon'] as PartyTheme[]).map((t) => (
                  <button
                    key={t}
                    onClick={() => emitControl('control:set_theme', { theme: t })}
                    className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition ${
                      theme === t ? 'bg-amber-400 text-slate-950 shadow' : 'opacity-70 hover:opacity-100'
                    }`}
                  >
                    {t === 'christmas' ? '🎄 Holiday' : t === 'wii' ? '☀️ Plaza' : '🌌 Neon'}
                  </button>
                ))}
              </div>

              <button
                onClick={() => emitControl('control:add_bot')}
                disabled={room.players.length >= 8}
                className="tactile-btn flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/30 text-sm font-bold disabled:opacity-40"
                title="Add an AI Bot player to test or fill seats"
              >
                <Bot className="w-4 h-4" />
                <span>+ Bot</span>
              </button>

              {room.players.some((p) => p.isBot) && (
                <button
                  onClick={() => emitControl('control:remove_bot')}
                  className="tactile-btn px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold border border-white/15"
                >
                  - Bot
                </button>
              )}

              <button
                onClick={() => emitControl('control:set_muted', { muted: !room.muted })}
                className="tactile-btn p-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15"
                aria-label="Toggle Sound"
                title="Toggle TV Sound"
              >
                {room.muted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
              </button>

              <button
                data-testid="tv-guide-btn"
                onClick={() => setShowTvGuide(true)}
                className="tactile-btn flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/35 text-xs font-extrabold"
                title="Connect to TV & Wi-Fi Setup Guide"
              >
                <Tv className="w-4 h-4" />
                <span>TV Setup</span>
              </button>

              <button
                data-testid="fullscreen-btn"
                onClick={toggleFullscreen}
                className="tactile-btn p-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15"
                aria-label="Toggle Fullscreen"
                title="Fullscreen TV Mode"
              >
                {isFullscreen ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
              </button>
            </div>
          </header>

          {/* Main 2-Column Lobby Workspace */}
          <div className="flex-1 grid grid-cols-12 gap-5 min-h-0">
            {/* LEFT COLUMN: QR Join Card + 8-Slot Player Roster */}
            <div className="col-span-12 lg:col-span-4 flex flex-col gap-4 min-h-0">
              {/* Giant Apple-Clean QR Card */}
              <div className={`rounded-3xl p-5 flex items-center gap-5 ${glass}`}>
                <div className="bg-white p-2.5 rounded-2xl shadow-xl shrink-0">
                  {qrDataUrl ? (
                    <img src={qrDataUrl} alt="Scan to join PLAYCAST" className="w-36 h-36 md:w-40 md:h-40 rounded-lg" />
                  ) : (
                    <div className="w-36 h-36 flex items-center justify-center text-slate-500 text-xs font-bold">
                      Loading QR…
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-400 mb-1">
                    <Wifi className="w-3.5 h-3.5" />
                    <span>Phones = Controllers</span>
                  </div>
                  <div className="text-xs opacity-70 font-semibold">ROOM CODE</div>
                  <div
                    data-testid="room-code"
                    className="font-display text-4xl md:text-5xl font-black tracking-widest text-amber-400 leading-none my-1"
                  >
                    {room.code}
                  </div>
                  <div className="text-[11px] opacity-75 truncate mt-2 font-mono" title={room.joinUrl}>
                    {room.joinUrl.replace(/^https?:\/\//, '')}
                  </div>
                </div>
              </div>

              {/* 8-Player Living Room Roster */}
              <div className={`flex-1 rounded-3xl p-5 flex flex-col min-h-0 ${glass}`}>
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <Users className="w-5 h-5 text-sky-400" />
                    <h2 className="font-display font-extrabold text-xl">
                      Players ({room.players.length}/{room.maxPlayers})
                    </h2>
                  </div>
                  <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-white/10">
                    {room.players.length >= 2 ? 'Ready to Play! ✅' : 'Need 2+ Players'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5 overflow-y-auto pr-1 flex-1 content-start">
                  {Array.from({ length: 8 }).map((_, slotIdx) => {
                    const p = room.players[slotIdx];
                    if (!p) {
                      return (
                        <div
                          key={slotIdx}
                          className={`rounded-2xl p-3 border border-dashed flex items-center gap-3 opacity-45 ${
                            isLight ? 'border-slate-400' : 'border-white/20'
                          }`}
                        >
                          <div className="w-11 h-11 rounded-full bg-white/10 flex items-center justify-center text-sm font-bold">
                            P{slotIdx + 1}
                          </div>
                          <div className="text-xs font-semibold">Scan QR to join…</div>
                        </div>
                      );
                    }
                    return (
                      <div
                        key={p.id}
                        className={`rounded-2xl p-2.5 border flex items-center gap-2.5 animate-pop-in ${
                          isLight ? 'bg-white/85 border-slate-200 shadow-sm' : 'bg-white/10 border-white/15'
                        }`}
                      >
                        <PlayerAvatar avatarId={p.avatarId} hatId={p.hatId} color={p.color} size={46} bounce={p.connected} />
                        <div className="min-w-0 flex-1">
                          <div className="font-display font-extrabold text-sm truncate flex items-center gap-1">
                            <span>{p.name}</span>
                            {p.isVip && <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                          </div>
                          <div className="text-[11px] opacity-75 font-semibold flex items-center gap-1.5">
                            <span className={`w-2 h-2 rounded-full ${p.connected ? 'bg-emerald-400' : 'bg-rose-400'}`} />
                            <span>{p.isBot ? 'AI Bot' : p.connected ? (p.isVip ? 'VIP Remote' : 'Connected') : 'Reconnecting'}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: Party Modes + All 20 Games Browser */}
            <div className={`col-span-12 lg:col-span-8 rounded-3xl p-5 flex flex-col min-h-0 ${glass}`}>
              {/* Top Mode vs All 20 Games Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-2 p-1 rounded-2xl bg-black/15 border border-white/10">
                  <button
                    onClick={() => setLobbyTab('modes')}
                    className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-display font-extrabold text-sm transition ${
                      lobbyTab === 'modes'
                        ? 'bg-gradient-to-r from-rose-500 to-amber-500 text-white shadow-lg'
                        : 'opacity-75 hover:opacity-100'
                    }`}
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>Christmas & Party Modes</span>
                  </button>
                  <button
                    onClick={() => setLobbyTab('games')}
                    className={`flex items-center gap-2 px-5 py-2.5 rounded-xl font-display font-extrabold text-sm transition ${
                      lobbyTab === 'games'
                        ? 'bg-gradient-to-r from-sky-500 to-indigo-500 text-white shadow-lg'
                        : 'opacity-75 hover:opacity-100'
                    }`}
                  >
                    <Gamepad2 className="w-4 h-4" />
                    <span>All 20 Games Library</span>
                  </button>
                </div>

                <div className="text-xs font-bold opacity-70">
                  💡 Player 1 (VIP 👑) can also pick modes directly from their phone!
                </div>
              </div>

              {/* TAB 1: FEATURED PARTY MODES */}
              {lobbyTab === 'modes' && (
                <div className="flex-1 overflow-y-auto pr-1 flex flex-col gap-4">
                  {/* Hero Feature: Mario-Party Style Christmas Board */}
                  <div className="rounded-3xl p-6 bg-gradient-to-r from-rose-600 via-red-600 to-amber-500 text-white shadow-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border border-white/25">
                    <div className="max-w-xl">
                      <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 text-xs font-black uppercase tracking-wider mb-2">
                        <span>🎄</span>
                        <span>Signature Holiday Mode · 2–8 Players</span>
                      </div>
                      <h2 className="font-display text-3xl font-black leading-tight">
                        North Pole Star Trail (Party Board)
                      </h2>
                      <p className="text-sm text-white/90 mt-1.5 font-medium">
                        Roll dice from your phone, hop across 24 festive tiles, open Mystery Gifts, battle in surprise minigames every turn, and collect Golden Christmas Stars!
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2 shrink-0">
                      {[5, 8, 12].map((turns) => (
                        <button
                          key={turns}
                          onClick={() => emitControl('control:start_board', { maxTurns: turns })}
                          className="tactile-btn px-4 py-3 rounded-2xl bg-white text-slate-950 font-display font-black text-sm shadow-xl hover:bg-amber-100 flex items-center gap-1.5"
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
                      <h3 className="font-display font-extrabold text-lg flex items-center gap-2">
                        <Trophy className="w-5 h-5 text-amber-400" />
                        <span>5-Game Holiday Grand Prix Cups</span>
                      </h3>
                      <button
                        onClick={() => emitControl('control:start_shuffle')}
                        className="tactile-btn flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-500 text-white font-display font-extrabold text-xs shadow-lg hover:brightness-110"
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
                          className={`tactile-btn text-left p-4 rounded-2xl border transition flex items-start gap-3.5 ${
                            isLight
                              ? 'bg-white/85 border-slate-200 hover:border-sky-400'
                              : 'bg-white/8 border-white/12 hover:bg-white/14 hover:border-amber-400/50'
                          }`}
                        >
                          <div
                            className="w-12 h-12 rounded-2xl flex items-center justify-center text-2xl shrink-0 shadow-md"
                            style={{ backgroundColor: cup.accent }}
                          >
                            {cup.icon}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="font-display font-black text-base">{cup.title}</div>
                            <div className="text-xs opacity-75 mt-0.5">{cup.subtitle}</div>
                            <div className="flex flex-wrap gap-1 mt-2">
                              {cup.games.map((gid) => (
                                <span key={gid} className="text-[11px] px-2 py-0.5 rounded-md bg-black/20 font-semibold">
                                  {GAME_MAP[gid].icon} {GAME_MAP[gid].title.split(' ')[0]}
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
                      <h3 className="font-display font-extrabold text-base opacity-85">⚡ Instant Couch Favorites</h3>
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
                            className={`tactile-btn p-3 rounded-2xl border text-left flex items-center gap-3 ${
                              isLight ? 'bg-white/90 border-slate-200' : 'bg-white/10 border-white/12 hover:bg-white/15'
                            }`}
                          >
                            <span className="text-2xl">{g.icon}</span>
                            <div className="min-w-0">
                              <div className="font-display font-extrabold text-sm truncate">{g.title}</div>
                              <div className="text-[11px] opacity-70">Play Now</div>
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
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition ${
                        activeCategory === 'all' ? 'bg-amber-400 text-slate-950' : 'bg-white/10 opacity-80 hover:opacity-100'
                      }`}
                    >
                      All 20 Games
                    </button>
                    {(['sports', 'party', 'skill', 'holiday'] as GameCategory[]).map((cat) => (
                      <button
                        key={cat}
                        onClick={() => setActiveCategory(cat)}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition ${
                          activeCategory === cat ? 'bg-amber-400 text-slate-950' : 'bg-white/10 opacity-80 hover:opacity-100'
                        }`}
                      >
                        {CATEGORY_LABELS[cat].icon} {CATEGORY_LABELS[cat].label}
                      </button>
                    ))}
                  </div>

                  {/* Scrollable 20-Game Grid */}
                  <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 overflow-y-auto pr-1 flex-1 content-start">
                    {filteredGames.map((g) => (
                      <button
                        key={g.id}
                        data-testid={`game-card-${g.id}`}
                        onClick={() => emitControl('control:start_game', { gameId: g.id })}
                        className={`tactile-btn group text-left p-3.5 rounded-2xl border flex flex-col justify-between gap-2 transition ${
                          isLight
                            ? 'bg-white/85 border-slate-200 hover:border-sky-500 shadow-sm'
                            : 'bg-white/8 border-white/12 hover:bg-white/15 hover:border-amber-400/60'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div
                            className="w-11 h-11 rounded-2xl flex items-center justify-center text-2xl shadow"
                            style={{ backgroundColor: `${g.accentColor}30`, border: `1px solid ${g.accentColor}66` }}
                          >
                            {g.icon}
                          </div>
                          {g.supportsMotion && (
                            <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-400/30">
                              MOTION
                            </span>
                          )}
                        </div>
                        <div>
                          <div className="font-display font-black text-sm leading-tight group-hover:text-amber-400 transition">
                            {g.title}
                          </div>
                          <div className="text-[11px] opacity-70 mt-0.5 line-clamp-2">{g.subtitle}</div>
                        </div>
                        <div className="flex items-center justify-between text-[11px] font-bold opacity-75 pt-1 border-t border-white/10">
                          <span>2–8 Players</span>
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
          <div className={`max-w-3xl w-full rounded-3xl p-8 ${glass} animate-pop-in`}>
            <div className="text-6xl mb-3">🏆</div>
            <h1 className="font-display text-4xl md:text-5xl font-black">{room.cup.title}</h1>
            <p className="opacity-80 mt-2 text-lg">5 Back-to-Back Events · Event #5 is 1.5x FINALE POINTS!</p>

            <div className="grid grid-cols-5 gap-3 my-7">
              {room.cup.gameIds.map((gid, idx) => {
                const g = GAME_MAP[gid];
                return (
                  <div key={gid} className="p-3 rounded-2xl bg-white/10 border border-white/15 flex flex-col items-center gap-1">
                    <span className="text-xs font-extrabold text-amber-400">#{idx + 1}</span>
                    <span className="text-3xl">{g.icon}</span>
                    <span className="font-display font-bold text-xs leading-tight">{g.title}</span>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-center gap-4">
              <button
                onClick={() => emitControl('control:continue')}
                className="tactile-btn px-10 py-4 rounded-2xl bg-gradient-to-r from-rose-500 to-amber-500 text-white font-display font-black text-2xl shadow-2xl"
              >
                Start Event #1! 🚀
              </button>
              <button
                onClick={() => emitControl('control:return_lobby')}
                className="tactile-btn px-6 py-4 rounded-2xl bg-white/10 font-bold border border-white/15"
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
          {/* Sleek Minimal Top HUD */}
          <div className={`flex items-center justify-between px-5 py-2.5 rounded-2xl ${glass}`}>
            <div className="flex items-center gap-3">
              <span className="text-3xl">{GAME_MAP[gameSnap.gameId]?.icon}</span>
              <div>
                <h2 className="font-display font-black text-xl leading-none">{GAME_MAP[gameSnap.gameId]?.title}</h2>
                <p className="text-xs font-semibold opacity-80 mt-0.5">{gameSnap.hudMessage}</p>
              </div>
            </div>

            {/* Live Top Scores Strip */}
            <div className="hidden xl:flex items-center gap-2">
              {[...room.players]
                .sort((a, b) => (gameSnap.scores[b.id] ?? 0) - (gameSnap.scores[a.id] ?? 0))
                .slice(0, 5)
                .map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-black/25 border border-white/10 text-xs font-bold"
                  >
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: p.color }} />
                    <span className="max-w-[70px] truncate">{p.name}</span>
                    <span className="text-amber-400 font-black">{gameSnap.scores[p.id] ?? 0}</span>
                  </div>
                ))}
            </div>

            <div className="flex items-center gap-3">
              <div
                className={`px-4 py-1.5 rounded-xl font-display font-black text-xl ${
                  gameSnap.remaining <= 10 ? 'bg-rose-600 text-white animate-pulse' : 'bg-amber-400 text-slate-950'
                }`}
              >
                ⏱ {Math.ceil(gameSnap.remaining)}s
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

          {/* 60fps Canvas Stage + Intro Overlay */}
          <div className="relative flex-1 min-h-0">
            <GameCanvas snapshot={gameSnap} />

            {room.phase === 'game_intro' && (
              <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/75 backdrop-blur-md rounded-3xl p-6">
                <div className="max-w-2xl w-full rounded-3xl p-8 bg-slate-900/95 border border-white/20 text-white text-center shadow-2xl animate-pop-in">
                  <div className="text-7xl mb-3">{GAME_MAP[gameSnap.gameId]?.icon}</div>
                  <h2 className="font-display text-4xl font-black">{GAME_MAP[gameSnap.gameId]?.title}</h2>
                  <p className="text-amber-300 font-bold text-lg mt-1">{GAME_MAP[gameSnap.gameId]?.subtitle}</p>

                  <div className="mt-6 text-left space-y-2.5 bg-white/5 rounded-2xl p-5 border border-white/10">
                    {GAME_MAP[gameSnap.gameId]?.howToPlay.map((tip, i) => (
                      <div key={i} className="flex items-start gap-3 text-base font-medium">
                        <span className="w-6 h-6 rounded-full bg-amber-400 text-slate-950 font-black text-xs flex items-center justify-center shrink-0 mt-0.5">
                          {i + 1}
                        </span>
                        <span>{tip}</span>
                      </div>
                    ))}
                  </div>

                  <div className="mt-6 flex items-center justify-center gap-4">
                    <div className="px-6 py-3 rounded-2xl bg-amber-400 text-slate-950 font-display font-black text-2xl">
                      Starting in {Math.max(1, Math.ceil(gameSnap.introRemaining))}…
                    </div>
                    <button
                      onClick={() => emitControl('control:skip_intro')}
                      className="tactile-btn px-5 py-3 rounded-2xl bg-white/15 hover:bg-white/25 font-bold text-sm"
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
