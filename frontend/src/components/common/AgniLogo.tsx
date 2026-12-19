interface AgniLogoProps {
  compact?: boolean;
  className?: string;
}

export function AgniLogo({ compact = false, className = '' }: AgniLogoProps) {
  return (
    <div className={`flex items-center gap-2.5 select-none ${className}`}>
      <svg
        width="34"
        height="34"
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="agni-bg" x1="0" y1="0" x2="64" y2="64" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0D3E7C" />
            <stop offset="100%" stopColor="#0A1F44" />
          </linearGradient>
          <linearGradient id="agni-stroke" x1="32" y1="10" x2="32" y2="50" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#EAF6FF" />
            <stop offset="48%" stopColor="#5BAFF9" />
            <stop offset="100%" stopColor="#1579E6" />
          </linearGradient>
        </defs>
        <rect width="64" height="64" rx="14" fill="url(#agni-bg)" />
        <rect x="1.5" y="1.5" width="61" height="61" rx="12.5" stroke="#5BAFF9" strokeOpacity="0.4" strokeWidth="1.5" />
        {/* Contour & ridge lines */}
        <path d="M11 45C18 39 25 36 32 36C39 36 46 39 53 45" stroke="#5BAFF9" strokeOpacity="0.48" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M15 51.5C22 46.5 27 44.5 32 44.5C37 44.5 42 46.5 49 51.5" stroke="#B9DEFF" strokeOpacity="0.32" strokeWidth="1.3" strokeLinecap="round" />
        {/* Mountain / A-shape silhouette */}
        <path d="M32 11L46 46H40.2L37.1 37.8H26.9L23.8 46H18L32 11Z" stroke="url(#agni-stroke)" strokeWidth="3" strokeLinejoin="round" />
        {/* Stylised flame core */}
        <path d="M32 21C35.2 26.2 37.5 29.8 36.4 33.4C35.5 36.3 33.6 37.5 32 37.5C30.4 37.5 28.5 36.3 27.6 33.4C26.5 29.8 28.8 26.2 32 21Z" fill="#EAF6FF" />
      </svg>
      {!compact && (
        <div className="flex flex-col leading-tight min-w-0">
          <span className="text-[17px] font-bold tracking-tight text-[#EAF6FF] whitespace-nowrap">AGNI</span>
          <span className="text-[11px] font-medium text-[#B9DEFF]/80 whitespace-nowrap">Wildfire Intelligence</span>
        </div>
      )}
    </div>
  );
}
