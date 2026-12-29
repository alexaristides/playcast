import React from 'react';
import type { GameId } from '@shared/types';

/**
 * Custom Nintendo × Apple-grade layered SVG emblems for all the games & key UI icons.
 * Zero raw OS emoji — crisp at 4K OLED TV and Retina iPhone resolutions!
 */
export const GameEmblem: React.FC<{ gameId: GameId; size?: number; className?: string }> = ({
  gameId,
  size = 44,
  className = '',
}) => {
  const s = { width: size, height: size };

  switch (gameId) {
    case 'bowling':
      return (
        <svg viewBox="0 0 64 64" style={s} className={className}>
          <defs>
            <radialGradient id="bBall" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#60A5FA" />
              <stop offset="55%" stopColor="#2563EB" />
              <stop offset="100%" stopColor="#1E3A8A" />
            </radialGradient>
          </defs>
          {/* Two bowling pins */}
          <g transform="translate(22, 6)">
            <ellipse cx="16" cy="36" rx="8" ry="15" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.5" />
            <circle cx="16" cy="14" r="5.5" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.5" />
            <rect x="11" y="21" width="10" height="3.2" rx="1.5" fill="#EF4444" />
          </g>
          <g transform="translate(34, 11) rotate(12 12 24)">
            <ellipse cx="12" cy="32" rx="6.5" ry="12.5" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.5" />
            <circle cx="12" cy="13" r="4.5" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.5" />
            <rect x="8" y="19" width="8" height="2.6" rx="1.2" fill="#EF4444" />
          </g>
          {/* Glossy bowling ball */}
          <circle cx="24" cy="40" r="16" fill="url(#bBall)" stroke="#93C5FD" strokeWidth="1.8" />
          <ellipse cx="18" cy="33" rx="5" ry="3" fill="#FFFFFF" opacity="0.35" transform="rotate(-25 18 33)" />
          <circle cx="25" cy="34" r="2.1" fill="#0F172A" />
          <circle cx="30" cy="37" r="2.1" fill="#0F172A" />
          <circle cx="24" cy="41" r="2.1" fill="#0F172A" />
        </svg>
      );

    case 'tennis':
      return (
        <svg viewBox="0 0 64 64" style={s} className={className}>
          <g transform="rotate(-35 32 32)">
            <ellipse cx="32" cy="21" rx="14" ry="18" fill="#10B981" fillOpacity="0.22" stroke="#34D399" strokeWidth="4" />
            <path d="M23 11 V31 M29 5 V37 M35 5 V37 M41 11 V31 M20 16 H44 M19 22 H45 M21 28 H43" stroke="#E2E8F0" strokeWidth="1.2" opacity="0.85" />
            <path d="M26 37 L32 45 L38 37" fill="none" stroke="#34D399" strokeWidth="3.2" strokeLinejoin="round" />
            <rect x="29.5" y="44" width="5" height="15" rx="2.5" fill="#F8FAFC" stroke="#94A3B8" strokeWidth="1.2" />
          </g>
          <circle cx="46" cy="45" r="9.5" fill="#BEF264" stroke="#65A30D" strokeWidth="1.5" />
          <path d="M39 40 Q46 45 39 50 M53 40 Q46 45 53 50" fill="none" stroke="#FFFFFF" strokeWidth="1.8" />
        </svg>
      );

    case 'archery':
      return (
        <svg viewBox="0 0 64 64" style={s} className={className}>
          <circle cx="32" cy="32" r="24" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="2" />
          <circle cx="32" cy="32" r="18" fill="#0284C7" />
          <circle cx="32" cy="32" r="12.5" fill="#EF4444" />
          <circle cx="32" cy="32" r="6.5" fill="#FACC15" />
          <circle cx="32" cy="32" r="2.5" fill="#B45309" />
          <line x1="32" y1="32" x2="54" y2="10" stroke="#1E293B" strokeWidth="3.2" strokeLinecap="round" />
          <polygon points="48,16 57,13 54,10 51,7" fill="#38BDF8" />
          <polygon points="52,12 60,9 57,6 54,3" fill="#F59E0B" />
        </svg>
      );

    case 'golf':
      return (
        <svg viewBox="0 0 64 64" style={s} className={className}>
          <ellipse cx="32" cy="48" rx="25" ry="10" fill="#16A34A" stroke="#86EFAC" strokeWidth="2" />
          <ellipse cx="30" cy="48" rx="6" ry="2.8" fill="#0F172A" />
          <line x1="30" y1="48" x2="30" y2="10" stroke="#F8FAFC" strokeWidth="3" strokeLinecap="round" />
          <path d="M31 11 L52 18 L31 26 Z" fill="#EF4444" stroke="#FCA5A5" strokeWidth="1.2" />
          <circle cx="44" cy="46" r="5.5" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.2" />
        </svg>
      );

    case 'homerun':
      return (
        <svg viewBox="0 0 64 64" style={s} className={className}>
          <g transform="rotate(-42 32 32)">
            <path d="M27 7 Q32 4 37 7 L35 46 L29 46 Z" fill="#F59E0B" stroke="#FDE68A" strokeWidth="1.5" />
            <rect x="28.5" y="45" width="7" height="11" rx="2" fill="#78350F" />
            <rect x="26" y="54" width="12" height="4" rx="2" fill="#451A03" />
          </g>
          <circle cx="45" cy="21" r="10.5" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1.5" />
          <path d="M39 14 Q44 21 39 28 M51 14 Q46 21 51 28" fill="none" stroke="#EF4444" strokeWidth="2" strokeDasharray="2.5 2" />
        </svg>
      );

    case 'bumper':
      return (
        <svg viewBox="0 0 64 64" style={s} className={className}>
          <ellipse cx="32" cy="40" rx="26" ry="15" fill="#0284C7" />
          <ellipse cx="32" cy="35" rx="24" ry="13" fill="#BAE6FD" stroke="#FFFFFF" strokeWidth="3" />
          <circle cx="24" cy="32" r="9" fill="#EF4444" stroke="#FFFFFF" strokeWidth="2.5" />
          <circle cx="41" cy="34" r="9" fill="#2563EB" stroke="#FFFFFF" strokeWidth="2.5" />
          <path d="M32 16 L35 23 L30 22 L33 29" fill="none" stroke="#FACC15" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'coinrush':
      return (
        <svg viewBox="0 0 64 64" style={s} className={className}>
          <circle cx="24" cy="36" r="15" fill="#F59E0B" stroke="#FEF08A" strokeWidth="3" />
          <circle cx="24" cy="36" r="10" fill="none" stroke="#B45309" strokeWidth="2" />
          <polygon points="44,12 56,26 44,40 32,26" fill="#F43F5E" stroke="#FECDD3" strokeWidth="2.2" />
          <polygon points="44,16 50,26 44,35 38,26" fill="#FDA4AF" opacity="0.5" />
        </svg>
      );

    case 'tugofwar':
      return (
        <svg viewBox="0 0 64 64" style={s} className={className}>
          <path d="M6 34 H58" stroke="#F59E0B" strokeWidth="7" strokeLinecap="round" />
          <path d="M10 34 H54" stroke="#FDE68A" strokeWidth="2" strokeDasharray="6 6" />
          <circle cx="32" cy="34" r="9" fill="#EF4444" stroke="#FFFFFF" strokeWidth="2.5" />
          <polygon points="10,20 22,14 22,26" fill="#EF4444" />
          <polygon points="54,20 42,14 42,26" fill="#3B82F6" />
          <path d="M32 10 L28 20 H34 L30 28" fill="none" stroke="#FACC15" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'fishing':
      return (
        <svg viewBox="0 0 64 64" style={s} className={className}>
          <path d="M12 52 Q20 18 46 14" fill="none" stroke="#CBD5E1" strokeWidth="3.5" strokeLinecap="round" />
          <line x1="46" y1="14" x2="46" y2="38" stroke="#E0F2FE" strokeWidth="1.8" />
          <ellipse cx="32" cy="44" rx="14" ry="8" fill="#38BDF8" stroke="#BAE6FD" strokeWidth="2" />
          <polygon points="44,44 54,37 54,51" fill="#0284C7" />
          <circle cx="26" cy="42" r="2.2" fill="#0F172A" />
          <circle cx="46" cy="30" r="5" fill="#EF4444" stroke="#FFFFFF" strokeWidth="1.8" />
        </svg>
      );

    case 'rhythm':
      return (
        <svg viewBox="0 0 64 64" style={s} className={className}>
          <path d="M24 44 V16 L50 11 V39" fill="none" stroke="#E879F9" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M24 23 L50 18" stroke="#F0ABFC" strokeWidth="3" />
          <ellipse cx="19" cy="45" rx="7.5" ry="5.5" fill="#F43F5E" stroke="#FFFFFF" strokeWidth="2" />
          <ellipse cx="45" cy="40" rx="7.5" ry="5.5" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="2" />
        </svg>
      );

    case 'reflex':
      return (
        <svg viewBox="0 0 64 64" style={s} className={className}>
          <circle cx="32" cy="32" r="24" fill="#F59E0B" fillOpacity="0.2" stroke="#FACC15" strokeWidth="2.5" />
          <polygon points="36,8 17,35 30,35 26,56 48,28 34,28" fill="#FACC15" stroke="#FFFFFF" strokeWidth="2" strokeLinejoin="round" />
        </svg>
      );

    case 'memory':
      return (
        <svg viewBox="0 0 64 64" style={s} className={className}>
          <path d="M32 10 C20 10 15 21 15 35 L11 45 H53 L49 35 C49 21 44 10 32 10 Z" fill="#F59E0B" stroke="#FEF08A" strokeWidth="2.5" strokeLinejoin="round" />
          <circle cx="32" cy="50" r="5.5" fill="#B45309" stroke="#FEF08A" strokeWidth="2" />
          <path d="M23 19 Q26 14 31 15" fill="none" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" opacity="0.7" />
        </svg>
      );

    case 'trivia':
      return (
        <svg viewBox="0 0 64 64" style={s} className={className}>
          <rect x="10" y="10" width="44" height="44" rx="14" fill="#6366F1" stroke="#C7D2FE" strokeWidth="2.5" />
          <path d="M24 25 C24 19 39 18 39 26 C39 31 32 32 32 37" fill="none" stroke="#FFFFFF" strokeWidth="5" strokeLinecap="round" />
          <circle cx="32" cy="45" r="3.2" fill="#FACC15" />
        </svg>
      );

    case 'snowball':
      return (
        <svg viewBox="0 0 64 64" style={s} className={className}>
          <circle cx="36" cy="28" r="16" fill="#E0F2FE" stroke="#FFFFFF" strokeWidth="3" />
          <circle cx="31" cy="23" r="5" fill="#FFFFFF" opacity="0.8" />
          <path d="M10 46 L23 36 M8 36 L19 29 M18 52 L28 43" stroke="#38BDF8" strokeWidth="3.5" strokeLinecap="round" />
        </svg>
      );

    case 'sleigh':
      return (
        <svg viewBox="0 0 64 64" style={s} className={className}>
          <path d="M10 48 H48 Q56 48 56 39" fill="none" stroke="#FACC15" strokeWidth="4.5" strokeLinecap="round" />
          <line x1="20" y1="48" x2="20" y2="38" stroke="#FACC15" strokeWidth="3" />
          <line x1="40" y1="48" x2="40" y2="38" stroke="#FACC15" strokeWidth="3" />
          <path d="M12 24 H34 L46 38 H14 Q10 38 12 24 Z" fill="#DC2626" stroke="#FCA5A5" strokeWidth="2" strokeLinejoin="round" />
          <rect x="14" y="20" width="22" height="5" rx="2.5" fill="#FACC15" />
        </svg>
      );

    case 'giftstack':
      return (
        <svg viewBox="0 0 64 64" style={s} className={className}>
          <rect x="12" y="34" width="40" height="22" rx="4" fill="#F43F5E" stroke="#FFFFFF" strokeWidth="2" />
          <rect x="29" y="34" width="6" height="22" fill="#FACC15" />
          <rect x="18" y="16" width="28" height="18" rx="4" fill="#10B981" stroke="#FFFFFF" strokeWidth="2" />
          <rect x="29" y="16" width="6" height="18" fill="#FACC15" />
          <path d="M32 16 C25 8 20 12 26 16 M32 16 C39 8 44 12 38 16" fill="none" stroke="#FDE047" strokeWidth="3" strokeLinecap="round" />
        </svg>
      );

    case 'chimney':
      return (
        <svg viewBox="0 0 64 64" style={s} className={className}>
          <polygon points="8,44 32,26 56,44 56,56 8,56" fill="#334155" stroke="#94A3B8" strokeWidth="2" />
          <rect x="34" y="14" width="16" height="24" rx="2.5" fill="#B91C1C" stroke="#FCA5A5" strokeWidth="2" />
          <rect x="31" y="12" width="22" height="6" rx="3" fill="#FFFFFF" />
          <rect x="15" y="10" width="14" height="14" rx="3" fill="#FACC15" stroke="#FFFFFF" strokeWidth="1.5" />
          <line x1="22" y1="10" x2="22" y2="24" stroke="#DC2626" strokeWidth="3" />
          <line x1="15" y1="17" x2="29" y2="17" stroke="#DC2626" strokeWidth="3" />
        </svg>
      );

    case 'cookie':
      return (
        <svg viewBox="0 0 64 64" style={s} className={className}>
          <circle cx="32" cy="32" r="22" fill="#C68642" stroke="#FDE68A" strokeWidth="3" />
          <circle cx="24" cy="27" r="3" fill="#FFFFFF" />
          <circle cx="40" cy="27" r="3" fill="#FFFFFF" />
          <path d="M23 37 Q32 45 41 37" fill="none" stroke="#EF4444" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="32" cy="18" r="2.6" fill="#10B981" />
          <circle cx="19" cy="36" r="2.2" fill="#FACC15" />
          <circle cx="45" cy="36" r="2.2" fill="#38BDF8" />
        </svg>
      );

    case 'kart':
      return (
        <svg viewBox="0 0 64 64" style={s} className={className}>
          <defs>
            <linearGradient id="kAurora" x1="0" y1="1" x2="1" y2="0">
              <stop offset="0%" stopColor="#34F5A0" />
              <stop offset="50%" stopColor="#22D3EE" />
              <stop offset="100%" stopColor="#A78BFA" />
            </linearGradient>
          </defs>
          {/* Ribbon of northern lights */}
          <path d="M4 50 C18 54 30 44 38 34 C46 24 52 16 60 14" fill="none" stroke="url(#kAurora)" strokeWidth="14" strokeLinecap="round" />
          <path d="M4 50 C18 54 30 44 38 34 C46 24 52 16 60 14" fill="none" stroke="#ECFEFF" strokeWidth="1.6" strokeDasharray="4 5" opacity="0.85" />
          {/* Kart seen from above, driving up the ribbon */}
          <g transform="translate(30 42) rotate(-40)">
            <rect x="-11" y="-9.5" width="6" height="4.5" rx="1.5" fill="#0F172A" />
            <rect x="-11" y="5" width="6" height="4.5" rx="1.5" fill="#0F172A" />
            <rect x="4" y="-9" width="5.5" height="4" rx="1.4" fill="#0F172A" />
            <rect x="4" y="5" width="5.5" height="4" rx="1.4" fill="#0F172A" />
            <path d="M-11 -6 H3 Q13 -5 13 0 Q13 5 3 6 H-11 Z" fill="#EF4444" stroke="#FFFFFF" strokeWidth="1.6" strokeLinejoin="round" />
            <circle cx="-2" cy="0" r="4" fill="#FFE0BD" stroke="#0F172A" strokeWidth="1.2" />
          </g>
          {/* Star shard and a couple of stars */}
          <polygon points="51,32 53,37 58,39 53,41 51,46 49,41 44,39 49,37" fill="#FDE047" stroke="#F59E0B" strokeWidth="1" strokeLinejoin="round" />
          <circle cx="13" cy="15" r="1.5" fill="#FFFFFF" />
          <circle cx="25" cy="8" r="1.1" fill="#FFFFFF" opacity="0.8" />
        </svg>
      );

    case 'deadsector':
      return (
        <svg viewBox="0 0 64 64" style={s} className={className}>
          <defs>
            <radialGradient id="dsCore" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FCA5A5" />
              <stop offset="60%" stopColor="#EF4444" />
              <stop offset="100%" stopColor="#7F1D1D" />
            </radialGradient>
          </defs>
          {/* Outer laser tactical scope ring */}
          <circle cx="32" cy="32" r="24" fill="#0F172A" fillOpacity="0.55" stroke="#FB7185" strokeWidth="3" />
          <circle cx="32" cy="32" r="15" fill="none" stroke="#FACC15" strokeWidth="2" strokeDasharray="6 4" />
          {/* Crosshair ticks */}
          <line x1="32" y1="4" x2="32" y2="16" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" />
          <line x1="32" y1="48" x2="32" y2="60" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" />
          <line x1="4" y1="32" x2="16" y2="32" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" />
          <line x1="48" y1="32" x2="60" y2="32" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" />
          {/* Bio-target core */}
          <circle cx="32" cy="32" r="7.5" fill="url(#dsCore)" stroke="#FEF08A" strokeWidth="2" />
          <circle cx="32" cy="32" r="2.4" fill="#FFFFFF" />
        </svg>
      );

    case 'quackocalypse':
      return (
        <svg viewBox="0 0 64 64" style={s} className={className}>
          {/* Neon chaos burst behind duck */}
          <circle cx="32" cy="32" r="25" fill="#7E22CE" fillOpacity="0.45" stroke="#FACC15" strokeWidth="2.5" strokeDasharray="7 4" />
          {/* Mutant Rubber Duck body + head */}
          <ellipse cx="30" cy="40" rx="16" ry="12" fill="#FACC15" stroke="#FEF08A" strokeWidth="2" />
          <circle cx="35" cy="24" r="12" fill="#FDE047" stroke="#FEF08A" strokeWidth="2" />
          {/* Cool neon laser shades */}
          <rect x="27" y="19" width="17" height="7" rx="3" fill="#0F172A" stroke="#EC4899" strokeWidth="2" />
          <line x1="44" y1="22.5" x2="60" y2="18" stroke="#22D3EE" strokeWidth="3.5" strokeLinecap="round" />
          {/* Orange bill */}
          <path d="M44 26 L56 29 L44 33 Z" fill="#F97316" stroke="#FFEDD5" strokeWidth="1.5" strokeLinejoin="round" />
          {/* Tiny chaos lightning bolt on wing */}
          <polygon points="27,34 22,42 28,42 25,49 34,40 28,40" fill="#EC4899" />
        </svg>
      );
  }
};

/** Glossy custom SVG Festive Tree / Star / Trophy icons for headers & modes */
export const BrandCrest: React.FC<{ theme: 'christmas' | 'wii' | 'neon'; size?: number }> = ({ theme, size = 48 }) => (
  <svg viewBox="0 0 64 64" style={{ width: size, height: size }} className="shrink-0 drop-shadow-lg">
    <defs>
      <linearGradient id="crestBg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor={theme === 'christmas' ? '#E63946' : theme === 'wii' ? '#38BDF8' : '#A855F7'} />
        <stop offset="100%" stopColor={theme === 'christmas' ? '#F59E0B' : theme === 'wii' ? '#2563EB' : '#EC4899'} />
      </linearGradient>
    </defs>
    <rect x="2" y="2" width="60" height="60" rx="18" fill="url(#crestBg)" stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="2.5" />
    {theme === 'christmas' ? (
      <g>
        <polygon points="32,12 16,34 24,34 13,49 51,49 40,34 48,34" fill="#10B981" stroke="#ECFDF5" strokeWidth="2" strokeLinejoin="round" />
        <rect x="28" y="49" width="8" height="7" rx="2" fill="#78350F" />
        <polygon points="32,6 34,11 39,11 35,14 36,19 32,16 28,19 29,14 25,11 30,11" fill="#FDE047" />
        <circle cx="27" cy="30" r="2.5" fill="#F43F5E" />
        <circle cx="37" cy="38" r="2.5" fill="#FACC15" />
        <circle cx="25" cy="43" r="2.5" fill="#38BDF8" />
      </g>
    ) : (
      <g>
        <rect x="13" y="21" width="38" height="23" rx="11.5" fill="#FFFFFF" />
        <path d="M21 32.5 H29 M25 28.5 V36.5" stroke="#0F172A" strokeWidth="3.2" strokeLinecap="round" />
        <circle cx="40" cy="29.5" r="2.5" fill="#EF4444" />
        <circle cx="44" cy="35" r="2.5" fill="#10B981" />
      </g>
    )}
  </svg>
);

export const GoldCoinSvg: React.FC<{ size?: number }> = ({ size = 18 }) => (
  <svg viewBox="0 0 24 24" style={{ width: size, height: size }} className="inline-block shrink-0">
    <circle cx="12" cy="12" r="10" fill="#F59E0B" stroke="#FEF08A" strokeWidth="2" />
    <circle cx="12" cy="12" r="6.5" fill="#FBBF24" stroke="#B45309" strokeWidth="1.2" />
    <path d="M12 7.5 V16.5" stroke="#FEF9C3" strokeWidth="2" strokeLinecap="round" />
  </svg>
);

export const GoldStarSvg: React.FC<{ size?: number }> = ({ size = 18 }) => (
  <svg viewBox="0 0 24 24" style={{ width: size, height: size }} className="inline-block shrink-0">
    <polygon
      points="12,2 15,8.6 22,9.3 16.8,14 18.2,21 12,17.5 5.8,21 7.2,14 2,9.3 9,8.6"
      fill="#FACC15"
      stroke="#FEF08A"
      strokeWidth="1.5"
      strokeLinejoin="round"
    />
  </svg>
);

export const TrophyCrestSvg: React.FC<{ size?: number; className?: string }> = ({ size = 48, className = '' }) => (
  <svg viewBox="0 0 64 64" style={{ width: size, height: size }} className={`inline-block shrink-0 ${className}`}>
    <defs>
      <linearGradient id="trophyGold" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stopColor="#FEF08A" />
        <stop offset="45%" stopColor="#F59E0B" />
        <stop offset="100%" stopColor="#B45309" />
      </linearGradient>
    </defs>
    {/* Handles */}
    <path d="M18 16 H10 C10 28 16 33 22 33" fill="none" stroke="#FBBF24" strokeWidth="4" strokeLinecap="round" />
    <path d="M46 16 H54 C54 28 48 33 42 33" fill="none" stroke="#F59E0B" strokeWidth="4" strokeLinecap="round" />
    {/* Cup bowl */}
    <path
      d="M17 11 H47 V25 C47 35 40 42 32 42 C24 42 17 35 17 25 Z"
      fill="url(#trophyGold)"
      stroke="#FEF9C3"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    {/* Specular gleam */}
    <path d="M22 15 H27 V27 C27 31 25 35 23 36 C21 33 21 26 22 15 Z" fill="#FFFFFF" opacity="0.32" />
    {/* Stem & pedestal */}
    <rect x="28" y="41" width="8" height="9" rx="2" fill="#D97706" />
    <rect x="18" y="49" width="28" height="6" rx="3" fill="url(#trophyGold)" stroke="#FEF08A" strokeWidth="1.4" />
    <rect x="14" y="54" width="36" height="5" rx="2.5" fill="#78350F" />
    {/* Center star */}
    <polygon points="32,17 34,22 39,22 35,25 36.5,30 32,27 27.5,30 29,25 25,22 30,22" fill="#FEF9C3" />
  </svg>
);

export const MedalSvg: React.FC<{ rank: number; size?: number; className?: string }> = ({
  rank,
  size = 48,
  className = '',
}) => {
  const palette =
    rank === 1
      ? { top: '#FEF08A', mid: '#F59E0B', rim: '#B45309', ribbon: '#EF4444' }
      : rank === 2
      ? { top: '#F8FAFC', mid: '#94A3B8', rim: '#475569', ribbon: '#2563EB' }
      : rank === 3
      ? { top: '#FDBA74', mid: '#D97706', rim: '#7C2D12', ribbon: '#10B981' }
      : { top: '#C4B5FD', mid: '#8B5CF6', rim: '#4C1D95', ribbon: '#EC4899' };
  const gid = `medal_${rank}`;
  return (
    <svg viewBox="0 0 64 64" style={{ width: size, height: size }} className={`inline-block shrink-0 ${className}`}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={palette.top} />
          <stop offset="55%" stopColor={palette.mid} />
          <stop offset="100%" stopColor={palette.rim} />
        </linearGradient>
      </defs>
      {/* Ribbons */}
      <polygon points="18,4 30,4 35,24 25,24" fill={palette.ribbon} opacity="0.95" />
      <polygon points="46,4 34,4 29,24 39,24" fill={palette.ribbon} opacity="0.78" />
      {/* Metallic disc */}
      <circle cx="32" cy="39" r="20" fill={`url(#${gid})`} stroke="#FFFFFF" strokeWidth="2.5" />
      <circle cx="32" cy="39" r="14.5" fill="none" stroke="#FFFFFF" strokeOpacity="0.45" strokeWidth="1.8" />
      <text
        x="32"
        y="46"
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize="19"
        fontWeight="900"
        fontFamily="Outfit, system-ui, sans-serif"
      >
        {rank}
      </text>
    </svg>
  );
};

export const CupEmblemSvg: React.FC<{ cupId: string; size?: number }> = ({ cupId, size = 44 }) => {
  if (cupId === 'wii_sports_open' || cupId === 'sports') {
    return (
      <svg viewBox="0 0 48 48" style={{ width: size, height: size }} className="shrink-0">
        <circle cx="24" cy="24" r="21" fill="#0EA5E9" fillOpacity="0.22" stroke="#38BDF8" strokeWidth="2" />
        {/* Golden trophy cup */}
        <path d="M15 13 H10 C10 21 13 24 17 24 M33 13 H38 C38 21 35 24 31 24" fill="none" stroke="#FBBF24" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M15 10 H33 V20 C33 27 29 31 24 31 C19 31 15 27 15 20 Z" fill="#F59E0B" stroke="#FEF08A" strokeWidth="1.6" />
        <rect x="21.5" y="30" width="5" height="5" fill="#D97706" />
        <rect x="16" y="34" width="16" height="4" rx="2" fill="#FBBF24" />
        {/* Tennis ball accent */}
        <circle cx="34" cy="34" r="7.5" fill="#BEF264" stroke="#FFFFFF" strokeWidth="1.6" />
        <path d="M29.5 30.5 Q34 34 29.5 37.5 M38.5 30.5 Q34 34 38.5 37.5" fill="none" stroke="#FFFFFF" strokeWidth="1.4" />
      </svg>
    );
  }
  if (cupId === 'christmas_gala' || cupId === 'christmas') {
    return (
      <svg viewBox="0 0 48 48" style={{ width: size, height: size }} className="shrink-0">
        <circle cx="24" cy="24" r="21" fill="#E63946" fillOpacity="0.22" stroke="#FDA4AF" strokeWidth="2" />
        <polygon points="24,9 12,25 18,25 10,36 38,36 30,25 36,25" fill="#10B981" stroke="#ECFDF5" strokeWidth="1.8" strokeLinejoin="round" />
        <rect x="21" y="36" width="6" height="5" rx="1.5" fill="#78350F" />
        <polygon points="24,4 25.6,8 29.8,8.2 26.5,10.8 27.6,14.6 24,12.2 20.4,14.6 21.5,10.8 18.2,8.2 22.4,8" fill="#FDE047" />
        <circle cx="20" cy="23" r="2.2" fill="#F43F5E" />
        <circle cx="28" cy="30" r="2.2" fill="#FACC15" />
        <circle cx="19" cy="32" r="2" fill="#38BDF8" />
      </svg>
    );
  }
  if (cupId === 'party_mayhem' || cupId === 'chaos') {
    return (
      <svg viewBox="0 0 48 48" style={{ width: size, height: size }} className="shrink-0">
        <circle cx="24" cy="24" r="21" fill="#F97316" fillOpacity="0.24" stroke="#FDBA74" strokeWidth="2" />
        <polygon points="27,7 13,26 23,26 20,41 35,21 25,21" fill="#FACC15" stroke="#FFFFFF" strokeWidth="2" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 48 48" style={{ width: size, height: size }} className="shrink-0">
      <circle cx="24" cy="24" r="21" fill="#8B5CF6" fillOpacity="0.24" stroke="#C4B5FD" strokeWidth="2" />
      <polygon points="24,8 28,18 39,19 30.5,26 33,37 24,31 15,37 17.5,26 9,19 20,18" fill="#A78BFA" stroke="#FFFFFF" strokeWidth="1.8" strokeLinejoin="round" />
      <circle cx="24" cy="23" r="4" fill="#FEF08A" />
    </svg>
  );
};

export const Die3DSvg: React.FC<{ value?: number; size?: number; className?: string }> = ({
  value = 6,
  size = 64,
  className = '',
}) => {
  const pips: Record<number, Array<[number, number]>> = {
    1: [[32, 32]],
    2: [[21, 21], [43, 43]],
    3: [[20, 20], [32, 32], [44, 44]],
    4: [[21, 21], [43, 21], [21, 43], [43, 43]],
    5: [[20, 20], [44, 20], [32, 32], [20, 44], [44, 44]],
    6: [[21, 18], [43, 18], [21, 32], [43, 32], [21, 46], [43, 46]],
  };
  const dots = pips[Math.max(1, Math.min(6, value))] ?? pips[6];
  return (
    <svg viewBox="0 0 64 64" style={{ width: size, height: size }} className={`inline-block shrink-0 ${className}`}>
      <defs>
        <linearGradient id="dieFace" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="65%" stopColor="#FEF3C7" />
          <stop offset="100%" stopColor="#F59E0B" />
        </linearGradient>
      </defs>
      <rect x="6" y="8" width="52" height="52" rx="14" fill="#B45309" />
      <rect x="6" y="4" width="52" height="52" rx="14" fill="url(#dieFace)" stroke="#FFFFFF" strokeWidth="2.5" />
      <rect x="10" y="7" width="44" height="10" rx="6" fill="#FFFFFF" opacity="0.55" />
      {dots.map(([cx, cy], idx) => (
        <circle key={idx} cx={cx} cy={cy - 2} r="4.6" fill={value === 1 ? '#E11D48' : '#1E293B'} />
      ))}
    </svg>
  );
};

export const BoardTileIconSvg: React.FC<{ type: string; size?: number }> = ({ type, size = 20 }) => {
  const s = { width: size, height: size };
  switch (type) {
    case 'start':
      return (
        <svg viewBox="0 0 24 24" style={s}>
          <path d="M3 11 L12 3 L21 11 V20 H15 V14 H9 V20 H3 Z" fill="#FFFFFF" stroke="#FEE2E2" strokeWidth="1.2" strokeLinejoin="round" />
        </svg>
      );
    case 'coins':
      return <GoldCoinSvg size={size} />;
    case 'present':
      return (
        <svg viewBox="0 0 24 24" style={s}>
          <rect x="4" y="9" width="16" height="11" rx="2" fill="#FFFFFF" />
          <rect x="3" y="6" width="18" height="4" rx="1.5" fill="#FCE7F3" />
          <rect x="10.5" y="6" width="3" height="14" fill="#F43F5E" />
          <path d="M12 6 C9 2 6 4 8 6 M12 6 C15 2 18 4 16 6" fill="none" stroke="#FEF08A" strokeWidth="2" strokeLinecap="round" />
        </svg>
      );
    case 'star_spot':
      return <GoldStarSvg size={size} />;
    case 'blizzard':
      return (
        <svg viewBox="0 0 24 24" style={s}>
          <path d="M12 3 V21 M3 12 H21 M5.6 5.6 L18.4 18.4 M18.4 5.6 L5.6 18.4" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="12" cy="12" r="2.6" fill="#E0F2FE" />
        </svg>
      );
    case 'shortcut':
      return (
        <svg viewBox="0 0 24 24" style={s}>
          <polygon points="14,2 5,13 12,13 10,22 19,11 12,11" fill="#FEF08A" stroke="#FFFFFF" strokeWidth="1.2" strokeLinejoin="round" />
        </svg>
      );
    case 'steal':
      return (
        <svg viewBox="0 0 24 24" style={s}>
          <path d="M3 12 C3 8 7 7 12 9 C17 7 21 8 21 12 C21 16 16 17 12 14 C8 17 3 16 3 12 Z" fill="#1E1B4B" stroke="#E9D5FF" strokeWidth="1.5" />
          <circle cx="8.5" cy="12" r="1.8" fill="#FEF08A" />
          <circle cx="15.5" cy="12" r="1.8" fill="#FEF08A" />
        </svg>
      );
    case 'bonus':
    default:
      return (
        <svg viewBox="0 0 24 24" style={s}>
          <path d="M12 4 C8 4 6 7.5 6 12 V16 L4 18 H20 L18 16 V12 C18 7.5 16 4 12 4 Z" fill="#FEF08A" stroke="#FFFFFF" strokeWidth="1.4" strokeLinejoin="round" />
          <circle cx="12" cy="20" r="2" fill="#FFFFFF" />
        </svg>
      );
  }
};

export const ReactionBadgeSvg: React.FC<{ kind: 'snowball' | 'confetti' | 'cheer' | 'bell' | 'star'; size?: number }> = ({
  kind,
  size = 38,
}) => {
  const s = { width: size, height: size };
  if (kind === 'snowball') {
    return (
      <svg viewBox="0 0 48 48" style={s}>
        <circle cx="24" cy="24" r="19" fill="#E0F2FE" stroke="#FFFFFF" strokeWidth="3" />
        <path d="M24 10 V38 M10 24 H38 M14 14 L34 34 M34 14 L14 34" stroke="#38BDF8" strokeWidth="2.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === 'confetti') {
    return (
      <svg viewBox="0 0 48 48" style={s}>
        <polygon points="10,38 20,16 34,30" fill="#F43F5E" stroke="#FFFFFF" strokeWidth="2.2" strokeLinejoin="round" />
        <circle cx="30" cy="12" r="3.5" fill="#FACC15" />
        <circle cx="38" cy="20" r="3" fill="#38BDF8" />
        <rect x="20" y="7" width="5" height="5" rx="1" fill="#10B981" transform="rotate(20 22 9)" />
        <path d="M27 21 Q33 14 39 14" fill="none" stroke="#FDE047" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === 'bell') {
    return (
      <svg viewBox="0 0 48 48" style={s}>
        <path d="M24 7 C15 7 12 14 12 24 V31 L8 35 H40 L36 31 V24 C36 14 33 7 24 7 Z" fill="#F59E0B" stroke="#FEF08A" strokeWidth="2.5" strokeLinejoin="round" />
        <circle cx="24" cy="39" r="4" fill="#FEF08A" />
        <path d="M18 16 C18 12 20 11 22 10" fill="none" stroke="#FFFFFF" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === 'star') {
    return <GoldStarSvg size={size} />;
  }
  return (
    <svg viewBox="0 0 48 48" style={s}>
      <circle cx="24" cy="24" r="19" fill="#10B981" stroke="#FFFFFF" strokeWidth="2.5" />
      <path d="M15 24 L21 30 L34 17" fill="none" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};
