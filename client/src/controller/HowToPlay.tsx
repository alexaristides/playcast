import React, { useEffect, useState } from 'react';
import { GAME_MAP } from '@shared/games';
import { getGameInstructions } from '@shared/instructions';
import type { GameId } from '@shared/types';
import { Hand, HelpCircle, Home, Smartphone, X } from 'lucide-react';
import { GameEmblem } from '../components/GameArtwork';

export type ControlMode = 'motion' | 'touch';

/** The numbered "what to do with this phone" steps for one control mode. */
export const HowToPlaySteps: React.FC<{ gameId: GameId; mode: ControlMode; compact?: boolean }> = ({
  gameId,
  mode,
  compact,
}) => {
  const info = getGameInstructions(gameId);
  const steps = mode === 'motion' && info.motion ? info.motion : info.touch;
  return (
    <div className={compact ? 'space-y-1.5' : 'space-y-2'}>
      {mode === 'motion' && info.motion && info.hold && (
        <div className="flex items-start gap-2 px-3 py-2 rounded-xl bg-sky-500/15 border border-sky-300/30 text-sky-100 text-[13px] font-bold leading-snug">
          <Smartphone className="w-4 h-4 mt-0.5 shrink-0 text-sky-300" />
          <span>{info.hold}</span>
        </div>
      )}
      <ol className={compact ? 'space-y-1.5' : 'space-y-2'}>
        {steps.map((step, i) => (
          <li key={i} className="flex items-start gap-2.5 text-[14px] font-bold leading-snug">
            <span className="w-6 h-6 rounded-full bg-amber-300 text-slate-950 font-display font-black text-xs flex items-center justify-center shrink-0 mt-px">
              {i + 1}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
    </div>
  );
};

/** Small pill saying which controls this phone is using right now. */
export const ControlModePill: React.FC<{ mode: ControlMode }> = ({ mode }) => (
  <span
    data-testid="control-mode-pill"
    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider border ${
      mode === 'motion'
        ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
        : 'bg-white/10 border-white/25 text-white/90'
    }`}
  >
    {mode === 'motion' ? <Smartphone className="w-3.5 h-3.5" /> : <Hand className="w-3.5 h-3.5" />}
    <span>{mode === 'motion' ? 'Motion controls' : 'Touch controls'}</span>
  </span>
);

/** Round "?" button for the controller header. */
export const HowToPlayButton: React.FC<{ onClick: () => void }> = ({ onClick }) => (
  <button
    type="button"
    data-testid="how-to-play-btn"
    onClick={onClick}
    aria-label="How to play"
    title="How to play"
    className="tactile-btn w-8 h-8 rounded-xl bg-amber-300/20 border border-amber-200/45 flex items-center justify-center shrink-0"
  >
    <HelpCircle className="w-4 h-4 text-amber-200" />
  </button>
);

/** The instructions again, any time during a game. Shows both ways to play for motion games. */
export const HowToPlaySheet: React.FC<{
  open: boolean;
  onClose: () => void;
  gameId: GameId;
  /** Only for the VIP player: ends the game for everyone and returns to the lobby. */
  onEndGame?: () => void;
}> = ({ open, onClose, gameId, onEndGame }) => {
  // Ending the game for the whole room takes two taps, so a slip of the thumb cannot do it.
  const [confirmEnd, setConfirmEnd] = useState(false);
  useEffect(() => {
    if (!open) setConfirmEnd(false);
  }, [open]);

  if (!open) return null;
  const def = GAME_MAP[gameId];
  const info = getGameInstructions(gameId);

  return (
    <div
      data-testid="how-to-play-sheet"
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm max-h-full overflow-y-auto overscroll-contain rounded-[2rem] glass-dark border border-white/25 text-white p-5 shadow-2xl space-y-4 animate-pop-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
              <GameEmblem gameId={gameId} size={34} />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-black text-lg leading-tight truncate">{def.title}</h2>
              <p className="text-[11px] opacity-70 font-bold uppercase tracking-wider">How to play</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="tactile-btn p-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 shrink-0"
            aria-label="Close how to play"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm font-bold text-amber-200 leading-snug">{info.goal}</p>

        {info.motion ? (
          <>
            <section className="space-y-2">
              <ControlModePill mode="motion" />
              <HowToPlaySteps gameId={gameId} mode="motion" compact />
            </section>
            <section className="space-y-2">
              <ControlModePill mode="touch" />
              <HowToPlaySteps gameId={gameId} mode="touch" compact />
            </section>
            <p className="text-[11px] font-semibold opacity-70 leading-snug">
              {gameId === 'archery'
                ? 'Switch any time with the Gyro Scope / Touch Drag button at the top of your controller.'
                : gameId === 'deadsector'
                ? 'Switch any time with the Gyro Gun / Touch Aim button at the top of your controller.'
                : 'Switch any time with the Touch Backup / Wii Motion button at the bottom of your controller.'}
            </p>
          </>
        ) : (
          <HowToPlaySteps gameId={gameId} mode="touch" compact />
        )}

        <button
          type="button"
          onClick={onClose}
          className="tactile-btn btn-3d-gold w-full py-3 rounded-2xl font-display font-black text-base"
        >
          Got it
        </button>

        {onEndGame && (
          <div className="pt-3 border-t border-white/15 space-y-2">
            <div className="text-[11px] font-black uppercase tracking-wider opacity-70">Host controls</div>
            <button
              type="button"
              data-testid="host-end-game-btn"
              onClick={() => (confirmEnd ? onEndGame() : setConfirmEnd(true))}
              className={`tactile-btn w-full py-3 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 border ${
                confirmEnd ? 'bg-rose-600 border-rose-300 text-white' : 'bg-white/10 border-white/15'
              }`}
            >
              <Home className="w-4 h-4" />
              <span>{confirmEnd ? 'Tap again to end the game for everyone' : 'End game & back to lobby'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
