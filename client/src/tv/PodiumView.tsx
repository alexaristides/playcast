import React, { useEffect, useRef } from 'react';
import type {
  CupStateSnapshot,
  GameResultsPayload,
  ModeResultsPayload,
  PartyModeType,
  PartyTheme,
} from '@shared/types';
import { Award, Home, RotateCcw, Sparkles } from 'lucide-react';
import { MedalSvg, TrophyCrestSvg } from '../components/GameArtwork';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { audioEngine } from './audio';

interface PodiumViewProps {
  theme: PartyTheme;
  mode: PartyModeType;
  gameResults: GameResultsPayload | null;
  modeResults: ModeResultsPayload | null;
  cup: CupStateSnapshot | null;
  onContinue: () => void;
  onReplay: () => void;
  onEndShuffle: () => void;
  onLobby: () => void;
}

export const PodiumView: React.FC<PodiumViewProps> = ({
  theme,
  mode,
  gameResults,
  modeResults,
  cup,
  onContinue,
  onReplay,
  onEndShuffle,
  onLobby,
}) => {
  const isLight = theme === 'wii';
  const glass = isLight ? 'glass-light' : 'glass-dark';
  const confettiRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    audioEngine.playSfx('win');
    const canvas = confettiRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    const colors = ['#FACC15', '#E63946', '#10B981', '#38BDF8', '#EC4899', '#A855F7'];
    const pieces = Array.from({ length: 84 }, (_, i) => ({
      x: Math.random(),
      y: -Math.random() * 0.8,
      vy: 0.16 + Math.random() * 0.24,
      vx: (Math.random() - 0.5) * 0.08,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 6,
      w: 8 + Math.random() * 7,
      h: 5 + Math.random() * 5,
      color: colors[i % colors.length],
    }));

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    let prev = performance.now();
    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const p of pieces) {
        p.x = (p.x + p.vx * dt + 1) % 1;
        p.y += p.vy * dt;
        p.rot += p.vrot * dt;
        if (p.y > 1.08) {
          p.y = -0.05;
          p.x = Math.random();
        }
        ctx.save();
        ctx.translate(p.x * canvas.width, p.y * canvas.height);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);

  const isModeFinal = Boolean(modeResults);
  const title = isModeFinal ? modeResults!.title : gameResults?.headline ?? 'Match Results';
  const subtitle = isModeFinal
    ? 'Grand Living Room Celebration!'
    : `${gameResults?.gameTitle ?? ''} · Complete!`;

  const rows = isModeFinal
    ? modeResults!.standings.map((s) => ({
        playerId: s.playerId,
        name: s.name,
        color: s.color,
        avatarId: s.avatarId,
        hatId: s.hatId,
        rank: s.rank,
        main: `${s.primaryScore} ${s.primaryLabel}`,
        sub: `${s.secondaryScore} ${s.secondaryLabel}`,
      }))
    : (gameResults?.entries ?? []).map((e) => ({
        playerId: e.playerId,
        name: e.name,
        color: e.color,
        avatarId: e.avatarId,
        hatId: e.hatId,
        rank: e.rank,
        main: `${e.score} pts`,
        sub:
          mode === 'board'
            ? `+${e.coinsAwarded} Board Coins · ${e.statText}`
            : mode === 'cup' || mode === 'shuffle'
            ? `+${e.pointsAwarded} Cup Pts · ${e.statText}`
            : e.statText,
      }));

  const top3 = rows.slice(0, 3);
  const podiumOrder = [top3[1], top3[0], top3[2]].filter(Boolean);

  const continueLabel = isModeFinal
    ? 'Back to Party Lobby'
    : mode === 'board'
    ? 'Return to North Pole Board →'
    : mode === 'cup'
    ? cup && cup.currentIndex >= cup.gameIds.length
      ? 'Reveal Final Cup Podium'
      : `Next Cup Event (${(cup?.currentIndex ?? 0) + 1}/${cup?.gameIds.length ?? 5}) →`
    : mode === 'shuffle'
    ? 'Spin Next Random Game'
    : 'Back to Lobby';

  return (
    <div className="relative z-10 h-full w-full flex flex-col justify-between p-6 md:p-7 gap-5 overflow-y-auto">
      <canvas ref={confettiRef} className="fixed inset-0 pointer-events-none z-0" />

      {/* Header */}
      <div className="relative z-10 text-center animate-pop-in">
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full btn-3d-gold !transform-none font-display font-black text-sm uppercase tracking-wider mb-2.5 shadow-xl">
          <TrophyCrestSvg size={20} />
          <span>{subtitle}</span>
        </div>
        <h1 className="font-display text-4xl md:text-5xl font-black tracking-tight drop-shadow">{title}</h1>
      </div>

      {/* Animated Top-3 Metallic Podium + Full Roster */}
      <div className="relative z-10 grid grid-cols-12 gap-6 items-center flex-1 min-h-0">
        {/* Podium Stage with Overhead Spotlights */}
        <div className="col-span-12 lg:col-span-6 relative flex items-end justify-center gap-4 pt-8 pb-2">
          {/* Dramatic soft radial spotlight behind champion */}
          <div className="absolute inset-x-10 top-0 bottom-0 bg-gradient-to-b from-amber-300/18 via-amber-400/8 to-transparent rounded-full blur-2xl pointer-events-none" />

          {podiumOrder.map((p) => {
            const isFirst = p.rank === 1;
            const isSecond = p.rank === 2;
            const heightClass = isFirst ? 'h-56' : isSecond ? 'h-42' : 'h-34';
            return (
              <div key={p.playerId} className="relative z-10 flex flex-col items-center w-36 md:w-44 animate-pop-in">
                <div
                  className={`rounded-full p-1 ${
                    isFirst ? 'ring-4 ring-amber-300/80 shadow-[0_0_32px_rgba(251,191,36,0.55)]' : ''
                  }`}
                >
                  <PlayerAvatar avatarId={p.avatarId} hatId={p.hatId} color={p.color} size={isFirst ? 94 : 74} bounce={isFirst} />
                </div>
                <div className="font-display font-black text-lg mt-2.5 truncate max-w-full drop-shadow-sm">
                  {p.name}
                </div>
                <div
                  className={`text-xs font-black px-2.5 py-0.5 rounded-full mb-2.5 ${
                    isFirst ? 'bg-amber-400/25 text-amber-300' : 'opacity-80'
                  }`}
                >
                  {p.main}
                </div>
                <div
                  className={`w-full ${heightClass} rounded-t-[1.75rem] flex flex-col items-center justify-start pt-4 shadow-2xl border-t-4 border-x border-white/25 relative overflow-hidden`}
                  style={{
                    minHeight: isFirst ? 215 : isSecond ? 160 : 128,
                    background: isFirst
                      ? 'linear-gradient(180deg, #FDE047 0%, #F59E0B 38%, #92400E 100%)'
                      : isSecond
                      ? 'linear-gradient(180deg, #E2E8F0 0%, #94A3B8 42%, #334155 100%)'
                      : 'linear-gradient(180deg, #FDBA74 0%, #D97706 42%, #7C2D12 100%)',
                    borderTopColor: isFirst ? '#FEF9C3' : '#FFFFFF',
                  }}
                >
                  {/* Vertical brushed metallic sheen */}
                  <div className="absolute inset-y-0 left-3 w-4 bg-white/15 skew-x-[-10deg] pointer-events-none" />
                  <MedalSvg rank={p.rank} size={isFirst ? 60 : 48} className="drop-shadow-lg" />
                  <span className="font-display font-black text-2xl text-white mt-1.5 drop-shadow">#{p.rank}</span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Full 2-8 Leaderboard + Bonus Awards */}
        <div className="col-span-12 lg:col-span-6 flex flex-col gap-4 min-h-0">
          <div className={`rounded-[1.75rem] p-5 flex flex-col gap-2 overflow-y-auto max-h-[420px] ${glass}`}>
            <div className="flex items-center justify-between mb-1">
              <h2 className="font-display font-black text-xl">Full Standings</h2>
              <span className="text-xs font-extrabold uppercase tracking-wider opacity-60">{rows.length} Players</span>
            </div>
            {rows.map((r) => (
              <div
                key={r.playerId}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-2xl border ${
                  r.rank === 1
                    ? 'bg-amber-400/20 border-amber-400/60 shadow-md'
                    : isLight
                    ? 'bg-white/85 border-slate-200'
                    : 'bg-white/[0.06] border-white/12'
                }`}
              >
                <div className="w-8 flex justify-center shrink-0">
                  {r.rank <= 3 ? (
                    <MedalSvg rank={r.rank} size={30} />
                  ) : (
                    <span className="font-display font-black text-base opacity-70">#{r.rank}</span>
                  )}
                </div>
                <PlayerAvatar avatarId={r.avatarId} hatId={r.hatId} color={r.color} size={40} />
                <div className="flex-1 min-w-0">
                  <div className="font-bold truncate">{r.name}</div>
                  <div className="text-xs opacity-75 truncate">{r.sub}</div>
                </div>
                <div className="font-display font-black text-lg text-amber-400 whitespace-nowrap">{r.main}</div>
              </div>
            ))}
          </div>

          {modeResults && modeResults.awards.length > 0 && (
            <div className={`rounded-[1.75rem] p-5 ${glass}`}>
              <h3 className="font-display font-black text-lg mb-3 text-amber-400 flex items-center gap-2">
                <Sparkles className="w-5 h-5" />
                <span>Special Holiday Awards</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {modeResults.awards.map((aw, idx) => {
                  const winner = modeResults.standings.find((s) => s.playerId === aw.playerId);
                  return (
                    <div
                      key={idx}
                      className={`p-3.5 rounded-2xl border ${
                        isLight ? 'bg-white/90 border-slate-200' : 'bg-white/8 border-white/15'
                      }`}
                    >
                      <div className="w-9 h-9 rounded-xl bg-amber-400/20 border border-amber-400/40 flex items-center justify-center mb-2">
                        <Award className="w-5 h-5 text-amber-400" />
                      </div>
                      <div className="font-display font-black text-sm">{aw.title}</div>
                      <div className="text-xs font-extrabold text-amber-400 mt-0.5">{winner?.name}</div>
                      <div className="text-[11px] opacity-75 mt-1 leading-snug">{aw.description}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Action Bar */}
      <div className="relative z-10 flex flex-wrap items-center justify-center gap-4 pb-1">
        <button
          onClick={onContinue}
          className="tactile-btn btn-3d-primary px-9 py-4 rounded-2xl text-white font-display font-black text-xl"
        >
          {continueLabel}
        </button>

        {!isModeFinal && mode === 'quickplay' && (
          <button
            onClick={onReplay}
            className={`tactile-btn px-6 py-4 rounded-2xl font-display font-extrabold text-lg flex items-center gap-2 ${glass}`}
          >
            <RotateCcw className="w-5 h-5" />
            <span>Play Again</span>
          </button>
        )}

        {!isModeFinal && mode === 'shuffle' && (
          <button
            onClick={onEndShuffle}
            className={`tactile-btn px-6 py-4 rounded-2xl font-display font-extrabold text-lg flex items-center gap-2 ${glass}`}
          >
            <TrophyCrestSvg size={22} />
            <span>End &amp; Crown Champion</span>
          </button>
        )}

        {!isModeFinal && mode !== 'quickplay' && (
          <button
            onClick={onLobby}
            className="tactile-btn px-6 py-4 rounded-2xl bg-white/10 hover:bg-white/20 font-bold text-base border border-white/15 flex items-center gap-2"
          >
            <Home className="w-5 h-5" />
            <span>Lobby</span>
          </button>
        )}
      </div>
    </div>
  );
};
