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
  start: { top: '#FB7185', bot: '#BE123C', ring: '#FFFFFF' },
  coins: { top: '#38BDF8', bot: '#1D4ED8', ring: '#FFFFFF' },
  present: { top: '#F472B6', bot: '#BE185D', ring: '#FFFFFF' },
  star_spot: { top: '#FDE047', bot: '#CA8A04', ring: '#FFFFFF' },
  blizzard: { top: '#67E8F9', bot: '#0284C7', ring: '#FFFFFF' },
  shortcut: { top: '#34D399', bot: '#047857', ring: '#FFFFFF' },
  steal: { top: '#A78BFA', bot: '#5B21B6', ring: '#FFFFFF' },
  bonus: { top: '#FBBF24', bot: '#B45309', ring: '#FFFFFF' },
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

  const playersByTile: Record<number, PlayerProfile[]> = {};
  for (const p of players) {
    const idx = board.players[p.id]?.tileIndex ?? 0;
    if (!playersByTile[idx]) playersByTile[idx] = [];
    playersByTile[idx].push(p);
  }

  const loopPoints = [...BOARD_TILES, BOARD_TILES[0]].map((t) => `${t.x},${t.y}`).join(' ');

  return (
    <div
      data-testid="tv-board"
      className="relative z-10 h-full w-full flex flex-col p-3 wide:p-4 gap-3 wide:gap-3.5 overflow-y-auto overscroll-contain wide:overflow-hidden"
    >
      {/* Arcade Top Board HUD */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-4 wide:px-5 py-2.5 rounded-[1.75rem] shrink-0 ${glass}`}
      >
        <div className="flex items-center gap-3 wide:gap-3.5 min-w-0">
          <BrandCrest theme="christmas" size={44} />
          <div>
            <h1 className="font-arcade text-lg sm:text-2xl tracking-wide leading-none game-stroke-sm">North Pole Star Trail</h1>
            <p className="text-xs md:text-sm opacity-90 mt-1 flex items-center gap-1.5 font-extrabold">
              <span>
                Turn <span className="text-amber-300">{board.turn}</span> of {board.maxTurns}
              </span>
              <span className="opacity-45">·</span>
              <span className="inline-flex items-center gap-1">
                <span>Golden Star =</span>
                <GoldCoinSvg size={15} />
                <span className="text-amber-300">{board.starCost}</span>
              </span>
            </p>
          </div>
        </div>

        {/* Active Turn Banner */}
        <div className="flex flex-wrap items-center justify-end gap-2 wide:gap-3 ml-auto">
          {board.subPhase === 'rolling' && roller && (
            <div className="flex items-center gap-2.5 px-3 sm:px-5 py-2 rounded-2xl btn-3d-gold !transform-none font-display font-bold text-sm sm:text-base shadow-xl animate-pulse-glow">
              <Die3DSvg value={6} size={26} />
              <span>{roller.name}&apos;s Turn — Shake Phone to Roll!</span>
            </div>
          )}
          {board.subPhase === 'star_offer' && starBuyer && (
            <div className="flex items-center gap-2.5 px-3 sm:px-5 py-2 rounded-2xl btn-3d-gold !transform-none font-display font-bold text-sm sm:text-base shadow-xl">
              <GoldStarSvg size={22} />
              <span>{starBuyer.name}: Buy a Golden Star on your phone!</span>
            </div>
          )}
          {board.subPhase === 'pre_minigame' && upcomingGame && (
            <div className="flex items-center gap-2.5 px-3 sm:px-5 py-2 rounded-2xl btn-3d-primary !transform-none text-white font-display font-bold text-sm sm:text-base shadow-xl animate-bounce-soft">
              <GameEmblem gameId={upcomingGame.id} size={26} />
              <span>MINIGAME NEXT: {upcomingGame.title}!</span>
            </div>
          )}
          <button
            data-testid="board-exit-btn"
            onClick={onReturnLobby}
            className={`tactile-btn shrink-0 px-4 py-2 rounded-2xl text-sm font-black border-2 ${
              isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-white/15 hover:bg-white/25 border-white/25'
            }`}
          >
            Exit Board
          </button>
        </div>
      </div>

      {/* Main Split: Mario-Party Illustrated Island Board + Standings */}
      <div className="flex flex-col wide:grid wide:grid-cols-12 gap-3 wide:gap-4 wide:flex-1 wide:min-h-0">
        {/* Genuine Studio-Painted North Pole Island Board */}
        <div className="wide:col-span-9 relative shrink-0 wide:shrink aspect-[4/3] landscape:aspect-[2/1] wide:aspect-auto rounded-[2rem] overflow-hidden border-[3px] border-white/45 shadow-2xl bg-sky-950">
          <img
            src="/art/board-northpole.jpg"
            alt="North Pole Star Trail Island"
            className="absolute inset-0 w-full h-full object-cover"
          />

          {/* Subtle top/bottom vignette for HUD legibility while keeping the island crisp */}
          <div
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                'radial-gradient(circle at 50% 50%, rgba(15,23,42,0) 54%, rgba(7,19,42,0.34) 100%)',
            }}
          />

          {/* Glowing Candy-Cane Trail Overlay connecting all 24 board tiles */}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none">
            <polyline
              points={loopPoints}
              fill="none"
              stroke="rgba(15,23,42,0.45)"
              strokeWidth="3.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <polyline
              points={loopPoints}
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="2.3"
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
            />
          </svg>

          {/* 24 Elevated 3D Mario-Party Board Spaces + Bouncing Player Tokens */}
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
                {hasActiveStar && (
                  <div className="absolute w-24 h-24 rounded-full bg-amber-300/45 blur-md animate-pulse pointer-events-none" />
                )}

                <div
                  className={`relative flex items-center justify-center rounded-full border-[3px] transition-transform ${
                    hasActiveStar ? 'w-14 h-14 scale-115 ring-4 ring-yellow-200 animate-pulse' : 'w-11 h-11'
                  }`}
                  style={{
                    background: hasActiveStar
                      ? 'linear-gradient(180deg, #FEF08A 0%, #F59E0B 60%, #B45309 100%)'
                      : `linear-gradient(180deg, ${pal.top} 0%, ${pal.bot} 100%)`,
                    borderColor: pal.ring,
                    boxShadow: hasActiveStar
                      ? '0 5px 0 #92400E, 0 0 28px rgba(250,204,21,0.9)'
                      : '0 4px 0 rgba(15,23,42,0.65), 0 8px 16px rgba(0,0,0,0.45), inset 0 2px 2px rgba(255,255,255,0.55)',
                  }}
                  title={tile.label}
                >
                  <BoardTileIconSvg type={hasActiveStar ? 'star_spot' : tile.type} size={hasActiveStar ? 28 : 21} />
                  {hasActiveStar && (
                    <span className="absolute -top-6 whitespace-nowrap px-2.5 py-0.5 rounded-full bg-gradient-to-r from-yellow-300 to-amber-400 text-slate-950 font-display text-[10px] font-black shadow-xl border-2 border-white">
                      STAR HERE!
                    </span>
                  )}
                </div>

                {occupants.length > 0 && (
                  <div className="absolute -top-9 flex items-center -space-x-2.5 z-20">
                    {occupants.map((p) => {
                      const active = board.activeRollerId === p.id;
                      return (
                        <div
                          key={p.id}
                          className={`transition-all duration-300 rounded-full ${
                            active
                              ? 'scale-125 -translate-y-2 z-30 ring-4 ring-amber-300 shadow-[0_0_20px_rgba(250,204,21,0.85)]'
                              : ''
                          }`}
                        >
                          <PlayerAvatar avatarId={p.avatarId} hatId={p.hatId} color={p.color} size={40} bounce={active} />
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}

          {/* Event Feed Toast */}
          {board.lastEvent && (
            <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 max-w-xl w-full px-4">
              <div
                className={`px-6 py-3.5 rounded-2xl shadow-2xl border-2 flex items-center justify-between gap-4 backdrop-blur-xl ${
                  board.lastEvent.kind === 'star'
                    ? 'btn-3d-gold !transform-none'
                    : board.lastEvent.kind === 'chaos'
                    ? 'btn-3d-primary !transform-none text-white'
                    : 'bg-slate-950/88 text-white border-white/40'
                }`}
              >
                <div>
                  <div className="font-display font-bold text-lg leading-tight">{board.lastEvent.title}</div>
                  <div className="text-sm font-bold opacity-90">{board.lastEvent.detail}</div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Sidebar: Live Star & Coin Standings */}
        <div className={`wide:col-span-3 rounded-[2rem] p-4 flex flex-col gap-2.5 wide:overflow-y-auto ${glass}`}>
          <div className="flex items-center justify-between px-1 mb-0.5">
            <h2 className="font-display font-bold text-lg">Standings</h2>
            <span className="text-[11px] font-black uppercase tracking-wider opacity-75">{players.length} Players</span>
          </div>
          {sortedStandings.map((p, idx) => {
            const st = board.players[p.id];
            const isRolling = board.activeRollerId === p.id;
            return (
              <div
                key={p.id}
                className={`flex items-center gap-2.5 p-2.5 rounded-2xl border-2 transition-all ${
                  isRolling
                    ? 'bg-amber-400/28 border-amber-300 shadow-lg scale-[1.02]'
                    : isLight
                    ? 'bg-white/90 border-slate-200'
                    : 'bg-white/10 border-white/15'
                }`}
              >
                <div
                  className={`font-display font-bold text-sm w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                    idx === 0 ? 'bg-amber-400 text-slate-950' : 'bg-black/25'
                  }`}
                >
                  {idx + 1}
                </div>
                <PlayerAvatar avatarId={p.avatarId} hatId={p.hatId} color={p.color} size={42} bounce={isRolling} />
                <div className="flex-1 min-w-0">
                  <div className="font-extrabold text-sm truncate flex items-center gap-1.5">
                    <span className="truncate">{p.name}</span>
                    {st?.lastRoll && (
                      <span className="inline-flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded-md bg-white/20 font-black shrink-0">
                        <Die3DSvg value={st.lastRoll} size={14} />
                        <span>{st.lastRoll}</span>
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-xs font-black mt-1">
                    <span className="text-amber-300 inline-flex items-center gap-1">
                      <GoldStarSvg size={14} />
                      <span>{st?.stars ?? 0}</span>
                    </span>
                    <span className="text-sky-300 inline-flex items-center gap-1">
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
