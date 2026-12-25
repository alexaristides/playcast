import React from 'react';
import { CheckCircle2, Crosshair, ShieldAlert, Smartphone, X } from 'lucide-react';
import type { MotionSensitivity } from './motionEngine';
import { useMotionController } from './useMotion';

interface MotionCalibrationSheetProps {
  open: boolean;
  onClose: () => void;
}

export const MotionCalibrationSheet: React.FC<MotionCalibrationSheetProps> = ({ open, onClose }) => {
  const motion = useMotionController({
    enabled: open,
    profile: 'bowling',
  });

  if (!open) return null;

  return (
    <div
      data-testid="motion-sheet"
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm max-h-full overflow-y-auto overscroll-contain rounded-[2rem] glass-dark border border-white/25 text-white p-4 sm:p-5 shadow-2xl space-y-4 animate-pop-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-sky-500/20 border border-sky-400/35 flex items-center justify-center">
              <Smartphone className="w-5 h-5 text-sky-400" />
            </div>
            <div>
              <h2 className="font-display font-black text-lg leading-tight">Motion &amp; Gyro Calibration</h2>
              <p className="text-[11px] opacity-70">Wii MotionPlus Sensor Fusion</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="tactile-btn p-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15"
            aria-label="Close Calibration"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Status / Permission Banner */}
        {motion.status === 'needs_https' && (
          <div className="p-3 rounded-2xl bg-amber-500/20 border border-amber-400/40 text-xs space-y-1">
            <div className="font-extrabold text-amber-300 flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4" />
              <span>HTTPS Needed for Phone Gyro Sensors</span>
            </div>
            <p className="opacity-90 leading-snug">
              iOS &amp; Android browsers require HTTPS for motion sensors. Play on fun.geniustechnologies.uk for full Wii Motion &amp; Gyro, or use Touch Backup locally!
            </p>
          </div>
        )}

        {motion.status === 'unsupported' && (
          <div className="p-3 rounded-2xl bg-white/10 border border-white/20 text-xs font-semibold leading-snug">
            This device has no motion sensors, so games use touch controls.
          </div>
        )}

        {motion.status === 'prompt' && (
          <button
            data-testid="enable-motion-btn"
            onClick={motion.requestPermission}
            className="tactile-btn btn-3d-sky w-full py-3.5 rounded-2xl font-display font-black text-base flex items-center justify-center gap-2"
          >
            <Smartphone className="w-5 h-5" />
            <span>Tap to Enable iOS Motion &amp; Gyro</span>
          </button>
        )}

        {motion.status === 'denied' && (
          <div className="p-3 rounded-2xl bg-rose-500/20 border border-rose-400/40 text-xs font-semibold leading-snug">
            Motion access was declined, so games use touch controls. To switch motion on, fully close this browser
            tab, open the game link again and choose <strong>Allow</strong> when asked.
          </div>
        )}

        {/* Live Artificial Horizon / Tilt Bubble */}
        <div className="rounded-2xl wii-chassis border border-white/15 p-4 flex flex-col items-center gap-3">
          <div className="text-[11px] font-black uppercase tracking-wider opacity-80 flex items-center gap-1.5">
            {motion.sensorAlive && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />}
            <span>Live Gyro Horizon · {motion.sensorAlive ? 'Sensors Active' : 'Waiting for Sensors'}</span>
          </div>

          <div className="relative w-36 h-36 rounded-full bg-sky-950/70 border-2 border-sky-400/45 flex items-center justify-center shadow-inner">
            <div className="absolute inset-x-0 h-px bg-white/15" />
            <div className="absolute inset-y-0 w-px bg-white/15" />
            <div className="w-6 h-6 rounded-full border border-dashed border-amber-300/60" />
            <div
              className="absolute w-7 h-7 rounded-full bg-amber-400 border-2 border-white shadow-[0_0_12px_rgba(250,204,21,0.7)] transition-transform duration-75"
              style={{
                transform: `translate(${motion.liveTilt.steerX * 52}px, ${-motion.liveTilt.aimY * 52}px)`,
              }}
            />
          </div>

          <div className="w-full flex items-center justify-between text-[11px] font-bold opacity-85">
            <span>Roll: {motion.liveTilt.rawRollDeg}°</span>
            <span>Yaw: {motion.liveTilt.yawDeg}°</span>
            <span>Pitch: {motion.liveTilt.rawPitchDeg}°</span>
          </div>

          <div className="w-full px-2.5 py-1.5 rounded-xl bg-white/6 border border-white/10 text-[10px] opacity-80 leading-snug text-center">
            iPhone tip: PLAYCAST auto-clears typing history on join. If iOS ever shows &ldquo;Undo Typing&rdquo;, toggle off{' '}
            <strong>Settings → Accessibility → Touch → Shake to Undo</strong>.
          </div>

          {/* Live Swing Velocity Meter */}
          <div className="w-full">
            <div className="flex justify-between text-[11px] font-extrabold mb-1">
              <span>PRACTICE SWING METER</span>
              <span className="text-amber-300">{Math.round(motion.liveIntensity * 100)}%</span>
            </div>
            <div className="h-3 rounded-full bg-slate-900 overflow-hidden border border-white/15">
              <div
                className="h-full bg-gradient-to-r from-emerald-400 via-amber-400 to-rose-500 transition-all duration-75"
                style={{ width: `${Math.round(motion.liveIntensity * 100)}%` }}
              />
            </div>
          </div>

          {motion.lastSwing && (
            <div className="w-full px-3 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-center text-xs font-extrabold text-emerald-300">
              SWING DETECTED! Power {Math.round(motion.lastSwing.power * 100)}% · Aim{' '}
              {motion.lastSwing.direction > 0.15 ? 'Right' : motion.lastSwing.direction < -0.15 ? 'Left' : 'Center'} ·
              Spin {motion.lastSwing.spin > 0.2 ? 'Hook R' : motion.lastSwing.spin < -0.2 ? 'Hook L' : 'Flat'}
            </div>
          )}
        </div>

        {/* Sensitivity Selector */}
        <div>
          <div className="text-[11px] font-black uppercase tracking-wider opacity-75 mb-1.5">Swing &amp; Tilt Sensitivity</div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'gentle', label: 'Gentle (Kids)' },
                { id: 'standard', label: 'Standard' },
                { id: 'pro', label: 'Pro Crisp' },
              ] as Array<{ id: MotionSensitivity; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                onClick={() => motion.setSensitivity(opt.id)}
                className={`tactile-btn py-2 rounded-xl text-xs font-extrabold border ${
                  motion.sensitivity === opt.id
                    ? 'btn-3d-gold !transform-none !shadow'
                    : 'bg-white/10 border-white/15'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            data-testid="recenter-gyro-btn"
            onClick={motion.recenter}
            className="tactile-btn py-3 rounded-2xl bg-sky-500/25 border border-sky-400/45 font-display font-extrabold text-xs flex items-center justify-center gap-1.5"
          >
            <Crosshair className="w-4 h-4 text-sky-300" />
            <span>Zero / Recenter</span>
          </button>
          <button
            onClick={onClose}
            className="tactile-btn btn-3d-gold py-3 rounded-2xl font-display font-black text-sm"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
