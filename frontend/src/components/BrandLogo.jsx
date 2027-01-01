import React from 'react';

export function BrandMark({ size = 36, theme = 'light', className = '' }) {
  const darkSurface = theme === 'dark';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      aria-hidden="true"
      className={`shrink-0 ${className}`.trim()}
    >
      <path
        d="M 8 22 H 23.5 L 47 73 L 61.5 41.5 Q 70 36.5 80 35 L 55.5 88 H 38.5 Z"
        fill={darkSurface ? '#FFFFFF' : '#1F3D2E'}
      />
      <path
        d="M 37.5 41 Q 56 18.5 82.5 18.2 L 81.8 9.5 L 96 22.5 L 84.2 37.5 L 83.6 29.8 Q 59 29.5 44.2 55.5 Z"
        fill={darkSurface ? '#E5A93C' : '#D99B26'}
      />
    </svg>
  );
}

export function BrandLogo({
  size = 38,
  theme = 'light',
  stacked = false,
  compactMobile = false,
  subtitle = '',
  className = ''
}) {
  const darkSurface = theme === 'dark';
  const subLabel = subtitle || 'EXPORT';

  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`.trim()}>
      <BrandMark size={size} theme={theme} />
      {stacked ? (
        <span className="flex flex-col leading-none">
          <span
            className={`text-[1.125rem] font-semibold tracking-tight ${
              darkSurface ? 'text-white' : 'text-[#1F3D2E]'
            }`}
          >
            VietBridge
          </span>
          <span
            className={`mt-1 text-[0.6875rem] font-medium uppercase tracking-[0.14em] ${
              darkSurface ? 'text-[#E5A93C]' : 'text-[#8A580B]'
            }`}
          >
            {' '}{subLabel}
          </span>
        </span>
      ) : (
        <span className="inline-flex items-baseline gap-1.5 leading-none">
          <span
            className={`text-lg font-semibold tracking-tight ${
              darkSurface ? 'text-white' : 'text-[#1F3D2E]'
            }`}
          >
            VietBridge
          </span>
          <span
            className={`${compactMobile ? 'hidden sm:inline' : 'inline'} text-xs font-medium uppercase tracking-[0.12em] ${
              darkSurface ? 'text-[#E5A93C]' : 'text-[#8A580B]'
            }`}
          >
            {' '}{subLabel}
          </span>
        </span>
      )}
    </span>
  );
}

export default BrandLogo;
