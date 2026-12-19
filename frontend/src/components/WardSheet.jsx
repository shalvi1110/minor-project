import React, { useEffect, useRef, useState } from 'react';
import { X, Check } from 'lucide-react';
import { getWard } from '../api/client';
import { CATEGORY_COLORS, formatShortDay, formatDate, fmt } from '../lib/risk';
import RiskGauge from './RiskGauge';
import RiskBadge from './RiskBadge';
import Skeleton from './Skeleton';

function Metric({ label, value, unit, note, index = 0 }) {
  return (
    <div
      className="rise rounded-control border border-river bg-raise/70 px-3.5 py-3"
      style={{ '--i': index }}
    >
      <div className="text-[11px] text-slate">{label}</div>
      <div className="mt-0.5 font-heading text-lg font-semibold tabular-nums text-ink">
        {value}
        {unit && <span className="ml-0.5 text-xs font-normal text-slate">{unit}</span>}
      </div>
      {note && <div className="text-[10px] text-slate">{note}</div>}
    </div>
  );
}

function Section({ title, children, index = 0 }) {
  return (
    <section className="rise px-6 py-5" style={{ '--i': index }}>
      <h3 className="mb-3 font-heading text-sm font-semibold text-ink">{title}</h3>
      {children}
    </section>
  );
}

function Row({ label, value }) {
  return (
    <div className="flex justify-between gap-4 border-b border-river/60 py-2 text-xs last:border-b-0">
      <span className="text-slate">{label}</span>
      <span className="text-right font-medium tabular-nums text-ink">{value}</span>
    </div>
  );
}

function LoadingBody() {
  return (
    <div className="space-y-6 px-6 py-6" aria-busy="true">
      <div className="flex justify-center">
        <Skeleton className="h-[190px] w-[190px] !rounded-full" />
      </div>
      <Skeleton className="h-24 w-full" />
      <div className="grid grid-cols-2 gap-2">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-16" />
        ))}
      </div>
      <Skeleton className="h-28 w-full" />
    </div>
  );
}

export default function WardSheet({ wardId, selectedDay = 0, onDayChange, onClose }) {
  const [ward, setWard] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const closeRef = useRef(null);

  // Close on Escape
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && wardId) onClose?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [wardId, onClose]);

  // Fetch when the ward changes
  useEffect(() => {
    if (!wardId) {
      setError(null);
      return undefined;
    }
    let mounted = true;
    setLoading(true);
    setError(null);
    getWard(wardId)
      .then((data) => {
        if (!mounted) return;
        setWard(data);
        setLoading(false);
      })
      .catch((err) => {
        if (!mounted) return;
        setError(err.message || 'Could not load ward details.');
        setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [wardId]);

  // Move focus into the sheet once it has slid in
  useEffect(() => {
    if (!wardId) return undefined;
    const t = setTimeout(() => closeRef.current?.focus({ preventScroll: true }), 380);
    return () => clearTimeout(t);
  }, [wardId]);

  const isOpen = Boolean(wardId);
  const forecast = ward?.forecast || [];
  const current = forecast[selectedDay] || forecast[0];
  const factors = (ward?.top_factors || []).slice(0, 3);
  const maxImpact = Math.max(...factors.map((f) => Math.abs(f.impact)), 1);
  const demo = ward?.demographics;
  const showBody = !loading && !error && ward && current;

  return (
    <aside
      aria-label="Ward details"
      aria-hidden={!isOpen}
      className="fixed right-0 top-0 z-50 h-full w-full overflow-y-auto border-l border-river bg-panel/95 backdrop-blur-2xl sm:w-[420px]"
      style={{
        transform: isOpen ? 'translateX(0)' : 'translateX(105%)',
        visibility: isOpen ? 'visible' : 'hidden',
        transition: isOpen
          ? 'transform 0.4s cubic-bezier(0.2, 0.8, 0.2, 1), visibility 0s'
          : 'transform 0.3s ease-in, visibility 0s linear 0.3s',
        boxShadow: isOpen ? '-24px 0 60px rgb(0 0 0 / 0.28)' : 'none',
      }}
    >
      {/* Header */}
      <div className="sticky top-0 z-10 flex items-start justify-between border-b border-river bg-panel/90 px-6 py-5 backdrop-blur-xl">
        <div className="min-w-0">
          {ward ? (
            <>
              <h2 className="truncate font-heading text-2xl font-semibold leading-tight text-ink">
                {ward.ward_name}
              </h2>
              <div className="mt-0.5 text-xs text-slate">
                {ward.zone} zone, ward <span className="tabular-nums">{wardId}</span>
              </div>
            </>
          ) : (
            <div className="text-sm text-slate">
              Ward <span className="tabular-nums">{wardId || ''}</span>
            </div>
          )}
        </div>
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Close ward sheet"
          className="btn btn-quiet !p-2"
        >
          <X size={18} strokeWidth={1.75} />
        </button>
      </div>

      {loading && <LoadingBody />}

      {error && (
        <div className="m-6 rounded-control border border-risk-extreme/50 bg-risk-extreme/10 p-4 text-xs text-ink" role="alert">
          {error}
        </div>
      )}

      {showBody && (
        <div key={wardId} className="pb-10">
          {/* Score */}
          <div className="rise flex flex-col items-center px-6 pt-7 pb-5" style={{ '--i': 0 }}>
            <RiskGauge
              key={`${wardId}-gauge`}
              score={current.risk_score}
              category={current.category}
              size={196}
              showLabel={false}
            />
            <div className="mt-2 flex items-center gap-2">
              <RiskBadge category={current.category} />
              <span className="text-xs text-slate">
                {selectedDay === 0 ? 'Today' : formatDate(current.date)}
              </span>
            </div>
          </div>

          {/* Five days */}
          <div className="rise px-6 pb-6" style={{ '--i': 1 }}>
            <div className="grid grid-cols-5 gap-2">
              {forecast.map((f, i) => {
                const sel = i === (forecast[selectedDay] ? selectedDay : 0);
                return (
                  <button
                    key={f.date || i}
                    type="button"
                    aria-pressed={sel}
                    onClick={() => onDayChange?.(f.lead_days !== undefined ? f.lead_days : i)}
                    className={`rounded-control border px-1.5 pb-2 pt-2 text-center transition-[background-color,border-color] duration-200 ${
                      sel
                        ? 'border-ink bg-raise'
                        : 'border-river hover:border-slate/60'
                    }`}
                  >
                    <div className="flex h-12 items-end justify-center">
                      <div
                        className="grow-y w-full max-w-[26px] rounded-t-[6px]"
                        style={{
                          '--i': i,
                          height: `${Math.max(10, Math.min(100, f.risk_score))}%`,
                          backgroundColor: CATEGORY_COLORS[f.category] || CATEGORY_COLORS.Low,
                        }}
                      />
                    </div>
                    <div className="mt-1.5 font-heading text-base font-semibold tabular-nums text-ink">
                      {Math.round(f.risk_score)}
                    </div>
                    <div className="text-[10px] text-slate">
                      {i === 0 ? 'Today' : formatShortDay(f.date)}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-river" />

          {/* Weather */}
          <Section title="Conditions" index={2}>
            <div className="grid grid-cols-2 gap-2">
              <Metric index={0} label="Feels like (UTCI)" value={fmt(current.utci_max)} unit="°C" />
              <Metric index={1} label="Max temperature" value={fmt(current.tmax)} unit="°C" />
              <Metric index={2} label="WBGT" value={fmt(current.wbgt_max)} unit="°C" />
              <Metric index={3} label="Heat index" value={fmt(current.hi_max)} unit="°C" />
              <Metric index={4} label="Humidity" value={fmt(current.rh_mean, 0)} unit="%" />
              <Metric
                index={5}
                label="Excess deaths estimate"
                value={`${current.excess_deaths_est?.low ?? '–'}–${current.excess_deaths_est?.high ?? '–'}`}
                note="Indicative only"
              />
            </div>
          </Section>

          <div className="border-t border-river" />

          {/* Why */}
          <Section title="Why this score" index={3}>
            <div className="space-y-3.5">
              {factors.map((factor, i) => {
                const pct = Math.min(100, Math.max(8, (Math.abs(factor.impact) / maxImpact) * 100));
                return (
                  <div key={i} className="text-xs">
                    <div className="mb-1.5 flex justify-between gap-3">
                      <span className="text-ink">{factor.label}</span>
                      <span className="tabular-nums text-slate">
                        {factor.impact > 0 ? '+' : ''}
                        {factor.impact.toFixed(2)}
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-river/60">
                      <div
                        className="grow-x h-full rounded-full bg-ink"
                        style={{ '--i': i, width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </Section>

          {demo && (
            <>
              <div className="border-t border-river" />
              <Section title="Who lives here" index={4}>
                <div>
                  <Row label="Population" value={demo.population.toLocaleString()} />
                  <Row label="Density" value={`${Math.round(demo.density_km2).toLocaleString()} / km²`} />
                  <Row label="Child share" value={`${(demo.child_share * 100).toFixed(1)}%`} />
                  <Row label="SC/ST share" value={`${(demo.sc_st_share * 100).toFixed(1)}%`} />
                  <Row label="Illiteracy share" value={`${(demo.illiteracy_share * 100).toFixed(1)}%`} />
                  <Row label="Outdoor-worker proxy" value={`${(demo.outdoor_proxy * 100).toFixed(1)}%`} />
                  <Row label="Vulnerability index" value={demo.vulnerability_index.toFixed(2)} />
                  <Row label="Vulnerability rank" value={`${demo.vulnerability_rank} of 48`} />
                </div>
                <p className="mt-2 text-[11px] text-slate">The outdoor-worker figure is a proxy.</p>
              </Section>
            </>
          )}

          {(ward.recommendations || []).length > 0 && (
            <>
              <div className="border-t border-river" />
              <Section title="Recommended actions" index={5}>
                <ul className="space-y-2.5">
                  {ward.recommendations.map((rec, i) => (
                    <li key={i} className="rise flex gap-3 text-xs leading-relaxed text-ink" style={{ '--i': i + 6 }}>
                      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-ink/10 text-ink">
                        <Check size={11} strokeWidth={2.5} />
                      </span>
                      {rec}
                    </li>
                  ))}
                </ul>
              </Section>
            </>
          )}
        </div>
      )}
    </aside>
  );
}
