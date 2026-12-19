import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';

/**
 * Segmented control with a single pill that glides between options.
 * tabs: [{ value, label }]. Arrow keys move the selection.
 */
export default function SlidingTabs({
  tabs,
  value,
  onChange,
  ariaLabel,
  className = '',
  size = 'md',
}) {
  const wrapRef = useRef(null);
  const btnRefs = useRef({});
  const [pill, setPill] = useState({ left: 0, width: 0, ready: false });

  const measure = useCallback(() => {
    const el = btnRefs.current[value];
    if (el) {
      const next = { left: el.offsetLeft, width: el.offsetWidth, ready: true };
      setPill((prev) =>
        prev.left === next.left && prev.width === next.width && prev.ready ? prev : next,
      );
    }
  }, [value]);

  useLayoutEffect(() => {
    measure();
  }, [measure, tabs]);

  useLayoutEffect(() => {
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => measure());
    if (wrapRef.current) ro.observe(wrapRef.current);
    Object.values(btnRefs.current).forEach((el) => el && ro.observe(el));
    return () => ro.disconnect();
  }, [measure, tabs]);

  const onKeyDown = (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const idx = tabs.findIndex((t) => t.value === value);
    const next =
      e.key === 'ArrowRight'
        ? tabs[Math.min(tabs.length - 1, idx + 1)]
        : tabs[Math.max(0, idx - 1)];
    if (next && next.value !== value) {
      onChange(next.value);
      const el = btnRefs.current[next.value];
      if (el) el.focus();
    }
  };

  const pad = size === 'sm' ? 'px-3 py-1 text-xs' : 'px-3.5 py-1.5 text-[13px]';

  return (
    <div
      ref={wrapRef}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className={`relative inline-flex items-center rounded-control border border-river bg-raise p-1 ${className}`}
    >
      <span
        aria-hidden="true"
        className="absolute left-0 top-1 bottom-1 rounded-[8px] bg-ink transition-[transform,width,opacity] duration-300 ease-emphasized"
        style={{
          width: pill.width,
          transform: `translateX(${pill.left}px)`,
          opacity: pill.ready ? 1 : 0,
        }}
      />
      {tabs.map((tab) => {
        const selected = tab.value === value;
        return (
          <button
            key={tab.value}
            ref={(el) => {
              btnRefs.current[tab.value] = el;
            }}
            type="button"
            role="tab"
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.value)}
            className={`relative z-10 whitespace-nowrap rounded-[8px] font-medium transition-colors duration-200 ${pad} ${
              selected ? 'text-paper' : 'text-slate hover:text-ink'
            } ${tab.className || ''}`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
