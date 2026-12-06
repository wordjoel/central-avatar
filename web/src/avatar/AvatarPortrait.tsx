import type { AvatarConfig } from '@shared/types';
import { findPortraitPreset } from '@shared/portraits';

const HAIR_PATHS: Record<string, { cap: string; long?: string }> = {
  short: { cap: 'M26 44 C26 20 42 12 60 12 C78 12 94 20 94 44 C94 34 84 30 60 30 C40 30 28 34 26 44 Z' },
  medium: {
    cap: 'M24 48 C24 18 42 10 60 10 C78 10 96 18 96 48 C94 32 84 28 60 28 C40 28 30 32 24 48 Z',
    long: 'M22 46 C18 70 22 92 24 104 L36 104 C32 86 32 62 34 46 Z M98 46 C102 70 98 92 96 104 L84 104 C88 86 88 62 86 46 Z',
  },
  long: {
    cap: 'M24 48 C24 18 42 10 60 10 C78 10 96 18 96 48 C94 32 84 28 60 28 C40 28 30 32 24 48 Z',
    long: 'M20 44 C14 74 20 100 22 112 L40 112 C34 90 34 62 36 46 Z M100 44 C106 74 100 100 98 112 L80 112 C86 90 86 62 84 46 Z',
  },
  bun: { cap: 'M26 46 C26 18 42 12 60 12 C78 12 94 18 94 46 C92 32 82 28 60 28 C40 28 30 32 26 46 Z' },
  curly: { cap: 'M24 50 C20 20 40 8 60 8 C80 8 100 20 96 50 C92 36 86 30 60 30 C40 30 28 34 24 50 Z' },
  bald: { cap: '' },
};

function lighten(hex: string, amount: number): string {
  const value = hex.replace('#', '');
  const num = Number.parseInt(value, 16);
  const r = Math.min(255, ((num >> 16) & 255) + amount);
  const g = Math.min(255, ((num >> 8) & 255) + amount);
  const b = Math.min(255, (num & 255) + amount);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

/** Retrato vetorial (usado em miniaturas e quando o WebGL não é desejado). */
export function AvatarPortrait({ avatar, size = 96 }: { avatar: AvatarConfig; size?: number }): JSX.Element {
  const { appearance } = avatar;
  const preset = appearance.portrait ? findPortraitPreset(appearance.portrait.presetId) : null;

  if (preset) {
    return (
      <div className="portrait portrait-photo" style={{ width: size, height: size }}>
        <img
          src={preset.src}
          alt={`Retrato de ${avatar.name}`}
          style={{
            objectPosition: `${Math.round(preset.calibration.faceX * 100)}% ${Math.round(
              preset.calibration.frameFocusY * 100,
            )}%`,
          }}
        />
      </div>
    );
  }

  const hair = HAIR_PATHS[appearance.hair.style] ?? HAIR_PATHS.oval ?? HAIR_PATHS.short;
  const faceWidth = appearance.faceShape === 'round' ? 34 : appearance.faceShape === 'long' ? 28 : 31;
  const masculine = appearance.presentation === 'masculine';
  const skinShadow = lighten(appearance.skinTone, -26);

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      role="img"
      aria-label={`Retrato de ${avatar.name}`}
      className="portrait"
    >
      <defs>
        <radialGradient id={`bg-${avatar.id}`} cx="50%" cy="25%" r="80%">
          <stop offset="0%" stopColor="#22304d" />
          <stop offset="100%" stopColor="#111a2c" />
        </radialGradient>
      </defs>
      <rect width="120" height="120" rx="16" fill={`url(#bg-${avatar.id})`} />
      <ellipse cx="60" cy="124" rx="46" ry="34" fill={appearance.clothing.color} />
      <ellipse cx="60" cy="128" rx="20" ry="24" fill={lighten(appearance.skinTone, -8)} />
      <rect x="52" y="84" width="16" height="18" rx="6" fill={appearance.skinTone} />
      {hair.long && <path d={hair.long} fill={appearance.hair.color} />}
      <ellipse cx="60" cy="58" rx={faceWidth} ry="37" fill={appearance.skinTone} />
      <ellipse cx="60" cy="70" rx={faceWidth - 6} ry="24" fill={skinShadow} opacity="0.15" />
      {hair.cap && <path d={hair.cap} fill={appearance.hair.color} />}
      {appearance.hair.style === 'bun' && <circle cx="60" cy="12" r="10" fill={appearance.hair.color} />}
      {appearance.hair.style === 'curly' &&
        Array.from({ length: 9 }).map((_, index) => (
          <circle
            key={index}
            cx={26 + index * 8.5}
            cy={20 + (index % 3) * 7}
            r={7}
            fill={appearance.hair.color}
            opacity={0.9}
          />
        ))}
      <ellipse cx="47" cy="58" rx="6.5" ry="5" fill="#f7f2ec" />
      <ellipse cx="73" cy="58" rx="6.5" ry="5" fill="#f7f2ec" />
      <circle cx="47" cy="58" r="3.1" fill={appearance.eyeColor} />
      <circle cx="73" cy="58" r="3.1" fill={appearance.eyeColor} />
      <circle cx="47" cy="58" r="1.5" fill="#0b0b10" />
      <circle cx="73" cy="58" r="1.5" fill="#0b0b10" />
      <path
        d={`M40 ${49 - appearance.features.browThickness * 2} Q47 ${46 - appearance.features.browThickness * 2} 54 49`}
        stroke={appearance.hair.color}
        strokeWidth={1.8 + appearance.features.browThickness * 1.4}
        fill="none"
        strokeLinecap="round"
      />
      <path
        d={`M66 ${49 - appearance.features.browThickness * 2} Q73 ${46 - appearance.features.browThickness * 2} 80 49`}
        stroke={appearance.hair.color}
        strokeWidth={1.8 + appearance.features.browThickness * 1.4}
        fill="none"
        strokeLinecap="round"
      />
      <path d={`M60 62 Q56 72 ${60 + appearance.features.noseWidth * 3} 73`} stroke={skinShadow} strokeWidth="2" fill="none" />
      <path
        d={masculine ? 'M51 82 Q60 85 69 82' : 'M51 81 Q60 88 69 81'}
        stroke={masculine ? '#9c635f' : '#ad5f68'}
        strokeWidth="2.6"
        fill="none"
        strokeLinecap="round"
      />
      {appearance.accessory.includes('glasses') && (
        <g stroke="#cfd3db" strokeWidth="1.6" fill="none">
          <ellipse cx="47" cy="58" rx="10" ry="8" />
          <ellipse cx="73" cy="58" rx="10" ry="8" />
          <path d="M57 57 L63 57" />
        </g>
      )}
      {appearance.accessory.includes('earrings') && (
        <g fill="#e8c776">
          <circle cx="27" cy="68" r="2.4" />
          <circle cx="93" cy="68" r="2.4" />
        </g>
      )}
    </svg>
  );
}
