import React, { useMemo, useState } from 'react';
import { CATEGORY_COLORS, CATEGORY_TEXT, hexA } from '../lib/risk';

/**
 * All 48 wards as tiles. Tile order is fixed (hottest first today) so the
 * mosaic reads as a spectrum; colours cross-fade when the day changes.
 */
export default function HeatMosaic({ rows, day = 0, onSelect }) {
  const [hover, setHover] = useState(null);

  const ordered = useMemo(
    () =>
      [...rows].sort(
        (a, b) => (b.days[0]?.risk_score || 0) - (a.days[0]?.risk_score || 0),
      ),
    [rows],
  );

  const hovered = hover ? ordered.find((r) => r.ward_id === hover) : null;
  const hoveredDay = hovered?.days[day];

  return (
    <div>
      <div
        className="grid grid-cols-8 sm:grid-cols-12 gap-1.5 sm:gap-2"
        role="list"
        aria-label="All 48 wards coloured by risk level"
      >
        {ordered.map((row, i) => {
          const cell = row.days[day];
          const cat = cell?.category || 'Low';
          const color = CATEGORY_COLORS[cat];
          const glow = cat === 'Extreme' || cat === 'High';
          return (
            <button
              key={row.ward_id}
              type="button"
              role="listitem"
              aria-label={`${row.ward_name}, ${cat}, score ${Math.round(cell?.risk_score || 0)}`}
              onClick={() => onSelect && onSelect(row.ward_id)}
              onMouseEnter={() => setHover(row.ward_id)}
              onMouseLeave={() => setHover(null)}
              onFocus={() => setHover(row.ward_id)}
              onBlur={() => setHover(null)}
              className="tile-in relative aspect-square rounded-[9px] text-[10px] font-semibold tabular-nums transition-[transform,background-color,box-shadow] duration-500 ease-emphasized hover:z-10 hover:scale-[1.16] focus-visible:z-10 focus-visible:scale-[1.16]"
              style={{
                '--i': i,
                backgroundColor: color,
                color: CATEGORY_TEXT[cat],
                boxShadow: glow
                  ? `0 0 ${cat === 'Extreme' ? 16 : 9}px ${hexA(color, cat === 'Extreme' ? 0.55 : 0.3)}`
                  : 'none',
              }}
            >
              <span className="opacity-75">{row.ward_id}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex min-h-[44px] items-center justify-between gap-4 text-sm">
        {hovered && hoveredDay ? (
          <div className="fade-in flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
            <span className="font-heading text-base font-semibold text-ink">
              {hovered.ward_name}
            </span>
            <span className="text-xs text-slate">{hovered.zone} zone</span>
            <span className="tabular-nums text-ink">
              Score {Math.round(hoveredDay.risk_score)}
            </span>
            <span className="text-xs text-slate">{hoveredDay.category}</span>
          </div>
        ) : (
          <span className="text-xs text-slate">
            Hover a tile to read a ward. Select one to open it on the map.
          </span>
        )}
      </div>
    </div>
  );
}
