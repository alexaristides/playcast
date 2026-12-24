import React from 'react';
import { BOARD_TILES } from '@shared/board';
import { GAME_MAP } from '@shared/games';
import type { BoardStateSnapshot, PartyTheme, PlayerProfile } from '@shared/types';
import {
  BoardTileIconSvg,
  BrandCrest,
  Die3DSvg,
  GameEmblem,
  GoldCoinSvg,
  GoldStarSvg,
} from '../components/GameArtwork';
import { PlayerAvatar } from '../components/PlayerAvatar';

interface BoardViewProps {
  board: BoardStateSnapshot;
  players: PlayerProfile[];
  theme: PartyTheme;
  onReturnLobby: () => void;
}

const TILE_PALETTE: Record<string, { top: string; bot: string; ring: string }> = {
  start: { top: '#FB7185', bot: '#BE123C', ring: '#FECDD3' },
  coins: { top: '#38BDF8', bot: '#1D4ED8', ring: '#BAE6FD' },
  present: { top: '#F472B6', bot: '#BE185D', ring: '#FBCFE8' },
  star_spot: { top: '#FDE047', bot: '#CA8A04', ring: '#FEF9C3' },
  blizzard: { top: '#67E8F9', bot: '#0284C7', ring: '#CFFAFE' },
  shortcut: { top: '#34D399', bot: '#047857', ring: '#A7F3D0' },
  steal: { top: '#A78BFA', bot: '#5B21B6', ring: '#DDD6FE' },
  bonus: { top: '#FBBF24', bot: '#B45309', ring: '#FDE68A' },
};

const PINE_CLUSTERS: Array<[number, number, number]> = [
  [7, 25, 1.0],
  [93, 24, 1.05],
  [28, 30, 0.88],
  [73, 30, 0.92],
  [33, 70, 0.9],
  [68, 70, 0.94],
  [8, 74, 0.95],
  [92, 74, 1.0],
  [50, 26, 0.85],
];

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

  const loopPoints = [...BOARD_TILES, BOARD_TILES[0]].map((t) => `${t.x},${t.y}`).join(' ');

  return (
    <div className="relative z-10 h-full w-full flex flex-col p-5 gap-4">
      {/* Top Board HUD */}
      <div className={`flex items-center justify-between px-5 py-3 rounded-[1.75rem] ${glass}`}>
        <div className="flex items-center gap-3.5">
          <BrandCrest theme="christmas" size={44} />
          <div>
            <h1 className="font-display text-2xl font-black tracking-tight leading-none">North Pole Star Trail</h1>
            <p className="text-xs md:text-sm opacity-80 mt-1 flex items-center gap-1.5 font-semibold">
              <span>
                Turn <span className="font-black text-amber-400">{board.turn}</span> of {board.maxTurns}
              </span>
              <span className="opacity-45">·</span>
              <span className="inline-flex items-center gap-1">
                <span>Golden Stars cost</span>
                <GoldCoinSvg size={15} />
                <span className="font-black text-amber-400">{board.starCost}</span>
              </span>
            </p>
          </div>
        </div>

        {/* Active Turn Banner */}
        <div className="flex items-center gap-3">
          {board.subPhase === 'rolling' && roller && (
            <div className="flex items-center gap-2.5 px-5 py-2 rounded-2xl btn-3d-gold !transform-none font-display font-black text-base shadow-xl animate-pulse-glow">
              <Die3DSvg value={6} size={26} />
              <span>{roller.name}&apos;s Turn — Shake Phone to Roll!</span>
            </div>
          )}
          {board.subPhase === 'star_offer' && starBuyer && (
            <div className="flex items-center gap-2.5 px-5 py-2 rounded-2xl btn-3d-gold !transform-none font-display font-black text-base shadow-xl">
              <GoldStarSvg size={22} />
              <span>{starBuyer.name}: Buy a Golden Star on your phone!</span>
            </div>
          )}
          {board.subPhase === 'pre_minigame' && upcomingGame && (
            <div className="flex items-center gap-2.5 px-5 py-2 rounded-2xl btn-3d-primary !transform-none text-white font-display font-black text-base shadow-xl animate-bounce-soft">
              <GameEmblem gameId={upcomingGame.id} size={26} />
              <span>MINIGAME NEXT: {upcomingGame.title}!</span>
            </div>
          )}
          <button
            onClick={onReturnLobby}
            className={`tactile-btn px-4 py-2 rounded-xl text-sm font-extrabold border ${
              isLight ? 'bg-slate-900/5 hover:bg-slate-900/10 border-slate-300' : 'bg-white/10 hover:bg-white/20 border-white/15'
            }`}
          >
            Exit Board
          </button>
        </div>
      </div>

      {/* Main Split: Illustrated North Pole Map + Live Standings */}
      <div className="flex-1 grid grid-cols-12 gap-4 min-h-0">
        {/* Scenic 24-Tile North Pole Wonderland Board */}
        <div
          className={`col-span-9 relative rounded-[1.75rem] overflow-hidden border shadow-2xl ${
            isLight ? 'border-white bg-sky-100' : 'border-white/20 bg-slate-950'
          }`}
        >
          {/* Rich Illustrated North Pole Map SVG */}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
            <defs>
              <radialGradient id="npSky" cx="50%" cy="46%" r="72%">
                <stop offset="0%" stopColor={isLight ? '#FFFFFF' : '#1E3F6B'} />
                <stop offset="55%" stopColor={isLight ? '#E0F2FE' : '#102442'} />
                <stop offset="100%" stopColor={isLight ? '#BAE6FD' : '#071327'} />
              </radialGradient>
              <linearGradient id="auroraBand" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#34D399" stopOpacity="0" />
                <stop offset="35%" stopColor="#34D399" stopOpacity="0.22" />
                <stop offset="68%" stopColor="#38BDF8" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#A855F7" stopOpacity="0" />
              </linearGradient>
              <radialGradient id="frozenPond" cx="45%" cy="42%" r="55%">
                <stop offset="0%" stopColor={isLight ? '#E0F2FE' : '#38BDF8'} stopOpacity={isLight ? '0.95' : '0.36'} />
                <stop offset="100%" stopColor={isLight ? '#7DD3FC' : '#0369A1'} stopOpacity={isLight ? '0.6' : '0.18'} />
              </radialGradient>
            </defs>

            {/* Sky / snow ground base */}
            <rect width="100" height="100" fill="url(#npSky)" />

            {/* Subtle aurora ribbon on dark themes */}
            {!isLight && (
              <path
                d="M 0 12 Q 25 2 50 13 T 100 10 L 100 26 Q 75 30 50 22 T 0 28 Z"
                fill="url(#auroraBand)"
              />
            )}

            {/* Distant snow-capped hills */}
            <path
              d="M 0 28 Q 16 14 34 26 T 68 24 T 100 28 L 100 100 L 0 100 Z"
              fill={isLight ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.035)'}
            />
            <path
              d="M 0 74 Q 24 64 50 75 T 100 72 L 100 100 L 0 100 Z"
              fill={isLight ? 'rgba(186,230,253,0.45)' : 'rgba(15,38,70,0.45)'}
            />

            {/* Central Frozen Star Lake */}
            <ellipse
              cx="50"
              cy="50"
              rx="22"
              ry="16.5"
              fill="url(#frozenPond)"
              stroke={isLight ? '#FFFFFF' : 'rgba(186,230,253,0.3)'}
              strokeWidth="0.7"
            />
            <ellipse
              cx="46"
              cy="45"
              rx="10"
              ry="4"
              fill="#FFFFFF"
              opacity={isLight ? '0.55' : '0.1'}
            />

            {/* Cozy Illuminated North Pole Cottages */}
            <g transform="translate(21, 46)" opacity={isLight ? 0.92 : 0.85}>
              <rect x="-3.4" y="0" width="6.8" height="4.8" rx="0.6" fill="#92400E" />
              <polygon points="-4.2,0.4 0,-3.4 4.2,0.4" fill="#DC2626" stroke="#FFFFFF" strokeWidth="0.6" />
              <rect x="-1.9" y="1.4" width="1.5" height="1.5" rx="0.2" fill="#FDE047" />
              <rect x="0.6" y="1.4" width="1.5" height="1.5" rx="0.2" fill="#FDE047" />
            </g>
            <g transform="translate(79, 48)" opacity={isLight ? 0.92 : 0.85}>
              <rect x="-3.4" y="0" width="6.8" height="4.8" rx="0.6" fill="#78350F" />
              <polygon points="-4.2,0.4 0,-3.4 4.2,0.4" fill="#059669" stroke="#FFFFFF" strokeWidth="0.6" />
              <rect x="-1.9" y="1.4" width="1.5" height="1.5" rx="0.2" fill="#FDE047" />
              <rect x="0.6" y="1.4" width="1.5" height="1.5" rx="0.2" fill="#FDE047" />
            </g>

            {/* Frosted Alpine Evergreen Trees */}
            {PINE_CLUSTERS.map(([px, py, sc], i) => (
              <g key={i} transform={`translate(${px}, ${py}) scale(${sc})`} opacity={isLight ? 0.78 : 0.58}>
                <polygon points="0,-4.4 -3.2,1.6 3.2,1.6" fill={isLight ? '#15803D' : '#10B981'} />
                <polygon points="0,-2.0 -3.8,3.6 3.8,3.6" fill={isLight ? '#166534' : '#059669'} />
                <polygon points="0,-4.4 -1.4,-1.8 1.4,-1.8" fill="#FFFFFF" opacity="0.7" />
                <rect x="-0.7" y="3.5" width="1.4" height="1.6" fill="#78350F" />
              </g>
            ))}

            {/* Two-layer Festive Candy-Cane Winding Trail Path */}
            <polyline
              points={loopPoints}
              fill="none"
              stroke={isLight ? 'rgba(15,23,42,0.12)' : 'rgba(0,0,0,0.48)'}
              strokeWidth="4.0"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polyline
              points={loopPoints}
              fill="none"
              stroke={isLight ? '#FFFFFF' : 'rgba(241,245,249,0.72)'}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polyline
              points={loopPoints}
              fill="none"
              stroke="#E63946"
              strokeWidth="1.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="1.8 1.8"
              opacity="0.88"
            />
          </svg>

          {/* Center Village Plaque Emblem */}
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-center pointer-events-none select-none flex flex-col items-center">
            <BrandCrest theme="christmas" size={50} />
            <div className="font-display font-black text-lg tracking-wider mt-1.5 drop-shadow">STAR TRAIL</div>
            <div
              className={`mt-1 px-3 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider inline-flex items-center gap-1 border ${
                isLight
                  ? 'bg-white/85 border-slate-200 text-slate-800'
                  : 'bg-slate-900/75 border-white/15 text-amber-300'
              }`}
            >
              <GoldCoinSvg size={13} />
              <span>{board.starCost} →</span>
              <GoldStarSvg size={13} />
            </div>
          </div>

          {/* 24 Elevated 3D Board Tiles + Player Tokens */}
          {BOARD_TILES.map((tile) => {
            const pal = TILE_PALETTE[tile.type] ?? TILE_PALETTE.coins;
            const hasActiveStar = board.starTileIndex === tile.index;
            const occupants = playersByTile[tile.index] || [];

            return (
              <div
                key={tile.index}
                style={{ left: `${tile.x}%`, top: `${tile.y}%` }}
                className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
              >
                {/* Pulsing golden halo behind the active Star Gazebo */}
                {hasActiveStar && (
                  <div className="absolute w-24 h-24 rounded-full bg-amber-400/25 blur-md animate-pulse pointer-events-none" />
                )}

                <div
                  className={`relative flex items-center justify-center rounded-full border-2 transition-transform ${
                    hasActiveStar ? 'w-14 h-14 scale-110 ring-4 ring-yellow-300/90 animate-pulse' : 'w-11 h-11'
                  }`}
                  style={{
                    background: hasActiveStar
                      ? 'linear-gradient(180deg, #FEF08A 0%, #F59E0B 60%, #B45309 100%)'
                      : `linear-gradient(180deg, ${pal.top} 0%, ${pal.bot} 100%)`,
                    borderColor: hasActiveStar ? '#FFFFFF' : pal.ring,
                    boxShadow: hasActiveStar
                      ? '0 5px 0 #92400E, 0 0 24px rgba(250,204,21,0.75)'
                      : '0 4px 0 rgba(15,23,42,0.55), 0 6px 14px rgba(0,0,0,0.35), inset 0 2px 2px rgba(255,255,255,0.4)',
                  }}
                  title={tile.label}
                >
                  <BoardTileIconSvg type={hasActiveStar ? 'star_spot' : tile.type} size={hasActiveStar ? 28 : 20} />
                  {hasActiveStar && (
                    <span className="absolute -top-6 whitespace-nowrap px-2.5 py-0.5 rounded-full bg-gradient-to-r from-yellow-300 to-amber-400 text-slate-950 font-display text-[10px] font-black shadow-lg border border-white">
                      STAR HERE!
                    </span>
                  )}
                </div>

                {/* Players standing on this tile */}
                {occupants.length > 0 && (
                  <div className="absolute -top-9 flex items-center -space-x-2.5 z-20">
                    {occupants.map((p) => {
                      const active = board.activeRollerId === p.id;
                      return (
                        <div
                          key={p.id}
                          className={`transition-all duration-300 rounded-full ${
                            active ? 'scale-125 -translate-y-2 z-30 ring-2 ring-amber-300 shadow-[0_0_16px_rgba(250,204,21,0.7)]' : ''
                          }`}
                        >
                          <PlayerAvatar avatarId={p.avatarId} hatId={p.hatId} color={p.color} size={38} bounce={active} />
                        </div>
                      );
                    })}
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
                    ? 'bg-gradient-to-r from-amber-300 to-yellow-400 text-slate-950 border-white'
                    : board.lastEvent.kind === 'chaos'
                    ? 'bg-gradient-to-r from-rose-600 to-red-600 text-white border-rose-300'
                    : 'bg-slate-900/92 text-white border-white/25'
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
        <div className={`col-span-3 rounded-[1.75rem] p-4 flex flex-col gap-2.5 overflow-y-auto ${glass}`}>
          <div className="flex items-center justify-between px-1 mb-1">
            <h2 className="font-display font-black text-lg">Standings</h2>
            <span className="text-[11px] font-extrabold uppercase tracking-wider opacity-65">{players.length} Players</span>
          </div>
          {sortedStandings.map((p, idx) => {
            const st = board.players[p.id];
            const isRolling = board.activeRollerId === p.id;
            return (
              <div
                key={p.id}
                className={`flex items-center gap-2.5 p-2.5 rounded-2xl border transition-all ${
                  isRolling
                    ? 'bg-amber-400/20 border-amber-400 shadow-lg scale-[1.02]'
                    : isLight
                    ? 'bg-white/85 border-slate-200'
                    : 'bg-white/[0.06] border-white/12'
                }`}
              >
                <div
                  className={`font-display font-black text-sm w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                    idx === 0 ? 'bg-amber-400 text-slate-950' : 'bg-white/10 opacity-80'
                  }`}
                >
                  {idx + 1}
                </div>
                <PlayerAvatar avatarId={p.avatarId} hatId={p.hatId} color={p.color} size={42} bounce={isRolling} />
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-sm truncate flex items-center gap-1.5">
                    <span className="truncate">{p.name}</span>
                    {st?.lastRoll && (
                      <span className="inline-flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded-md bg-white/15 font-black shrink-0">
                        <Die3DSvg value={st.lastRoll} size={14} />
                        <span>{st.lastRoll}</span>
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-xs font-extrabold mt-1">
                    <span className="text-amber-400 inline-flex items-center gap-1">
                      <GoldStarSvg size={14} />
                      <span>{st?.stars ?? 0}</span>
                    </span>
                    <span className="text-sky-400 inline-flex items-center gap-1">
                      <GoldCoinSvg size={14} />
                      <span>{st?.coins ?? 0}</span>
                    </span>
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
