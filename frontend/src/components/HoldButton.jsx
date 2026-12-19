import React, { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Press-and-hold confirmation for irreversible actions (sending an alert).
 * Works with pointer, and with Space/Enter held down. Assistive tech that
 * fires a plain click (no pointer, no key events) confirms immediately, since
 * it cannot hold a button.
 */
export default function HoldButton({
  onConfirm,
  disabled = false,
  loading = false,
  holdMs = 900,
  idleLabel = 'Hold to send',
  busyLabel = 'Sending...',
  className = '',
  children,
  icon,
}) {
  const [progress, setProgress] = useState(0);
  const rafRef = useRef(0);
  const startRef = useRef(0);
  const holdingRef = useRef(false);
  const firedRef = useRef(false);
  const confirmRef = useRef(onConfirm);
  confirmRef.current = onConfirm;

  const stop = useCallback(() => {
    holdingRef.current = false;
    cancelAnimationFrame(rafRef.current);
  }, []);

  useEffect(() => stop, [stop]);

  const tick = useCallback(() => {
    const p = Math.min(1, (performance.now() - startRef.current) / holdMs);
    setProgress(p);
    if (p >= 1) {
      holdingRef.current = false;
      if (!firedRef.current) {
        firedRef.current = true;
        confirmRef.current?.();
        setTimeout(() => setProgress(0), 500);
      }
    } else {
      rafRef.current = requestAnimationFrame(tick);
    }
  }, [holdMs]);

  const start = () => {
    if (disabled || loading || holdingRef.current) return;
    firedRef.current = false;
    holdingRef.current = true;
    startRef.current = performance.now();
    rafRef.current = requestAnimationFrame(tick);
  };

  const cancel = () => {
    if (!holdingRef.current) return;
    stop();
    if (!firedRef.current) setProgress(0);
  };

  const isHoldKey = (e) => e.key === ' ' || e.key === 'Enter';

  return (
    <button
      type="button"
      disabled={disabled || loading}
      aria-label={`${idleLabel}. Press and hold to confirm.`}
      onPointerDown={start}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onKeyDown={(e) => {
        if (!isHoldKey(e)) return;
        e.preventDefault();
        if (!e.repeat) start();
      }}
      onKeyUp={(e) => {
        if (!isHoldKey(e)) return;
        e.preventDefault();
        cancel();
      }}
      onBlur={cancel}
      onClick={(e) => {
        // detail === 0: synthetic click from assistive tech or element.click()
        if (e.detail === 0 && !disabled && !loading) confirmRef.current?.();
      }}
      className={`btn btn-primary relative overflow-hidden select-none touch-none ${className}`}
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0"
        style={{
          width: `${progress * 100}%`,
          background: 'rgb(var(--paper) / 0.28)',
        }}
      />
      <span className="relative flex items-center gap-2">
        {icon}
        {loading ? busyLabel : children || idleLabel}
      </span>
    </button>
  );
}
