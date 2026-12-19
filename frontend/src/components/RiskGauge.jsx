import React, { useEffect, useState } from 'react';
import AnimatedNumber from './AnimatedNumber';
import { CATEGORY_COLORS, categoryFromScore, hexA } from '../lib/risk';

const R = 42;
const CIRC = 2 * Math.PI * R;
const SWEEP = 270 / 360;
const ARC = CIRC * SWEEP;
const TICKS = [0.25, 0.5, 0.75];

function polar(t, radius) {
  const angle = ((135 + 270 * t) * Math.PI) / 180;
  return [50 + radius * Math.cos(angle), 50 + radius * Math.sin(angle)];
}

/**
 * 270 degree gauge for a 0-100 risk score. The arc sweeps in on first render
 * and eases to new values; ticks mark the category thresholds at 25/50/75.
 */
export default function RiskGauge({
  score = 0,
  category,
  size = 200,
  showLabel = true,
  animateOnMount = true,
}) {
  const pct = Math.max(0, Math.min(1, (Number(score) || 0) / 100));
  const cat = category || categoryFromScore(score);
  const color = CATEGORY_COLORS[cat] || CATEGORY_COLORS.Low;
  const [shown, setShown] = useState(animateOnMount ? 0 : pct);

  useEffect(() => {
    let id2 = 0;
    const id1 = requestAnimationFrame(() => {
      id2 = requestAnimationFrame(() => setShown(pct));
    });
    return () => {
      cancelAnimationFrame(id1);
      cancelAnimationFrame(id2);
    };
  }, [pct]);

  const stroke = 7;

  return (
    <div
      className="relative inline-block shrink-0"
      style={{ width: size, height: size }}
    >
      <svg
        viewBox="0 0 100 100"
        width={size}
        height={size}
        role="img"
        aria-label={`Risk score ${Math.round(score)} out of 100, ${cat}`}
      >
        <g transform="rotate(135 50 50)">
          <circle
            cx="50"
            cy="50"
            r={R}
            fill="none"
            stroke="rgb(var(--river))"
            strokeOpacity="0.7"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${ARC} ${CIRC}`}
          />
          <circle
            cx="50"
            cy="50"
            r={R}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={`${Math.max(0.01, ARC * shown)} ${CIRC}`}
            style={{
              transition:
                'stroke-dasharray 1s cubic-bezier(0.2, 0.8, 0.2, 1), stroke 0.5s ease',
              filter: `drop-shadow(0 0 4px ${hexA(color, 0.6)})`,
              opacity: shown > 0.002 ? 1 : 0,
            }}
          />
        </g>
        {TICKS.map((t) => {
          const [x1, y1] = polar(t, R - stroke / 2 - 2.5);
          const [x2, y2] = polar(t, R - stroke / 2 - 6);
          return (
            <line
              key={t}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="rgb(var(--slate))"
              strokeOpacity="0.6"
              strokeWidth="1"
              strokeLinecap="round"
            />
          );
        })}
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <AnimatedNumber
          value={Math.round(score)}
          animateOnMount={animateOnMount}
          className="font-heading font-bold leading-none text-ink"
          duration={1000}
          style={{ fontSize: size * 0.3 }}
        />
        {showLabel && (
          <span
            className="mt-1 font-medium text-slate"
            style={{ fontSize: Math.max(11, size * 0.075) }}
          >
            {cat}
          </span>
        )}
      </div>
    </div>
  );
}
