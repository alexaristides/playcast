import React from 'react';

/**
 * Physical Nintendo Wii / Switch hardware-grade SVG controller artwork.
 * Crisp at Retina DPR, animated with live gyro tilt & swing velocity.
 */

export const BowlingHardwareSvg: React.FC<{ active?: boolean; intensity?: number; color?: string }> = ({
  active = false,
  intensity = 0,
  color = '#2563EB',
}) => (
  <svg viewBox="0 0 160 160" className="w-36 h-36 drop-shadow-[0_12px_24px_rgba(0,0,0,0.5)]">
    <defs>
      <radialGradient id="wiiBowlBall" cx="34%" cy="28%" r="72%">
        <stop offset="0%" stopColor="#93C5FD" />
        <stop offset="42%" stopColor={color} />
        <stop offset="100%" stopColor="#0F172A" />
      </radialGradient>
    </defs>
    {/* Kinetic velocity outer ring */}
    <circle
      cx="80"
      cy="80"
      r={64 + intensity * 10}
      fill="none"
      stroke={active ? '#FACC15' : '#38BDF8'}
      strokeWidth={active ? 4 : 2.5}
      strokeDasharray="16 10"
      opacity={0.35 + intensity * 0.65}
    />
    {/* Glossy bowling ball */}
    <circle cx="80" cy="82" r="50" fill="url(#wiiBowlBall)" stroke={active ? '#FEF08A' : '#BAE6FD'} strokeWidth="3.5" />
    {/* Specular glaze */}
    <ellipse cx="62" cy="59" rx="17" ry="9" fill="#FFFFFF" opacity="0.34" transform="rotate(-28 62 59)" />
    {/* Sculpted thumb & finger holes */}
    <circle cx="82" cy="64" r="6" fill="#020617" stroke="#60A5FA" strokeOpacity="0.45" strokeWidth="1.5" />
    <circle cx="96" cy="72" r="6" fill="#020617" stroke="#60A5FA" strokeOpacity="0.45" strokeWidth="1.5" />
    <circle cx="81" cy="83" r="6.8" fill="#020617" stroke="#60A5FA" strokeOpacity="0.45" strokeWidth="1.5" />
    {/* Wii B-Trigger grip arc at bottom */}
    <path
      d="M 48 124 Q 80 142 112 124"
      fill="none"
      stroke={active ? '#FDE047' : '#94A3B8'}
      strokeWidth="6"
      strokeLinecap="round"
    />
  </svg>
);

export const TennisRacketSvg: React.FC<{ hot?: boolean }> = ({ hot = false }) => (
  <svg viewBox="0 0 160 160" className="w-36 h-36 drop-shadow-[0_12px_22px_rgba(0,0,0,0.45)]">
    <defs>
      <linearGradient id="racketFrame" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor={hot ? '#FEF08A' : '#34D399'} />
        <stop offset="55%" stopColor={hot ? '#F59E0B' : '#059669'} />
        <stop offset="100%" stopColor="#0F172A" />
      </linearGradient>
    </defs>
    {/* Racket head */}
    <g transform="rotate(-24 76 80)">
      <ellipse cx="76" cy="54" rx="34" ry="44" fill="#10B981" fillOpacity="0.16" stroke="url(#racketFrame)" strokeWidth="8.5" />
      {/* Woven strings */}
      <g stroke="#E2E8F0" strokeWidth="1.5" opacity="0.78">
        <line x1="56" y1="22" x2="56" y2="86" />
        <line x1="66" y1="14" x2="66" y2="94" />
        <line x1="76" y1="12" x2="76" y2="96" />
        <line x1="86" y1="14" x2="86" y2="94" />
        <line x1="96" y1="22" x2="96" y2="86" />
        <line x1="47" y1="36" x2="105" y2="36" />
        <line x1="43" y1="50" x2="109" y2="50" />
        <line x1="44" y1="64" x2="108" y2="64" />
        <line x1="50" y1="78" x2="102" y2="78" />
      </g>
      {/* Throat */}
      <path d="M 60 93 L 76 116 L 92 93" fill="none" stroke="url(#racketFrame)" strokeWidth="6.5" strokeLinejoin="round" />
      {/* Wrapped grip handle */}
      <rect x="69" y="112" width="14" height="36" rx="5" fill="#F8FAFC" stroke="#94A3B8" strokeWidth="2" />
      <path d="M69 120 L83 124 M69 129 L83 133 M69 138 L83 142" stroke="#CBD5E1" strokeWidth="2" />
    </g>
    {/* Fuzzy optic yellow tennis ball */}
    <circle cx="118" cy="112" r="20" fill="#BEF264" stroke="#65A30D" strokeWidth="2.5" />
    <path d="M104 101 Q118 112 104 123 M132 101 Q118 112 132 123" fill="none" stroke="#FFFFFF" strokeWidth="3" />
  </svg>
);

export const GolfClubSvg: React.FC<{ active?: boolean }> = ({ active = false }) => (
  <svg viewBox="0 0 160 160" className="w-36 h-36 drop-shadow-[0_12px_22px_rgba(0,0,0,0.45)]">
    <defs>
      <linearGradient id="clubHead" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#F8FAFC" />
        <stop offset="50%" stopColor="#94A3B8" />
        <stop offset="100%" stopColor="#1E293B" />
      </linearGradient>
    </defs>
    {/* Pendulum arc guide */}
    <path
      d="M 28 92 A 64 64 0 0 0 132 92"
      fill="none"
      stroke={active ? '#34D399' : '#FFFFFF'}
      strokeOpacity={active ? 0.85 : 0.25}
      strokeWidth="4"
      strokeDasharray="8 8"
      strokeLinecap="round"
    />
    {/* Shaft */}
    <line x1="94" y1="18" x2="62" y2="112" stroke="#E2E8F0" strokeWidth="6" strokeLinecap="round" />
    <line x1="94" y1="18" x2="84" y2="48" stroke="#0F172A" strokeWidth="9" strokeLinecap="round" />
    {/* Brushed Titanium Driver Head */}
    <path
      d="M 55 106 L 71 108 L 96 116 C 102 119 102 132 92 135 L 54 134 C 46 133 46 114 55 106 Z"
      fill="url(#clubHead)"
      stroke="#FFFFFF"
      strokeWidth="2.2"
      strokeLinejoin="round"
    />
    {/* Golf ball on wooden tee */}
    <rect x="114" y="128" width="5" height="16" rx="2" fill="#F59E0B" />
    <circle cx="116.5" cy="116" r="14" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="2" />
    <circle cx="112" cy="112" r="1.5" fill="#CBD5E1" />
    <circle cx="119" cy="111" r="1.5" fill="#CBD5E1" />
    <circle cx="115" cy="118" r="1.5" fill="#CBD5E1" />
  </svg>
);

export const SluggerBatSvg: React.FC<{ hot?: boolean }> = ({ hot = false }) => (
  <svg viewBox="0 0 160 160" className="w-36 h-36 drop-shadow-[0_12px_22px_rgba(0,0,0,0.45)]">
    <defs>
      <linearGradient id="ashWood" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stopColor="#FDE68A" />
        <stop offset="50%" stopColor="#D97706" />
        <stop offset="100%" stopColor="#92400E" />
      </linearGradient>
    </defs>
    <g transform="rotate(-38 80 80)">
      <path d="M 68 12 Q 80 4 92 12 L 87 104 L 73 104 Z" fill="url(#ashWood)" stroke="#FEF3C7" strokeWidth="2.2" />
      {/* Sweet spot glow ring */}
      <rect x="69" y="28" width="22" height="12" rx="4" fill={hot ? '#FEF08A' : '#EF4444'} opacity="0.85" />
      <rect x="72" y="102" width="16" height="36" rx="4" fill="#1E293B" />
      <rect x="66" y="135" width="28" height="10" rx="5" fill="#451A03" />
    </g>
    {/* Stitched Baseball */}
    <circle cx="118" cy="48" r="22" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="2.2" />
    <path d="M105 34 Q114 48 105 62 M131 34 Q122 48 131 62" fill="none" stroke="#EF4444" strokeWidth="3" strokeDasharray="4 3" />
  </svg>
);

export const FishingRodSvg: React.FC<{ bite?: boolean }> = ({ bite = false }) => (
  <svg viewBox="0 0 160 160" className="w-36 h-36 drop-shadow-[0_12px_22px_rgba(0,0,0,0.45)]">
    {/* Flexible curved fishing rod */}
    <path
      d={bite ? 'M 28 138 Q 62 34 128 52' : 'M 28 138 Q 68 58 124 30'}
      fill="none"
      stroke="#E2E8F0"
      strokeWidth="6.5"
      strokeLinecap="round"
    />
    <path d="M 28 138 L 44 114" stroke="#78350F" strokeWidth="11" strokeLinecap="round" />
    {/* Brass spinning reel */}
    <circle cx="48" cy="118" r="14" fill="#F59E0B" stroke="#FEF08A" strokeWidth="2.5" />
    <circle cx="48" cy="118" r="5" fill="#1E293B" />
    {/* Fishing line & bobber */}
    <path
      d={bite ? 'M 128 52 Q 134 90 122 122' : 'M 124 30 L 124 116'}
      fill="none"
      stroke="#BAE6FD"
      strokeWidth="2.2"
      strokeDasharray="4 3"
    />
    <g transform={bite ? 'translate(122, 122)' : 'translate(124, 118)'}>
      <circle cx="0" cy="0" r="14" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="2" />
      <path d="M -14 0 A 14 14 0 0 1 14 0 Z" fill="#EF4444" />
      {bite && <circle cx="0" cy="0" r="22" fill="none" stroke="#FDE047" strokeWidth="3" strokeDasharray="6 5" />}
    </g>
  </svg>
);

export const TugRopeSvg: React.FC<{ golden?: boolean }> = ({ golden = false }) => (
  <svg viewBox="0 0 160 160" className="w-36 h-36 drop-shadow-[0_12px_22px_rgba(0,0,0,0.45)]">
    {/* Braided rope diagonal */}
    <path d="M 16 112 Q 80 80 144 48" fill="none" stroke="#B45309" strokeWidth="22" strokeLinecap="round" />
    <path
      d="M 16 112 Q 80 80 144 48"
      fill="none"
      stroke={golden ? '#FEF08A' : '#F59E0B'}
      strokeWidth="15"
      strokeLinecap="round"
      strokeDasharray="10 8"
    />
    {/* Center surge core knot */}
    <circle
      cx="80"
      cy="80"
      r={golden ? 28 : 22}
      fill={golden ? '#FACC15' : '#EF4444'}
      stroke="#FFFFFF"
      strokeWidth="4"
    />
    <polygon points="83,64 69,82 79,82 76,97 91,78 81,78" fill="#FFFFFF" />
  </svg>
);

export const QuickDrawCrestSvg: React.FC<{ drawNow?: boolean }> = ({ drawNow = false }) => (
  <svg viewBox="0 0 160 160" className="w-36 h-36 drop-shadow-[0_12px_22px_rgba(0,0,0,0.5)]">
    <circle
      cx="80"
      cy="80"
      r="60"
      fill={drawNow ? '#FACC15' : '#1E293B'}
      stroke={drawNow ? '#FFFFFF' : '#38BDF8'}
      strokeWidth="6"
    />
    <circle cx="80" cy="80" r="46" fill="none" stroke="#FFFFFF" strokeOpacity="0.3" strokeWidth="2" strokeDasharray="8 6" />
    <polygon
      points="88,28 52,86 78,86 70,132 108,72 82,72"
      fill={drawNow ? '#0F172A' : '#FACC15'}
      stroke="#FFFFFF"
      strokeWidth="3"
      strokeLinejoin="round"
    />
  </svg>
);

export const WiiWheelSvg: React.FC<{
  steerVal: number;
  mode: 'sleigh' | 'chimney' | 'kart';
  turboPct?: number;
}> = ({ steerVal, mode, turboPct = 0 }) => (
  <div
    className="relative w-48 h-48 flex items-center justify-center transition-transform duration-75"
    style={{ transform: `rotate(${steerVal * 52}deg)` }}
  >
    <svg viewBox="0 0 200 200" className="w-full h-full drop-shadow-[0_16px_28px_rgba(0,0,0,0.55)]">
      <defs>
        <linearGradient id="wheelRim" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="50%" stopColor="#CBD5E1" />
          <stop offset="100%" stopColor="#475569" />
        </linearGradient>
        <linearGradient id="wheelSpoke" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#E2E8F0" />
          <stop offset="100%" stopColor="#64748B" />
        </linearGradient>
      </defs>

      {/* Outer glossy sculpted racing wheel rim */}
      <circle cx="100" cy="100" r="82" fill="none" stroke="#0F172A" strokeWidth="24" />
      <circle cx="100" cy="100" r="82" fill="none" stroke="url(#wheelRim)" strokeWidth="18" />
      <circle cx="100" cy="100" r="82" fill="none" stroke="#FFFFFF" strokeOpacity="0.4" strokeWidth="3" />

      {/* Top 12-o'clock racing alignment band */}
      <path d="M 90 18 A 82 82 0 0 1 110 18" fill="none" stroke="#EF4444" strokeWidth="19" />

      {/* Curved Turbo / Delivery LED strip along top inner rim */}
      {turboPct > 0 && (
        <path
          d="M 54 44 A 68 68 0 0 1 146 44"
          fill="none"
          stroke={turboPct >= 45 ? '#FACC15' : '#38BDF8'}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={`${Math.round((turboPct / 100) * 115)} 200`}
        />
      )}

      {/* Brushed aluminum 3-spoke chassis */}
      <rect x="26" y="92" width="148" height="16" rx="8" fill="url(#wheelSpoke)" stroke="#334155" strokeWidth="2" />
      <rect x="91" y="100" width="18" height="72" rx="8" fill="url(#wheelSpoke)" stroke="#334155" strokeWidth="2" />

      {/* Sculpted center medallion hub */}
      <circle cx="100" cy="100" r="30" fill="#0F172A" stroke="#FACC15" strokeWidth="4" />
      <circle cx="100" cy="100" r="23" fill="#1E293B" />
      {mode === 'kart' ? (
        // A star shard, the thing the kart race is about.
        <path
          d="M100 82 L105 95 L118 100 L105 105 L100 118 L95 105 L82 100 L95 95 Z"
          fill="#FACC15"
          stroke="#FEF9C3"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      ) : mode === 'sleigh' ? (
        <g>
          <path d="M84 106 H116 C120 106 122 100 118 98" fill="none" stroke="#FACC15" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M87 95 H111 L107 104 H89 Z" fill="#EF4444" />
        </g>
      ) : (
        <g>
          <rect x="88" y="94" width="24" height="16" rx="3" fill="#EF4444" />
          <rect x="97.5" y="94" width="5" height="16" fill="#FACC15" />
          <rect x="86" y="90" width="28" height="6" rx="2" fill="#FB7185" />
        </g>
      )}
    </svg>
  </div>
);

export const MemoryBellSvg: React.FC<{ pad: number; size?: number }> = ({ pad, size = 44 }) => {
  const s = { width: size, height: size };
  if (pad === 0) {
    return (
      <svg viewBox="0 0 48 48" style={s}>
        <polygon points="24,6 29.5,17.5 42,19 33,27.5 35.5,40 24,33.8 12.5,40 15,27.5 6,19 18.5,17.5" fill="#FEF08A" stroke="#FFFFFF" strokeWidth="2.2" strokeLinejoin="round" />
      </svg>
    );
  }
  if (pad === 1) {
    return (
      <svg viewBox="0 0 48 48" style={s}>
        <path d="M24 8 C16 8 13 14 13 24 V31 L9 35 H39 L35 31 V24 C35 14 32 8 24 8 Z" fill="#FFFFFF" stroke="#BFDBFE" strokeWidth="2" strokeLinejoin="round" />
        <circle cx="24" cy="39" r="3.8" fill="#FEF08A" />
      </svg>
    );
  }
  if (pad === 2) {
    return (
      <svg viewBox="0 0 48 48" style={s}>
        <polygon points="24,7 12,24 18,24 9,37 39,37 30,24 36,24" fill="#FFFFFF" stroke="#A7F3D0" strokeWidth="2" strokeLinejoin="round" />
        <rect x="21" y="37" width="6" height="5" rx="1.5" fill="#78350F" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 48 48" style={s}>
      <ellipse cx="24" cy="18" rx="15" ry="6" fill="#FEF9C3" stroke="#FFFFFF" strokeWidth="2" />
      <path d="M9 18 V32 C9 36 16 39 24 39 C32 39 39 36 39 32 V18" fill="#B45309" stroke="#FFFFFF" strokeWidth="2" />
      <path d="M12 22 L20 35 L28 22 L36 35" fill="none" stroke="#FEF08A" strokeWidth="2.5" strokeLinejoin="round" />
    </svg>
  );
};

export const CookieShapeSvg: React.FC<{ shapeId: number; size?: number }> = ({ shapeId, size = 28 }) => {
  const s = { width: size, height: size };
  if (shapeId === 0) {
    return (
      <svg viewBox="0 0 36 36" style={s}>
        <polygon points="18,4 8,19 13,19 6,29 30,29 23,19 28,19" fill="#B45309" stroke="#FDE68A" strokeWidth="2" strokeLinejoin="round" />
        <rect x="15.5" y="29" width="5" height="4" rx="1" fill="#78350F" />
      </svg>
    );
  }
  if (shapeId === 1) {
    return (
      <svg viewBox="0 0 36 36" style={s}>
        <polygon points="18,4 22,13 32,14 24.5,20.5 26.5,31 18,26 9.5,31 11.5,20.5 4,14 14,13" fill="#B45309" stroke="#FDE68A" strokeWidth="2" strokeLinejoin="round" />
      </svg>
    );
  }
  if (shapeId === 2) {
    return (
      <svg viewBox="0 0 36 36" style={s}>
        <circle cx="18" cy="23" r="9" fill="#B45309" stroke="#FDE68A" strokeWidth="2" />
        <circle cx="18" cy="11" r="6" fill="#B45309" stroke="#FDE68A" strokeWidth="2" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 36 36" style={s}>
      <path d="M18 5 C12 5 9 10 9 18 V24 L6 27 H30 L27 24 V18 C27 10 24 5 18 5 Z" fill="#B45309" stroke="#FDE68A" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="18" cy="30" r="2.8" fill="#FDE68A" />
    </svg>
  );
};

export const CookieToppingSvg: React.FC<{ toppingId: number; size?: number }> = ({ toppingId, size = 24 }) => {
  const s = { width: size, height: size };
  if (toppingId === 0) {
    return (
      <svg viewBox="0 0 32 32" style={s}>
        <rect x="7" y="10" width="8" height="3.5" rx="1.7" fill="#F43F5E" transform="rotate(-25 11 12)" />
        <rect x="17" y="9" width="8" height="3.5" rx="1.7" fill="#38BDF8" transform="rotate(30 21 11)" />
        <rect x="12" y="19" width="8" height="3.5" rx="1.7" fill="#FACC15" transform="rotate(12 16 21)" />
        <rect x="19" y="21" width="7" height="3.5" rx="1.7" fill="#10B981" transform="rotate(-35 22 22)" />
      </svg>
    );
  }
  if (toppingId === 1) {
    return (
      <svg viewBox="0 0 32 32" style={s}>
        <path d="M12 27 V12 C12 7 20 7 20 12" fill="none" stroke="#FFFFFF" strokeWidth="5.5" strokeLinecap="round" />
        <path d="M12 27 V12 C12 7 20 7 20 12" fill="none" stroke="#EF4444" strokeWidth="5.5" strokeDasharray="4 4" strokeLinecap="round" />
      </svg>
    );
  }
  if (toppingId === 2) {
    return (
      <svg viewBox="0 0 32 32" style={s}>
        <circle cx="16" cy="19" r="8" fill="#E11D48" stroke="#FDA4AF" strokeWidth="1.5" />
        <path d="M16 11 Q20 5 25 6" fill="none" stroke="#10B981" strokeWidth="2.5" strokeLinecap="round" />
        <circle cx="13" cy="17" r="2" fill="#FFFFFF" opacity="0.6" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 32 32" style={s}>
      <polygon points="16,4 19,12 27,13 21,18 23,27 16,22.5 9,27 11,18 5,13 13,12" fill="#FACC15" stroke="#FEF9C3" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
};
