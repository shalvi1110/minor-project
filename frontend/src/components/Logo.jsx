import React from 'react';

/** Gauge-ring mark: the same 270 degree arc used by the risk gauge. */
export default function Logo({ size = 32 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id="hwLogoGrad" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#5BBFAE" />
          <stop offset="0.45" stopColor="#F4C84E" />
          <stop offset="0.75" stopColor="#F28A3A" />
          <stop offset="1" stopColor="#E23D55" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill="rgb(var(--raise))" />
      <circle
        cx="16"
        cy="16"
        r="9"
        fill="none"
        stroke="url(#hwLogoGrad)"
        strokeWidth="3.4"
        strokeLinecap="round"
        strokeDasharray="42 57"
        transform="rotate(135 16 16)"
      />
      <circle cx="16" cy="16" r="2.6" fill="#F28A3A" />
    </svg>
  );
}
