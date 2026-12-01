import React from 'react';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
}

/**
 * WorkLog Prime Brand Logo Component
 * -----------------------------------
 * To customize the logo for your brand:
 * 1. Replace the <svg> mark below with your own SVG or <img src="/logo.png" />.
 * 2. Update the "WorkLog Prime" text or tagline as needed.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({ size = 'md', showTagline = false }) => {
  const iconDims = size === 'lg' ? 'w-11 h-11' : size === 'sm' ? 'w-8 h-8' : 'w-9 h-9';
  const titleClass =
    size === 'lg'
      ? 'text-xl font-extrabold tracking-tight'
      : size === 'sm'
      ? 'text-sm font-bold tracking-tight'
      : 'text-base sm:text-lg font-extrabold tracking-tight';

  return (
    <div className="flex items-center gap-2.5 select-none">
      <div
        className={`${iconDims} rounded-xl bg-[#0B132B] border border-emerald-500/40 flex items-center justify-center shrink-0 shadow-sm`}
      >
        <svg
          viewBox="0 0 36 36"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-6 h-6"
          aria-hidden="true"
        >
          <path
            d="M7 11.5L11.8 25L18 14L24.2 25L29 11.5"
            stroke="#10B981"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="29" cy="11.5" r="2" fill="#FFFFFF" />
        </svg>
      </div>
      <div className="min-w-0">
        <div className={`${titleClass} text-slate-900 dark:text-white leading-none whitespace-nowrap`}>
          WorkLog <span className="text-emerald-600 dark:text-emerald-400">Prime</span>
        </div>
        {showTagline && (
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
            Every Hour Logged. Every Hour Billed.
          </p>
        )}
      </div>
    </div>
  );
};
