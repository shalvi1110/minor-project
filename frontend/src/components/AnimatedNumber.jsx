import React, { useEffect, useRef, useState } from 'react';
import useReducedMotion from '../hooks/useReducedMotion';

/**
 * Tweens between numeric values. Set animateOnMount to count up from zero
 * the first time it appears.
 */
export default function AnimatedNumber({
  value,
  decimals = 0,
  duration = 750,
  animateOnMount = false,
  format,
  className = '',
  style,
}) {
  const reduced = useReducedMotion();
  const initial = typeof value === 'number' && !Number.isNaN(value) ? value : 0;
  const [display, setDisplay] = useState(animateOnMount ? 0 : initial);
  const fromRef = useRef(animateOnMount ? 0 : initial);
  const rafRef = useRef(0);

  useEffect(() => {
    if (typeof value !== 'number' || Number.isNaN(value)) return undefined;
    if (reduced) {
      fromRef.current = value;
      setDisplay(value);
      return undefined;
    }
    const from = fromRef.current;
    const to = value;
    if (from === to) {
      setDisplay(to);
      return undefined;
    }
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const current = from + (to - from) * eased;
      fromRef.current = current;
      setDisplay(current);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        fromRef.current = to;
        setDisplay(to);
      }
    };
    rafRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafRef.current);
  }, [value, duration, reduced]);

  const shown = format
    ? format(display)
    : decimals > 0
      ? display.toFixed(decimals)
      : String(Math.round(display));

  return (
    <span className={`tabular-nums ${className}`} style={style}>
      {shown}
    </span>
  );
}
