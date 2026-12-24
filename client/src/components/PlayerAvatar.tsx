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

/**
 * Nintendo Mii / Apple Memoji-inspired expressive custom vector character with
 * distinct animal/character ears, faces, 3D specular shading, and layered holiday hats.
 */
export const PlayerAvatar: React.FC<PlayerAvatarProps> = ({
  avatarId,
  hatId = 'santa',
  color,
  size = 56,
  className = '',
  bounce = false,
}) => {
  const avatar = AVATAR_OPTIONS.find((a) => a.id === avatarId) ?? AVATAR_OPTIONS[0];
  const uid = `av_${avatarId}_${color.replace('#', '')}`;

  return (
    <div
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${bounce ? 'animate-bounce-soft' : ''} ${className}`}
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 84 84" className="w-full h-full overflow-visible drop-shadow-[0_4px_10px_rgba(0,0,0,0.35)]">
        <defs>
          <radialGradient id={`${uid}_ring`} cx="32%" cy="25%" r="75%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.45" />
            <stop offset="40%" stopColor={color} />
            <stop offset="100%" stopColor={color} />
          </radialGradient>
          <radialGradient id={`${uid}_skin`} cx="35%" cy="28%" r="72%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.45" />
            <stop offset="100%" stopColor={avatar.baseSkin} stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Character-specific silhouettes behind head (ears / tufts) */}
        {avatar.id === 'fox' && (
          <g>
            <polygon points="15,34 18,12 34,24" fill="#EA580C" stroke="#FFFFFF" strokeWidth="2" strokeLinejoin="round" />
            <polygon points="69,34 66,12 50,24" fill="#EA580C" stroke="#FFFFFF" strokeWidth="2" strokeLinejoin="round" />
            <polygon points="19,29 21,18 30,25" fill="#FED7AA" />
            <polygon points="65,29 63,18 54,25" fill="#FED7AA" />
          </g>
        )}
        {avatar.id === 'cat' && (
          <g>
            <polygon points="16,35 20,14 35,25" fill="#FDE68A" stroke="#FFFFFF" strokeWidth="2" strokeLinejoin="round" />
            <polygon points="68,35 64,14 49,25" fill="#FDE68A" stroke="#FFFFFF" strokeWidth="2" strokeLinejoin="round" />
            <polygon points="20,30 22,20 30,26" fill="#FDA4AF" />
            <polygon points="64,30 62,20 54,26" fill="#FDA4AF" />
          </g>
        )}
        {avatar.id === 'polar' && (
          <g>
            <circle cx="21" cy="24" r="9.5" fill="#FFF7ED" stroke="#FFFFFF" strokeWidth="2" />
            <circle cx="63" cy="24" r="9.5" fill="#FFF7ED" stroke="#FFFFFF" strokeWidth="2" />
            <circle cx="21" cy="24" r="4.5" fill="#FBCFE8" />
            <circle cx="63" cy="24" r="4.5" fill="#FBCFE8" />
          </g>
        )}
        {avatar.id === 'rudolph' && (
          <g>
            <ellipse cx="14" cy="36" rx="7" ry="4.5" transform="rotate(-20 14 36)" fill="#B45309" stroke="#FFFFFF" strokeWidth="1.5" />
            <ellipse cx="70" cy="36" rx="7" ry="4.5" transform="rotate(20 70 36)" fill="#B45309" stroke="#FFFFFF" strokeWidth="1.5" />
          </g>
        )}
        {avatar.id === 'robot' && (
          <g>
            <line x1="42" y1="16" x2="42" y2="7" stroke="#94A3B8" strokeWidth="3" />
            <circle cx="42" cy="6" r="4" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="1.5" />
          </g>
        )}

        {/* Signature colored glossy bezel */}
        <circle cx="42" cy="46" r="32" fill={color} />
        <circle cx="42" cy="46" r="32" fill={`url(#${uid}_ring)`} opacity="0.45" />
        <circle cx="42" cy="46" r="27.5" fill={avatar.baseSkin} stroke="#FFFFFF" strokeWidth="2.8" />
        <circle cx="42" cy="46" r="27.5" fill={`url(#${uid}_skin)`} />

        {/* Expressive sculpted face per character */}
        {avatar.id === 'rudolph' ? (
          <>
            <circle cx="32" cy="43" r="3.6" fill="#1E293B" />
            <circle cx="52" cy="43" r="3.6" fill="#1E293B" />
            <circle cx="33.2" cy="41.8" r="1.2" fill="#FFFFFF" />
            <circle cx="53.2" cy="41.8" r="1.2" fill="#FFFFFF" />
            <circle cx="42" cy="51" r="6" fill="#EF4444" />
            <circle cx="40" cy="49" r="2" fill="#FECACA" />
            <path d="M 35 59 Q 42 64 49 59" fill="none" stroke="#1E293B" strokeWidth="2.5" strokeLinecap="round" />
          </>
        ) : avatar.id === 'penguin' ? (
          <>
            <path d="M 16 44 A 26 26 0 0 1 68 44 Q 56 34 42 39 Q 28 34 16 44 Z" fill="#0F172A" />
            <circle cx="32" cy="45" r="3.4" fill="#0F172A" />
            <circle cx="52" cy="45" r="3.4" fill="#0F172A" />
            <circle cx="33" cy="44" r="1.1" fill="#FFFFFF" />
            <circle cx="53" cy="44" r="1.1" fill="#FFFFFF" />
            <polygon points="36,50 48,50 42,58" fill="#F59E0B" stroke="#B45309" strokeWidth="1" strokeLinejoin="round" />
          </>
        ) : avatar.id === 'frosty' ? (
          <>
            <circle cx="32" cy="43" r="3.5" fill="#0F172A" />
            <circle cx="52" cy="43" r="3.5" fill="#0F172A" />
            <ellipse cx="26" cy="50" rx="4" ry="2.4" fill="#FDA4AF" opacity="0.65" />
            <ellipse cx="58" cy="50" rx="4" ry="2.4" fill="#FDA4AF" opacity="0.65" />
            <polygon points="41,47 57,50 41,53" fill="#F97316" />
            <circle cx="34" cy="58" r="1.9" fill="#0F172A" />
            <circle cx="39" cy="60" r="1.9" fill="#0F172A" />
            <circle cx="45" cy="60" r="1.9" fill="#0F172A" />
            <circle cx="50" cy="58" r="1.9" fill="#0F172A" />
          </>
        ) : avatar.id === 'ginger' ? (
          <>
            <path d="M 22 33 Q 27 37 32 33 Q 37 37 42 33 Q 47 37 52 33 Q 57 37 62 33" fill="none" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" />
            <circle cx="32" cy="45" r="3.4" fill="#FFFFFF" />
            <circle cx="52" cy="45" r="3.4" fill="#FFFFFF" />
            <circle cx="32" cy="45" r="1.8" fill="#1E293B" />
            <circle cx="52" cy="45" r="1.8" fill="#1E293B" />
            <path d="M 34 54 Q 42 61 50 54" fill="none" stroke="#EF4444" strokeWidth="3" strokeLinecap="round" />
          </>
        ) : avatar.id === 'robot' ? (
          <>
            <rect x="23" y="37" width="38" height="15" rx="7.5" fill="#0F172A" stroke="#38BDF8" strokeWidth="1.6" />
            <circle cx="34" cy="44.5" r="3.6" fill="#38BDF8" />
            <circle cx="50" cy="44.5" r="3.6" fill="#38BDF8" />
            <rect x="33" y="57" width="18" height="4.5" rx="2.2" fill="#334155" />
          </>
        ) : avatar.id === 'owl' ? (
          <>
            <circle cx="32" cy="44" r="8" fill="#FFFFFF" stroke="#92400E" strokeWidth="1.6" />
            <circle cx="52" cy="44" r="8" fill="#FFFFFF" stroke="#92400E" strokeWidth="1.6" />
            <circle cx="32" cy="44" r="3.8" fill="#1E293B" />
            <circle cx="52" cy="44" r="3.8" fill="#1E293B" />
            <circle cx="33.5" cy="42.5" r="1.3" fill="#FFFFFF" />
            <circle cx="53.5" cy="42.5" r="1.3" fill="#FFFFFF" />
            <polygon points="38,50 46,50 42,57" fill="#F59E0B" />
          </>
        ) : (
          <>
            <ellipse cx="27" cy="52" rx="4.8" ry="2.8" fill={avatar.cheek} opacity="0.65" />
            <ellipse cx="57" cy="52" rx="4.8" ry="2.8" fill={avatar.cheek} opacity="0.65" />
            <circle cx="32" cy="44" r="3.6" fill="#1E293B" />
            <circle cx="52" cy="44" r="3.6" fill="#1E293B" />
            <circle cx="33.3" cy="42.6" r="1.3" fill="#FFFFFF" />
            <circle cx="53.3" cy="42.6" r="1.3" fill="#FFFFFF" />
            {(avatar.id === 'cat' || avatar.id === 'fox') && (
              <polygon points="39,49 45,49 42,53" fill="#1E293B" />
            )}
            <path d="M 35 54 Q 42 61 49 54" fill="none" stroke="#1E293B" strokeWidth="2.8" strokeLinecap="round" />
          </>
        )}

        {/* Sculpted Holiday & Party Hats */}
        {hatId === 'santa' && (
          <g>
            <path d="M 19 25 Q 38 -4 65 18 L 60 27 L 19 27 Z" fill="#DC2626" stroke="#991B1B" strokeWidth="1.6" />
            <rect x="16" y="22" width="48" height="9.5" rx="4.8" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="1.2" />
            <circle cx="66" cy="18" r="6.5" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="1.2" />
          </g>
        )}
        {hatId === 'antlers' && (
          <g stroke="#78350F" strokeWidth="4.2" strokeLinecap="round" fill="none">
            <path d="M 25 23 L 16 6 M 20 14 L 10 12 M 22 10 L 26 4" />
            <path d="M 59 23 L 68 6 M 64 14 L 74 12 M 62 10 L 58 4" />
          </g>
        )}
        {hatId === 'elf' && (
          <g>
            <path d="M 19 25 L 42 2 L 65 25 Z" fill="#10B981" stroke="#047857" strokeWidth="1.6" />
            <path d="M 18 25 L 26 19 L 34 25 L 42 19 L 50 25 L 58 19 L 66 25 Z" fill="#EF4444" />
            <circle cx="42" cy="3" r="4.8" fill="#FACC15" />
          </g>
        )}
        {hatId === 'crown' && (
          <g>
            <polygon points="21,25 25,8 34,17 42,5 50,17 59,8 63,25" fill="#FACC15" stroke="#B45309" strokeWidth="1.8" strokeLinejoin="round" />
            <circle cx="42" cy="17.5" r="2.8" fill="#EF4444" />
            <circle cx="30" cy="19.5" r="2" fill="#38BDF8" />
            <circle cx="54" cy="19.5" r="2" fill="#10B981" />
          </g>
        )}
        {hatId === 'beanie' && (
          <g>
            <path d="M 19 26 A 23 19 0 0 1 65 26 Z" fill={color} stroke="#FFFFFF" strokeWidth="1.8" />
            <rect x="17" y="22" width="50" height="7.5" rx="3.8" fill="#F8FAFC" />
            <circle cx="42" cy="5" r="6" fill="#F8FAFC" />
          </g>
        )}
        {hatId === 'star' && (
          <g>
            <ellipse cx="42" cy="11" rx="19" ry="4.5" fill="none" stroke="#FACC15" strokeWidth="3.5" />
            <polygon points="42,2 44,7 49,7 45,10 46,15 42,12 38,15 39,10 35,7 40,7" fill="#FEF08A" />
          </g>
        )}
        {hatId === 'chef' && (
          <g>
            <circle cx="30" cy="13" r="9.5" fill="#FFFFFF" />
            <circle cx="42" cy="9" r="10.5" fill="#FFFFFF" />
            <circle cx="54" cy="13" r="9.5" fill="#FFFFFF" />
            <rect x="22" y="18" width="40" height="8" rx="2.5" fill="#F1F5F9" stroke="#CBD5E1" strokeWidth="1.4" />
          </g>
        )}
      </svg>
    </div>
  );
};
