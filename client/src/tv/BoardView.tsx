import React from 'react';
import { BOARD_TILES } from '@shared/board';
import { GAME_MAP } from '@shared/games';
import type { BoardStateSnapshot, PartyTheme, PlayerProfile } from '@shared/types';
import { PlayerAvatar } from '../components/PlayerAvatar';

interface BoardViewProps {
  board: BoardStateSnapshot;
  players: PlayerProfile[];
  theme: PartyTheme;
  onReturnLobby: () => void;
}

const TILE_COLORS: Record<string, { bg: string; ring: string; icon: string }> = {
  start: { bg: '#E63946', ring: '#FCA5A5', icon: '🏠' },
  coins: { bg: '#2563EB', ring: '#93C5FD', icon: '💰' },
  present: { bg: '#EC4899', ring: '#F9A8D4', icon: '🎁' },
  star_spot: { bg: '#F59E0B', ring: '#FDE047', icon: '⭐' },
  blizzard: { bg: '#0EA5E9', ring: '#BAE6FD', icon: '❄️' },
  shortcut: { bg: '#10B981', ring: '#6EE7B7', icon: '⚡' },
  steal: { bg: '#7C3AED', ring: '#C4B5FD', icon: '😈' },
  bonus: { bg: '#D97706', ring: '#FDE68A', icon: '🔔' },
};

export const BoardView: React.FC<BoardViewProps> = ({ board, players, theme, onReturnLobby }) => {
  const isLight = theme === 'wii';
  const glass = isLight ? 'glass-light' : 'glass-dark';
  const roller = players.find((p) => p.id === board.activeRollerId);
  const starBuyer = players.find((p) => p.id === board.pendingStarBuyerId);
  const upcomingGame = board.upcomingMinigameId ? GAME_MAP[board.upcomingMinigameId] : null;

  const sortedStandings = [...players].sort((a, b) => {
    const sa = board.players[a.id];
    const sb = board.players[b.id];
    if ((sb?.stars ?? 0) !== (sa?.stars ?? 0)) return (sb?.stars ?? 0) - (sa?.stars ?? 0);
    return (sb?.coins ?? 0) - (sa?.coins ?? 0);
  });

  // Group players by tile so multiple players on the same space fan out neatly
  const playersByTile: Record<number, PlayerProfile[]> = {};
  for (const p of players) {
    const idx = board.players[p.id]?.tileIndex ?? 0;
    if (!playersByTile[idx]) playersByTile[idx] = [];
    playersByTile[idx].push(p);
  }

  return (
    <div className="relative z-10 h-full w-full flex flex-col p-5 gap-4">
      {/* Top Board HUD */}
      <div className={`flex items-center justify-between px-6 py-3.5 rounded-3xl ${glass}`}>
        <div className="flex items-center gap-4">
          <span className="text-3xl">🎄</span>
          <div>
            <h1 className="font-display text-2xl font-black tracking-tight">North Pole Star Trail</h1>
            <p className="text-sm opacity-75">
              Turn <span className="font-extrabold text-amber-400">{board.turn}</span> of {board.maxTurns} · Golden Stars cost{' '}
              <span className="font-bold text-amber-400">{board.starCost} Coins</span>
            </p>
          </div>
        </div>

        {/* Active Turn Banner */}
        <div className="flex items-center gap-3">
          {board.subPhase === 'rolling' && roller && (
            <div className="flex items-center gap-3 px-5 py-2 rounded-2xl bg-amber-400 text-slate-950 font-display font-extrabold text-lg shadow-lg animate-pulse-glow">
              <span>🎲</span>
              <span>{roller.name}&apos;s Turn — Tap ROLL on your phone!</span>
            </div>
          )}
          {board.subPhase === 'star_offer' && starBuyer && (
            <div className="flex items-center gap-3 px-5 py-2 rounded-2xl bg-yellow-300 text-slate-950 font-display font-extrabold text-lg shadow-lg">
              <span>⭐</span>
              <span>{starBuyer.name}: Buy a Golden Star on your phone!</span>
            </div>
          )}
          {board.subPhase === 'pre_minigame' && upcomingGame && (
            <div className="flex items-center gap-3 px-5 py-2 rounded-2xl bg-rose-500 text-white font-display font-extrabold text-lg shadow-lg animate-bounce-soft">
              <span>{upcomingGame.icon}</span>
              <span>MINIGAME NEXT: {upcomingGame.title}!</span>
            </div>
          )}
          <button
            onClick={onReturnLobby}
            className="tactile-btn px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-sm font-bold border border-white/15"
          >
            Exit Board
          </button>
        </div>
      </div>

      {/* Main Split: Winding Board Map + Live Standings */}
      <div className="flex-1 grid grid-cols-12 gap-4 min-h-0">
        {/* Scenic 24-Tile North Pole Board */}
        <div className={`col-span-9 relative rounded-3xl overflow-hidden border border-white/15 shadow-2xl ${isLight ? 'bg-sky-100' : 'bg-slate-900/80'}`}>
          {/* Decorative alpine SVG backdrop & winding trail path */}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
            <defs>
              <radialGradient id="northGlow" cx="50%" cy="50%" r="65%">
                <stop offset="0%" stopColor={isLight ? '#FFFFFF' : '#1E3A5F'} />
                <stop offset="100%" stopColor={isLight ? '#BAE6FD' : '#0B1628'} />
              </radialGradient>
            </defs>
            <rect width="100" height="100" fill="url(#northGlow)" />

            {/* Decorative snowflakes / pine clusters */}
            <circle cx="50" cy="50" r="22" fill={isLight ? '#E0F2FE' : 'rgba(56,189,248,0.08)'} />

            {/* Winding track connecting all 24 tiles */}
            <polyline
              points={[...BOARD_TILES, BOARD_TILES[0]].map((t) => `${t.x},${t.y}`).join(' ')}
              fill="none"
              stroke={isLight ? '#94A3B8' : 'rgba(255,255,255,0.22)'}
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="1.8 1.2"
            />
          </svg>

          {/* Center Emblem */}
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-center pointer-events-none select-none opacity-90">
            <div className="text-5xl mb-1">🎄</div>
            <div className="font-display font-black text-xl tracking-wide opacity-80">STAR TRAIL</div>
            <div className="text-xs font-bold uppercase tracking-widest opacity-60">Collect 15 Coins → Buy ⭐</div>
          </div>

          {/* 24 Board Tiles + Player Tokens */}
          {BOARD_TILES.map((tile) => {
            const style = TILE_COLORS[tile.type] ?? TILE_COLORS.coins;
            const hasActiveStar = board.starTileIndex === tile.index;
            const occupants = playersByTile[tile.index] || [];

            return (
              <div
                key={tile.index}
                style={{ left: `${tile.x}%`, top: `${tile.y}%` }}
                className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
              >
                <div
                  className={`relative flex items-center justify-center rounded-full shadow-lg border-2 transition-transform ${
                    hasActiveStar ? 'w-14 h-14 scale-110 ring-4 ring-yellow-300 animate-pulse' : 'w-10 h-10'
                  }`}
                  style={{
                    backgroundColor: hasActiveStar ? '#F59E0B' : style.bg,
                    borderColor: hasActiveStar ? '#FEF08A' : style.ring,
                  }}
                  title={tile.label}
                >
                  <span className={hasActiveStar ? 'text-2xl' : 'text-base'}>{hasActiveStar ? '⭐' : style.icon}</span>
                  {hasActiveStar && (
                    <span className="absolute -top-6 whitespace-nowrap px-2 py-0.5 rounded-full bg-yellow-300 text-slate-950 font-display text-[10px] font-black shadow">
                      STAR HERE!
                    </span>
                  )}
                </div>

                {/* Players standing on this tile */}
                {occupants.length > 0 && (
                  <div className="absolute -top-8 flex items-center -space-x-2.5 z-20">
                    {occupants.map((p) => (
                      <div
                        key={p.id}
                        className={`transition-all duration-300 ${
                          board.activeRollerId === p.id ? 'scale-125 -translate-y-1.5 z-30' : ''
                        }`}
                      >
                        <PlayerAvatar avatarId={p.avatarId} hatId={p.hatId} color={p.color} size={36} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {/* Event Feed Toast at Bottom Center */}
          {board.lastEvent && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 max-w-2xl w-full px-4">
              <div
                className={`px-6 py-3.5 rounded-2xl shadow-2xl border flex items-center justify-between gap-4 backdrop-blur-xl ${
                  board.lastEvent.kind === 'star'
                    ? 'bg-amber-400/95 text-slate-950 border-yellow-200'
                    : board.lastEvent.kind === 'chaos'
                    ? 'bg-rose-600/95 text-white border-rose-300'
                    : 'bg-slate-900/92 text-white border-white/20'
                }`}
              >
                <div>
                  <div className="font-display font-black text-lg leading-tight">{board.lastEvent.title}</div>
                  <div className="text-sm font-semibold opacity-90">{board.lastEvent.detail}</div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Sidebar: Live Star & Coin Standings */}
        <div className={`col-span-3 rounded-3xl p-4 flex flex-col gap-2.5 overflow-y-auto ${glass}`}>
          <div className="flex items-center justify-between px-1 mb-1">
            <h2 className="font-display font-extrabold text-lg">Standings</h2>
            <span className="text-xs font-bold uppercase opacity-65">{players.length} Players</span>
          </div>
          {sortedStandings.map((p, idx) => {
            const st = board.players[p.id];
            const isRolling = board.activeRollerId === p.id;
            return (
              <div
                key={p.id}
                className={`flex items-center gap-3 p-2.5 rounded-2xl border transition-all ${
                  isRolling
                    ? 'bg-amber-400/20 border-amber-400 shadow-lg scale-[1.02]'
                    : isLight
                    ? 'bg-white/70 border-slate-200'
                    : 'bg-white/5 border-white/10'
                }`}
              >
                <div className="font-display font-black text-lg w-6 text-center opacity-70">#{idx + 1}</div>
                <PlayerAvatar avatarId={p.avatarId} hatId={p.hatId} color={p.color} size={42} bounce={isRolling} />
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-sm truncate flex items-center gap-1.5">
                    <span>{p.name}</span>
                    {st?.lastRoll && (
                      <span className="text-[11px] px-1.5 py-0.5 rounded bg-white/15 font-extrabold">🎲 {st.lastRoll}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-xs font-extrabold mt-0.5">
                    <span className="text-amber-400">⭐ {st?.stars ?? 0}</span>
                    <span className="text-sky-400">💰 {st?.coins ?? 0}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
