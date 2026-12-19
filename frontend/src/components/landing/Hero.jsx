import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronDown } from 'lucide-react';
import AnimatedNumber from '../AnimatedNumber';
import Skeleton from '../Skeleton';

function issuedTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  let h = d.getHours();
  const m = d.getMinutes().toString().padStart(2, '0');
  const ampm = h >= 12 ? 'pm' : 'am';
  h = h % 12 || 12;
  return `${h}:${m} ${ampm}`;
}

export default function Hero({ summary }) {
  const today = summary?.day_counts?.[0];
  const count = today ? (today.High || 0) + (today.Extreme || 0) : null;
  const stale = summary?.data_status === 'stale';

  return (
    <section className="relative flex min-h-screen items-center overflow-hidden">
      <div className="hero-scrim absolute inset-0" aria-hidden="true" />
      <div className="relative mx-auto w-full max-w-[1280px] px-5 pb-28 pt-32 md:px-10">
        {summary && (
          <div className="fade-in inline-flex items-center gap-2.5 rounded-full border border-river bg-panel/60 px-3.5 py-1.5 text-xs text-ink backdrop-blur-md">
            <span
              className="live-dot"
              style={stale ? { background: '#F28A3A', animation: 'none' } : undefined}
              aria-hidden="true"
            />
            {stale ? 'Showing the last saved forecast' : (
              <>
                Forecast issued{' '}
                <span className="tabular-nums">{issuedTime(summary.issued_at) || 'this morning'}</span>
              </>
            )}
          </div>
        )}

        <h1 className="mt-6 max-w-4xl font-heading text-[clamp(2.7rem,8.2vw,6.8rem)] font-semibold leading-[0.94] tracking-[-0.035em] text-ink">
          <span className="rise block" style={{ '--i': 1 }}>
            48 wards.
          </span>
          <span className="rise block" style={{ '--i': 2 }}>
            Five days.
          </span>
          <span className="rise heat-text block pb-2" style={{ '--i': 3 }}>
            One heat forecast.
          </span>
        </h1>

        <p className="rise mt-7 max-w-md text-base leading-relaxed text-slate" style={{ '--i': 5 }}>
          Ward-level heat-health risk for Ahmedabad, the reasons behind every score, and a
          reviewed path from forecast to advisory.
        </p>

        <div className="rise mt-9 flex flex-wrap items-center gap-3" style={{ '--i': 6 }}>
          <Link to="/dashboard" className="btn btn-primary !px-6 !py-3 !text-sm">
            Open the dashboard
            <ArrowRight size={16} strokeWidth={2} />
          </Link>
          <Link to="/map" className="btn btn-secondary !px-6 !py-3 !text-sm">
            See the map
          </Link>
        </div>

        <div className="rise mt-14" style={{ '--i': 7 }}>
          {count !== null ? (
            <div className="flex items-end gap-4">
              <AnimatedNumber
                value={count}
                animateOnMount
                duration={1400}
                className="font-heading text-[clamp(4rem,9vw,6.5rem)] font-bold leading-[0.85] tracking-[-0.04em] text-ink"
              />
              <span className="max-w-[190px] pb-1 text-sm leading-snug text-slate">
                wards at High or Extreme today
              </span>
            </div>
          ) : (
            <Skeleton className="h-20 w-64" />
          )}
        </div>
      </div>

      <div className="absolute inset-x-0 bottom-7 flex justify-center text-slate" aria-hidden="true">
        <ChevronDown size={22} strokeWidth={1.5} className="scroll-cue" />
      </div>
    </section>
  );
}
