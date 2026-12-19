import { useRef } from 'react';
import { degToCardinal, normalizeDeg, windFromToTowards } from '../../utils/wind';

interface WindCompassProps {
  windFromDeg: number;
  windSpeedLabel: string;
  size?: number;
  interactive?: boolean;
  onChange?: (newFromDeg: number) => void;
}

export function WindCompass({
  windFromDeg,
  windSpeedLabel,
  size = 112,
  interactive = false,
  onChange,
}: WindCompassProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const fromDeg = normalizeDeg(windFromDeg);
  const towardsDeg = windFromToTowards(fromDeg);

  const handlePointer = (clientX: number, clientY: number) => {
    if (!interactive || !onChange || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const dx = clientX - (rect.left + rect.width / 2);
    const dy = clientY - (rect.top + rect.height / 2);
    const angleRad = Math.atan2(dx, -dy); // 0° at top (North), clockwise
    const deg = Math.round(normalizeDeg((angleRad * 180) / Math.PI));
    onChange(deg);
  };

  return (
    <div className="flex flex-col items-center gap-1.5">
      <svg
        ref={svgRef}
        width={size}
        height={size}
        viewBox="0 0 120 120"
        className={interactive ? 'cursor-pointer select-none' : 'select-none'}
        role={interactive ? 'slider' : 'img'}
        aria-label={`Wind blowing from ${Math.round(fromDeg)} degrees ${degToCardinal(fromDeg)} towards ${Math.round(towardsDeg)} degrees ${degToCardinal(towardsDeg)}`}
        aria-valuemin={0}
        aria-valuemax={359}
        aria-valuenow={Math.round(fromDeg)}
        tabIndex={interactive ? 0 : undefined}
        onClick={(e) => handlePointer(e.clientX, e.clientY)}
        onKeyDown={(e) => {
          if (!interactive || !onChange) return;
          if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
            e.preventDefault();
            onChange(Math.round(normalizeDeg(fromDeg + 15)));
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
            e.preventDefault();
            onChange(Math.round(normalizeDeg(fromDeg - 15)));
          }
        }}
      >
        <circle cx="60" cy="60" r="54" fill="#071734" stroke="rgba(91,175,249,0.3)" strokeWidth="1.2" />
        <circle cx="60" cy="60" r="44" fill="none" stroke="rgba(91,175,249,0.14)" strokeDasharray="2 3" />

        {/* Degree ticks */}
        {Array.from({ length: 12 }).map((_, i) => {
          const ang = (i * 30 * Math.PI) / 180;
          const x1 = 60 + Math.sin(ang) * 48;
          const y1 = 60 - Math.cos(ang) * 48;
          const x2 = 60 + Math.sin(ang) * 53;
          const y2 = 60 - Math.cos(ang) * 53;
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="rgba(185,222,255,0.4)" strokeWidth={i % 3 === 0 ? 1.5 : 0.8} />;
        })}

        {/* Cardinals */}
        <text x="60" y="17" textAnchor="middle" fill="#EAF6FF" fontSize="9.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">N</text>
        <text x="103" y="63" textAnchor="middle" fill="#B9DEFF" fontSize="8.5" fontFamily="JetBrains Mono, monospace">E</text>
        <text x="60" y="108" textAnchor="middle" fill="#B9DEFF" fontSize="8.5" fontFamily="JetBrains Mono, monospace">S</text>
        <text x="17" y="63" textAnchor="middle" fill="#B9DEFF" fontSize="8.5" fontFamily="JetBrains Mono, monospace">W</text>

        {/* Rotating wind arrow: tail at FROM bearing, tip pointing TOWARDS bearing */}
        <g transform={`rotate(${towardsDeg} 60 60)`} style={{ transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)' }}>
          <line x1="60" y1="90" x2="60" y2="28" stroke="#5BAFF9" strokeWidth="2.4" strokeLinecap="round" />
          {/* Arrowhead (TOWARDS direction) */}
          <polygon points="60,21 53.5,33 66.5,33" fill="#EAF6FF" />
          {/* Tail marker (FROM origin) */}
          <circle cx="60" cy="91" r="4" fill="#FF923F" stroke="#0A1F44" strokeWidth="1.2" />
        </g>

        <circle cx="60" cy="60" r="14" fill="#0A1F44" stroke="rgba(91,175,249,0.45)" strokeWidth="1" />
        <text x="60" y="63" textAnchor="middle" fill="#EAF6FF" fontSize="8.5" fontWeight="600" fontFamily="JetBrains Mono, monospace">
          {Math.round(fromDeg)}°
        </text>
      </svg>

      <div className="text-center leading-tight">
        <div className="text-[11px] font-mono text-[#EAF6FF] tabular-nums">{windSpeedLabel}</div>
        <div className="text-[10px] text-[#B9DEFF]/80 font-mono">
          FROM {degToCardinal(fromDeg)} → {degToCardinal(towardsDeg)}
        </div>
      </div>
    </div>
  );
}
