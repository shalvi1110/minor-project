import React from 'react';
import { CATEGORY_COLORS, hexA } from '../lib/risk';

export default function RiskBadge({ category, className = '' }) {
  const color = CATEGORY_COLORS[category] || CATEGORY_COLORS.Low;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium text-ink ${className}`}
      style={{ backgroundColor: hexA(color, 0.14), borderColor: hexA(color, 0.5) }}
    >
      <span
        className="inline-block h-2 w-2 rounded-full"
        style={{ backgroundColor: color }}
      />
      {category}
    </span>
  );
}
