import React from 'react';
import { AVATAR_OPTIONS } from '@shared/avatars';

interface PlayerAvatarProps {
  avatarId: string;
  hatId?: string;
  color: string;
  size?: number;
  className?: string;
  bounce?: boolean;
}

export const PlayerAvatar: React.FC<PlayerAvatarProps> = ({
  avatarId,
  hatId = 'santa',
  color,
  size = 56,
  className = '',
  bounce = false,
}) => {
  const avatar = AVATAR_OPTIONS.find((a) => a.id === avatarId) ?? AVATAR_OPTIONS[0];

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${bounce ? 'animate-bounce-soft' : ''} ${className}`}
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 80 80" className="w-full h-full overflow-visible drop-shadow-md">
        {/* Colored signature outer halo */}
        <circle cx="40" cy="44" r="31" fill={color} />
        <circle cx="40" cy="44" r="27" fill={avatar.baseSkin} stroke="#FFFFFF" strokeWidth="2.5" />

        {/* Expressive face */}
        {avatar.id === 'rudolph' ? (
          <>
            <circle cx="30" cy="42" r="3.4" fill="#1E293B" />
            <circle cx="50" cy="42" r="3.4" fill="#1E293B" />
            <circle cx="40" cy="49" r="5.5" fill="#EF4444" />
            <circle cx="38.5" cy="47.5" r="1.6" fill="#FCA5A5" />
            <path d="M 33 56 Q 40 61 47 56" fill="none" stroke="#1E293B" strokeWidth="2.4" strokeLinecap="round" />
          </>
        ) : avatar.id === 'penguin' ? (
          <>
            <path d="M 17 44 A 23 23 0 0 1 63 44 Q 52 34 40 38 Q 28 34 17 44 Z" fill="#1E293B" />
            <circle cx="31" cy="44" r="3.2" fill="#0F172A" />
            <circle cx="49" cy="44" r="3.2" fill="#0F172A" />
            <polygon points="35,49 45,49 40,56" fill="#F59E0B" />
          </>
        ) : avatar.id === 'frosty' ? (
          <>
            <circle cx="31" cy="41" r="3.3" fill="#0F172A" />
            <circle cx="49" cy="41" r="3.3" fill="#0F172A" />
            <polygon points="40,45 53,48 40,51" fill="#F97316" />
            <circle cx="33" cy="56" r="1.8" fill="#0F172A" />
            <circle cx="38" cy="58" r="1.8" fill="#0F172A" />
            <circle cx="43" cy="58" r="1.8" fill="#0F172A" />
            <circle cx="48" cy="56" r="1.8" fill="#0F172A" />
          </>
        ) : avatar.id === 'robot' ? (
          <>
            <rect x="23" y="36" width="34" height="14" rx="7" fill="#0F172A" />
            <circle cx="33" cy="43" r="3.4" fill="#38BDF8" />
            <circle cx="47" cy="43" r="3.4" fill="#38BDF8" />
            <rect x="32" y="55" width="16" height="4" rx="2" fill="#334155" />
          </>
        ) : (
          <>
            <ellipse cx="26" cy="50" rx="4.5" ry="2.6" fill={avatar.cheek} opacity="0.65" />
            <ellipse cx="54" cy="50" rx="4.5" ry="2.6" fill={avatar.cheek} opacity="0.65" />
            <circle cx="31" cy="43" r="3.4" fill="#1E293B" />
            <circle cx="49" cy="43" r="3.4" fill="#1E293B" />
            <circle cx="32.2" cy="41.8" r="1.1" fill="#FFFFFF" />
            <circle cx="50.2" cy="41.8" r="1.1" fill="#FFFFFF" />
            <path d="M 33 52 Q 40 59 47 52" fill="none" stroke="#1E293B" strokeWidth="2.8" strokeLinecap="round" />
          </>
        )}

        {/* Holiday & Party Hats */}
        {hatId === 'santa' && (
          <g>
            <path d="M 18 24 Q 36 -4 62 18 L 57 26 L 18 26 Z" fill="#DC2626" stroke="#991B1B" strokeWidth="1.5" />
            <rect x="15" y="21" width="46" height="9" rx="4.5" fill="#FFFFFF" />
            <circle cx="63" cy="18" r="6" fill="#FFFFFF" />
          </g>
        )}
        {hatId === 'antlers' && (
          <g stroke="#92400E" strokeWidth="4" strokeLinecap="round" fill="none">
            <path d="M 24 22 L 16 6 M 19 14 L 10 12 M 21 10 L 25 4" />
            <path d="M 56 22 L 64 6 M 61 14 L 70 12 M 59 10 L 55 4" />
          </g>
        )}
        {hatId === 'elf' && (
          <g>
            <path d="M 18 24 L 40 2 L 62 24 Z" fill="#10B981" stroke="#047857" strokeWidth="1.5" />
            <path d="M 17 24 L 25 18 L 33 24 L 40 18 L 47 24 L 55 18 L 63 24 Z" fill="#EF4444" />
            <circle cx="40" cy="3" r="4.5" fill="#FBBF24" />
          </g>
        )}
        {hatId === 'crown' && (
          <g>
            <polygon points="20,24 24,8 33,17 40,5 47,17 56,8 60,24" fill="#FBBF24" stroke="#B45309" strokeWidth="1.8" />
            <circle cx="40" cy="17" r="2.6" fill="#EF4444" />
          </g>
        )}
        {hatId === 'beanie' && (
          <g>
            <path d="M 18 25 A 22 18 0 0 1 62 25 Z" fill={color} stroke="#FFFFFF" strokeWidth="1.5" />
            <rect x="16" y="21" width="48" height="7" rx="3.5" fill="#F8FAFC" />
            <circle cx="40" cy="5" r="5.5" fill="#F8FAFC" />
          </g>
        )}
        {hatId === 'star' && (
          <g>
            <ellipse cx="40" cy="11" rx="18" ry="4.5" fill="none" stroke="#FBBF24" strokeWidth="3.5" />
            <circle cx="40" cy="6" r="3" fill="#FEF08A" />
          </g>
        )}
        {hatId === 'chef' && (
          <g>
            <circle cx="28" cy="13" r="9" fill="#FFFFFF" />
            <circle cx="40" cy="9" r="10" fill="#FFFFFF" />
            <circle cx="52" cy="13" r="9" fill="#FFFFFF" />
            <rect x="21" y="17" width="38" height="8" rx="2" fill="#F1F5F9" stroke="#CBD5E1" strokeWidth="1.2" />
          </g>
        )}
      </svg>
    </div>
  );
};
