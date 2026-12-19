import React from 'react';
import { useNavigate } from 'react-router-dom';
import AnimatedNumber from '../AnimatedNumber';
import HeatMosaic from '../HeatMosaic';
import SlidingTabs from '../SlidingTabs';
import Skeleton from '../Skeleton';
import { formatDate, formatShortDay } from '../../lib/risk';

export default function DaysSection({ sectionRef, pinned, day, onDayChange, summary, grid }) {
  const navigate = useNavigate();
  const counts = summary?.day_counts || [];
  const selected = counts[Math.min(day, counts.length - 1)];
  const n = selected ? (selected.High || 0) + (selected.Extreme || 0) : null;

  const tabs = counts.map((d, i) => ({
    value: i,
    label: i === 0 ? 'Today' : formatShortDay(d.date),
  }));

  return (
    <section
      ref={sectionRef}
      aria-labelledby="days-heading"
      className="relative"
      style={pinned ? { height: '320vh' } : undefined}
    >
      <div
        className={
          pinned
            ? 'sticky top-0 flex h-screen items-center'
            : 'flex items-center py-24'
        }
      >
        <div className="mx-auto w-full max-w-[1280px] px-5 md:px-10">
          <div className="landing-card max-w-3xl p-6 md:p-9">
            <h2 id="days-heading" className="font-heading text-sm font-medium text-slate">
              The next five days
            </h2>

            <div className="mt-3 flex flex-wrap items-end gap-x-5 gap-y-2">
              {n !== null ? (
                <AnimatedNumber
                  value={n}
                  className="font-heading text-[clamp(4.2rem,10vw,7.5rem)] font-bold leading-[0.85] tracking-[-0.045em] text-ink"
                />
              ) : (
                <Skeleton className="h-24 w-40" />
              )}
              <p className="pb-2 font-heading text-xl font-medium leading-tight text-ink md:text-2xl">
                wards at High or Extreme
                {selected && (
                  <span className="block text-slate">
                    {day === 0 ? 'today' : `on ${formatDate(selected.date)}`}
                  </span>
                )}
              </p>
            </div>

            <div className="mt-6 max-w-full overflow-x-auto">
              <SlidingTabs
                tabs={tabs}
                value={day}
                onChange={onDayChange}
                ariaLabel="Forecast day"
              />
            </div>

            <div className="mt-7">
              {grid ? (
                <HeatMosaic
                  rows={grid.rows}
                  day={Math.min(day, 4)}
                  onSelect={(id) => navigate(`/map?ward=${encodeURIComponent(id)}`)}
                />
              ) : (
                <div className="grid grid-cols-8 gap-1.5 sm:grid-cols-12 sm:gap-2" aria-hidden="true">
                  {Array.from({ length: 48 }).map((_, i) => (
                    <Skeleton key={i} className="aspect-square !rounded-[9px]" />
                  ))}
                </div>
              )}
            </div>

            {pinned && (
              <p className="mt-2 text-xs text-slate">
                Scroll to move through the days. The city behind this card follows.
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
