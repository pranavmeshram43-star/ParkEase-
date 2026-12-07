interface ParkEaseLogoProps {
  variant?: 'horizontal' | 'icon';
  theme?: 'on-emerald' | 'on-light';
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: { box: 'w-8 h-8', svg: 'w-8 h-8', title: 'text-base', tag: 'text-[9px]', gap: 'gap-2' },
  md: { box: 'w-9 h-9', svg: 'w-9 h-9', title: 'text-xl', tag: 'text-[10px]', gap: 'gap-2.5' },
  lg: { box: 'w-11 h-11', svg: 'w-11 h-11', title: 'text-2xl', tag: 'text-[11px]', gap: 'gap-3' },
};

export function ParkEaseMark({
  theme = 'on-emerald',
  className = 'w-9 h-9',
}: {
  theme?: 'on-emerald' | 'on-light';
  className?: string;
}) {
  const isEmeraldBg = theme === 'on-emerald';
  const tileFill = isEmeraldBg ? '#093C2D' : '#0F5C45';
  const tileStroke = isEmeraldBg ? 'rgba(242, 140, 40, 0.45)' : 'rgba(15, 92, 69, 0.16)';
  const pinFill = '#FFFFFF';
  const pFill = '#0F5C45';
  const laneStroke = '#F28C28';

  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className={className}
    >
      {/* Precision rounded badge */}
      <rect x="1" y="1" width="38" height="38" rx="10" fill={tileFill} stroke={tileStroke} strokeWidth="1.5" />

      {/* Parking lane guide arc leading into the pin */}
      <path
        d="M9.5 32.5C13 29.8 16.3 28.8 20 28.8C23.7 28.8 27 29.8 30.5 32.5"
        stroke={laneStroke}
        strokeWidth="2.2"
        strokeLinecap="round"
      />

      {/* Architectural location pin */}
      <path
        d="M20 6C14.1 6 9.3 10.75 9.3 16.6C9.3 22.85 16.4 29.65 19.25 32.15C19.68 32.53 20.32 32.53 20.75 32.15C23.6 29.65 30.7 22.85 30.7 16.6C30.7 10.75 25.9 6 20 6Z"
        fill={pinFill}
      />

      {/* Geometric "P" carved inside pin */}
      <path
        d="M15.7 22.8V11.3H20.55C23.22 11.3 24.95 12.82 24.95 15.15C24.95 17.48 23.22 19 20.55 19H18.35V22.8H15.7ZM18.35 16.75H20.32C21.58 16.75 22.35 16.12 22.35 15.15C22.35 14.18 21.58 13.55 20.32 13.55H18.35V16.75Z"
        fill={pFill}
      />

      {/* Smart parking beacon indicator */}
      <circle cx="28.5" cy="10.8" r="3.1" fill="#F28C28" stroke={tileFill} strokeWidth="1.4" />
    </svg>
  );
}

export function ParkEaseLogo({
  variant = 'horizontal',
  theme = 'on-emerald',
  size = 'md',
  showTagline = false,
  className = '',
}: ParkEaseLogoProps) {
  const s = SIZE_MAP[size];
  const wordColor = theme === 'on-emerald' ? 'text-[#FFFFFF]' : 'text-[#093C2D]';
  const accentColor = theme === 'on-emerald' ? 'text-[#F28C28]' : 'text-[#0F5C45]';
  const taglineColor = theme === 'on-emerald' ? 'text-[#FFFFFF]/75' : 'text-[#0F5C45]/80';

  if (variant === 'icon') {
    return (
      <span className={`inline-flex items-center justify-center shrink-0 ${className}`}>
        <ParkEaseMark theme={theme} className={s.svg} />
      </span>
    );
  }

  return (
    <span className={`inline-flex items-center ${s.gap} shrink-0 ${className}`}>
      <ParkEaseMark theme={theme} className={`${s.svg} shrink-0 transition-transform duration-200 group-hover:scale-105`} />
      <span className="flex flex-col leading-none text-left">
        <span className={`font-display ${s.title} font-bold tracking-tight whitespace-nowrap ${wordColor}`}>
          Park<span className={accentColor}>Ease</span>
        </span>
        {showTagline && (
          <span className={`font-mono font-semibold tracking-wider uppercase mt-1 ${s.tag} ${taglineColor}`}>
            Smart Parking. Simplified.
          </span>
        )}
      </span>
    </span>
  );
}
