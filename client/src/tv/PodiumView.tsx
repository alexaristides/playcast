import React, { useEffect, useRef } from 'react';
import type {
  BoardStateSnapshot,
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
  /** Board snapshot (optional): lets the Continue button say what it really does after the last turn. */
  board?: BoardStateSnapshot | null;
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
  board,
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
    const pieces = Array.from({ length: 90 }, (_, i) => ({
      x: Math.random(),
      y: -Math.random() * 0.8,
      vy: 0.16 + Math.random() * 0.24,
      vx: (Math.random() - 0.5) * 0.08,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 6,
      w: 9 + Math.random() * 7,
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

  // The cup has already advanced past the game these results are for, so "past the last game" on a
  // real cup means this WAS the finale, which the server scores at x1.5 (CupMode.applyGameResults).
  const isCupFinale = mode === 'cup' && !!cup && !cup.isShuffle && cup.currentIndex >= cup.gameIds.length;
  const cupPointsFor = (pointsAwarded: number) => (isCupFinale ? Math.round(pointsAwarded * 1.5) : pointsAwarded);
  const title = isModeFinal ? modeResults!.title : gameResults?.headline ?? 'Match Results';
  const subtitle = isModeFinal
    ? 'Grand Party Celebration!'
    : mode === 'coop'
    ? `${gameResults?.gameTitle ?? ''} · Co-Op Mission Debrief`
    : mode === 'practice'
    ? `${gameResults?.gameTitle ?? ''} · Practice Complete!`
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
            ? `+${cupPointsFor(e.pointsAwarded)} Cup Pts${isCupFinale ? ' (Finale x1.5)' : ''} · ${e.statText}`
            : e.statText,
      }));

  const top3 = rows.slice(0, 3);
  const podiumOrder = [top3[1], top3[0], top3[2]].filter(Boolean);

  const continueLabel = isModeFinal
    ? 'Back to Party Lobby'
    : mode === 'board'
    ? // After the last turn's minigame Continue goes to the final board podium, not back to the board.
      board
      ? board.subPhase === 'finished'
        ? 'Reveal Final Board Podium'
        : 'Return to North Pole Board →'
      : 'Continue →'
    : mode === 'cup'
    ? cup && cup.currentIndex >= cup.gameIds.length
      ? 'Reveal Final Cup Podium'
      : `Next Cup Event (${(cup?.currentIndex ?? 0) + 1}/${cup?.gameIds.length ?? 5}) →`
    : mode === 'shuffle'
    ? 'Spin Next Random Game'
    : 'Back to Lobby';

  return (
    <div
      data-testid="tv-podium"
      className="relative z-10 h-full w-full flex flex-col justify-between p-3 sm:p-6 md:p-7 gap-3 sm:gap-5 overflow-y-auto overscroll-contain"
    >
      <canvas ref={confettiRef} className="fixed inset-0 pointer-events-none z-0" />

      {/* Header */}
      <div className="relative z-10 text-center animate-pop-in shrink-0">
        <div className="inline-flex items-center gap-2 px-5 py-1.5 rounded-full btn-3d-gold !transform-none font-display font-bold text-sm uppercase tracking-wider mb-2.5 shadow-xl">
          <TrophyCrestSvg size={22} />
          <span>{subtitle}</span>
        </div>
        <h1 className="font-arcade text-2xl sm:text-4xl wide:tall:text-5xl tracking-wide game-stroke-lg">{title}</h1>
      </div>

      {/* Animated Top-3 Metallic Podium + Full Roster */}
      <div className="relative z-10 grid grid-cols-12 gap-4 sm:gap-6 items-center flex-1 shrink-0">
        <div className="col-span-12 lg:col-span-6 relative flex items-end justify-center gap-2 sm:gap-4 pt-4 sm:pt-8 pb-2">
          <div className="absolute inset-x-10 top-0 bottom-0 bg-gradient-to-b from-amber-300/28 via-amber-400/12 to-transparent rounded-full blur-2xl pointer-events-none" />

          {podiumOrder.map((p) => {
            const isFirst = p.rank === 1;
            const isSecond = p.rank === 2;
            return (
              <div key={p.playerId} className="relative z-10 flex flex-col items-center w-[31%] max-w-[9rem] md:max-w-[11rem] min-w-0 animate-pop-in">
                <div
                  className={`rounded-full p-1 ${
                    isFirst ? 'ring-4 ring-amber-300 shadow-[0_0_34px_rgba(251,191,36,0.75)]' : ''
                  }`}
                >
                  <PlayerAvatar avatarId={p.avatarId} hatId={p.hatId} color={p.color} size={isFirst ? 96 : 76} bounce={isFirst} />
                </div>
                <div className="font-display font-bold text-base sm:text-xl mt-2.5 truncate max-w-full game-stroke-sm">
                  {p.name}
                </div>
                <div
                  className={`text-xs font-black px-3 py-0.5 rounded-full mb-2.5 shadow ${
                    isFirst ? 'bg-amber-300 text-slate-950' : 'bg-black/45 text-white'
                  }`}
                >
                  {p.main}
                </div>
                <div
                  className={`w-full rounded-t-[1.75rem] flex flex-col items-center justify-start pt-3 sm:pt-4 pb-2 shadow-2xl border-t-4 border-x-2 border-white/50 relative overflow-hidden ${
                    isFirst
                      ? 'min-h-[128px] console:min-h-[150px] wide:tall:min-h-[215px]'
                      : isSecond
                      ? 'min-h-[100px] console:min-h-[114px] wide:tall:min-h-[160px]'
                      : 'min-h-[84px] console:min-h-[92px] wide:tall:min-h-[128px]'
                  }`}
                  style={{
                    background: isFirst
                      ? 'linear-gradient(180deg, #FEF08A 0%, #F59E0B 38%, #92400E 100%)'
                      : isSecond
                      ? 'linear-gradient(180deg, #F1F5F9 0%, #94A3B8 42%, #334155 100%)'
                      : 'linear-gradient(180deg, #FDBA74 0%, #D97706 42%, #7C2D12 100%)',
                    borderTopColor: '#FFFFFF',
                  }}
                >
                  <div className="absolute inset-y-0 left-3 w-4 bg-white/20 skew-x-[-10deg] pointer-events-none" />
                  <MedalSvg rank={p.rank} size={isFirst ? 60 : 48} className="drop-shadow-lg" />
                  <span className="font-arcade text-2xl text-white mt-1.5 game-stroke-sm">#{p.rank}</span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Full 2-8 Leaderboard + Bonus Awards */}
        <div className="col-span-12 lg:col-span-6 flex flex-col gap-3 sm:gap-4">
          <div className={`rounded-[2rem] p-4 sm:p-5 flex flex-col gap-2 lg:overflow-y-auto lg:max-h-[420px] ${glass}`}>
            <div className="flex items-center justify-between mb-1">
              <h2 className="font-display font-bold text-xl">Full Standings</h2>
              <span className="text-xs font-black uppercase tracking-wider opacity-70">{rows.length} Players</span>
            </div>
            {rows.map((r) => (
              <div
                key={r.playerId}
                className={`flex items-center gap-3 px-3.5 py-2.5 rounded-2xl border-2 ${
                  r.rank === 1
                    ? 'bg-amber-400/28 border-amber-300 shadow-md'
                    : isLight
                    ? 'bg-white/90 border-slate-200'
                    : 'bg-white/10 border-white/15'
                }`}
              >
                <div className="w-8 flex justify-center shrink-0">
                  {r.rank <= 3 ? (
                    <MedalSvg rank={r.rank} size={30} />
                  ) : (
                    <span className="font-display font-bold text-base opacity-80">#{r.rank}</span>
                  )}
                </div>
                <PlayerAvatar avatarId={r.avatarId} hatId={r.hatId} color={r.color} size={40} />
                <div className="flex-1 min-w-0">
                  <div className="font-extrabold truncate">{r.name}</div>
                  <div className="text-xs font-semibold opacity-80 truncate">{r.sub}</div>
                </div>
                <div className="font-display font-bold text-lg text-amber-300 whitespace-nowrap">{r.main}</div>
              </div>
            ))}
          </div>

          {modeResults && modeResults.awards.length > 0 && (
            <div className={`rounded-[2rem] p-4 sm:p-5 ${glass}`}>
              <h3 className="font-display font-bold text-lg mb-3 text-amber-300 flex items-center gap-2">
                <Sparkles className="w-5 h-5" />
                <span>Special Holiday Awards</span>
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {modeResults.awards.map((aw, idx) => {
                  const winner = modeResults.standings.find((s) => s.playerId === aw.playerId);
                  return (
                    <div
                      key={idx}
                      className={`p-3.5 rounded-2xl border-2 ${
                        isLight ? 'bg-white/90 border-slate-200' : 'bg-white/12 border-white/20'
                      }`}
                    >
                      <div className="w-9 h-9 rounded-xl btn-3d-gold !transform-none !shadow flex items-center justify-center mb-2">
                        <Award className="w-5 h-5" />
                      </div>
                      <div className="font-display font-bold text-sm">{aw.title}</div>
                      <div className="text-xs font-black text-amber-300 mt-0.5">{winner?.name}</div>
                      <div className="text-[11px] opacity-85 font-semibold mt-1 leading-snug">{aw.description}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Action Bar: pinned, so the way on to the next game is always one tap away */}
      <div
        data-testid="podium-actions"
        className="sticky bottom-0 z-20 shrink-0 -mx-1 px-2 pt-6 pb-1 flex flex-wrap items-center justify-center gap-2 sm:gap-4 bg-gradient-to-t from-slate-950/85 via-slate-950/55 to-transparent rounded-b-2xl"
      >
        <button
          data-testid="podium-continue-btn"
          onClick={onContinue}
          className="tactile-btn btn-3d-primary px-6 sm:px-9 py-3 sm:py-4 rounded-2xl text-white font-display font-bold text-lg sm:text-xl"
        >
          {continueLabel}
        </button>

        {!isModeFinal && (mode === 'quickplay' || mode === 'practice' || mode === 'coop') && (
          <button
            data-testid="podium-replay-btn"
            onClick={onReplay}
            className="tactile-btn btn-3d-sky px-5 sm:px-6 py-3 sm:py-4 rounded-2xl font-display font-bold text-base sm:text-lg flex items-center gap-2"
          >
            <RotateCcw className="w-5 h-5" />
            <span>{mode === 'practice' ? 'Practice Again' : 'Play Again'}</span>
          </button>
        )}

        {!isModeFinal && mode === 'shuffle' && (
          <button
            data-testid="podium-end-btn"
            onClick={onEndShuffle}
            className="tactile-btn btn-3d-gold px-5 sm:px-6 py-3 sm:py-4 rounded-2xl font-display font-bold text-base sm:text-lg flex items-center gap-2"
          >
            <TrophyCrestSvg size={22} />
            <span>End &amp; Crown Champion</span>
          </button>
        )}

        {!isModeFinal && mode !== 'quickplay' && (
          <button
            data-testid="podium-lobby-btn"
            onClick={onLobby}
            className="tactile-btn px-6 py-4 rounded-2xl bg-white/15 hover:bg-white/25 font-extrabold text-base border-2 border-white/25 flex items-center gap-2"
          >
            <Home className="w-5 h-5" />
            <span>Lobby</span>
          </button>
        )}
      </div>
    </div>
  );
};
