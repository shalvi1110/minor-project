import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  ReferenceLine,
  Cell,
} from 'recharts';
import { getWard } from '../api/client';
import { CATEGORY_COLORS, formatShortDay } from '../lib/risk';

export default function WardSheet({
  wardId,
  selectedDay = 0,
  onDayChange,
  onClose,
}) {
  const [ward, setWard] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Close on Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && wardId) {
        onClose?.();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [wardId, onClose]);

  // Fetch ward details when wardId changes
  useEffect(() => {
    if (!wardId) {
      setWard(null);
      setError(null);
      return;
    }

    let isMounted = true;
    setLoading(true);
    setError(null);

    getWard(wardId)
      .then((data) => {
        if (isMounted) {
          setWard(data);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (isMounted) {
          setError(err.message || 'Could not load ward details.');
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [wardId]);

  const isOpen = Boolean(wardId);

  const currentForecast =
    ward?.forecast?.[selectedDay] || ward?.forecast?.[0];

  const chartData = (ward?.forecast || []).map((f, idx) => ({
    lead_days: f.lead_days !== undefined ? f.lead_days : idx,
    date: f.date,
    shortDay: formatShortDay(f.date),
    risk_score: Math.round(f.risk_score),
    category: f.category,
  }));

  const factors = (ward?.top_factors || []).slice(0, 3);
  const maxImpact = Math.max(
    ...factors.map((f) => Math.abs(f.impact)),
    1,
  );

  const demo = ward?.demographics;

  return (
    <aside
      aria-label="Ward details"
      aria-hidden={!isOpen}
      className={`fixed top-0 right-0 h-full w-[380px] bg-paper border-l border-river z-50 overflow-y-auto transition-transform duration-[250ms] ease-in-out ${
        isOpen ? 'translate-x-0' : 'translate-x-full pointer-events-none'
      }`}
    >
      {/* Top Header Rule with Close Button */}
      <div className="p-5 border-b border-river flex items-start justify-between">
        <div>
          {ward ? (
            <>
              <h2 className="font-heading text-xl font-bold text-ink leading-tight">
                {ward.ward_name}
              </h2>
              <div className="text-xs text-slate mt-0.5">
                {ward.zone} zone
              </div>
            </>
          ) : (
            <div className="text-xs text-slate">
              Ward <span className="tabular-nums">{wardId || ''}</span>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close ward sheet"
          className="text-slate hover:text-ink p-1 rounded-control"
        >
          <X size={18} strokeWidth={1.75} />
        </button>
      </div>

      {loading && (
        <div className="p-5 text-xs text-slate">
          Loading ward details...
        </div>
      )}

      {error && (
        <div className="p-5 text-xs text-risk-extreme">
          {error}
        </div>
      )}

      {!loading && !error && ward && currentForecast && (
        <div className="divide-y divide-river">
          {/* Section 1: Score & Level */}
          <div className="p-5">
            <div className="flex items-baseline gap-3">
              <span className="font-heading text-4xl font-bold tabular-nums text-ink">
                {Math.round(currentForecast.risk_score)}
              </span>
              <div className="flex items-center gap-1.5">
                <span
                  className="inline-block w-3 h-3 shrink-0"
                  style={{
                    backgroundColor:
                      CATEGORY_COLORS[currentForecast.category] || '#BFD8D2',
                  }}
                />
                <span className="text-sm font-medium text-ink">
                  {currentForecast.category}
                </span>
              </div>
            </div>
          </div>

          {/* Section 2: 5-day Recharts bar chart */}
          <div className="p-5">
            <div className="h-32 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  margin={{ top: 12, right: 8, left: -24, bottom: 0 }}
                >
                  <XAxis
                    dataKey="shortDay"
                    tickLine={false}
                    axisLine={{ stroke: '#C9D6DB' }}
                    tick={{ fill: '#5E7079', fontSize: 11 }}
                  />
                  <YAxis
                    domain={[0, 100]}
                    ticks={[0, 50, 75, 100]}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: '#5E7079', fontSize: 10 }}
                  />
                  <ReferenceLine
                    y={50}
                    stroke="#C9D6DB"
                    strokeDasharray="2 2"
                    label={{
                      value: 'High',
                      fill: '#5E7079',
                      fontSize: 10,
                      position: 'insideTopLeft',
                    }}
                  />
                  <ReferenceLine
                    y={75}
                    stroke="#C9D6DB"
                    strokeDasharray="2 2"
                    label={{
                      value: 'Extreme',
                      fill: '#5E7079',
                      fontSize: 10,
                      position: 'insideTopLeft',
                    }}
                  />
                  <Bar
                    dataKey="risk_score"
                    cursor="pointer"
                    onClick={(entry) => {
                      if (onDayChange && entry) {
                        onDayChange(entry.lead_days);
                      }
                    }}
                  >
                    {chartData.map((entry, index) => {
                      const isSelected = entry.lead_days === selectedDay;
                      return (
                        <Cell
                          key={`cell-${index}`}
                          fill={CATEGORY_COLORS[entry.category] || '#BFD8D2'}
                          stroke={isSelected ? '#22303A' : 'none'}
                          strokeWidth={isSelected ? 2 : 0}
                        />
                      );
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Section 3: Selected day weather & excess deaths */}
          <div className="p-5">
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between py-1 border-b border-river">
                <span className="text-slate">Feels-like (UTCI)</span>
                <span className="text-ink tabular-nums font-medium">
                  {currentForecast.utci_max.toFixed(1)} °C
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-river">
                <span className="text-slate">WBGT</span>
                <span className="text-ink tabular-nums font-medium">
                  {currentForecast.wbgt_max.toFixed(1)} °C
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-river">
                <span className="text-slate">Heat Index</span>
                <span className="text-ink tabular-nums font-medium">
                  {currentForecast.hi_max.toFixed(1)} °C
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-river">
                <span className="text-slate">Humidity</span>
                <span className="text-ink tabular-nums font-medium">
                  {currentForecast.rh_mean.toFixed(0)}%
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-river">
                <span className="text-slate">Max temperature</span>
                <span className="text-ink tabular-nums font-medium">
                  {currentForecast.tmax.toFixed(1)} °C
                </span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate">Excess deaths estimate</span>
                <span className="text-ink tabular-nums font-medium">
                  {currentForecast.excess_deaths_est?.low}–
                  {currentForecast.excess_deaths_est?.high}{' '}
                  <span className="text-slate font-normal text-[11px]">
                    (indicative only)
                  </span>
                </span>
              </div>
            </div>
          </div>

          {/* Section 4: Why this score */}
          <div className="p-5">
            <h3 className="text-xs font-semibold text-ink mb-3">
              Why this score
            </h3>
            <div className="space-y-2.5">
              {factors.map((factor, i) => {
                const pct = Math.min(
                  100,
                  Math.max(8, (Math.abs(factor.impact) / maxImpact) * 100),
                );
                return (
                  <div key={i} className="text-xs">
                    <div className="flex justify-between text-slate mb-1">
                      <span className="text-ink">{factor.label}</span>
                      <span className="tabular-nums">
                        {factor.impact > 0 ? '+' : ''}
                        {factor.impact.toFixed(2)}
                      </span>
                    </div>
                    <div className="w-full bg-river/40 h-2">
                      <div
                        className="bg-ink h-2"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Section 5: Who lives here */}
          {demo && (
            <div className="p-5">
              <h3 className="text-xs font-semibold text-ink mb-3">
                Who lives here
              </h3>
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between py-1 border-b border-river">
                  <span className="text-slate">Population</span>
                  <span className="text-ink tabular-nums font-medium">
                    {demo.population.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-river">
                  <span className="text-slate">Density</span>
                  <span className="text-ink tabular-nums font-medium">
                    {Math.round(demo.density_km2).toLocaleString()} / km²
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-river">
                  <span className="text-slate">Child share</span>
                  <span className="text-ink tabular-nums font-medium">
                    {(demo.child_share * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-river">
                  <span className="text-slate">SC/ST share</span>
                  <span className="text-ink tabular-nums font-medium">
                    {(demo.sc_st_share * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-river">
                  <span className="text-slate">Illiteracy share</span>
                  <span className="text-ink tabular-nums font-medium">
                    {(demo.illiteracy_share * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-river">
                  <span className="text-slate">Outdoor-worker proxy</span>
                  <span className="text-ink tabular-nums font-medium">
                    {(demo.outdoor_proxy * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="flex justify-between py-1 border-b border-river">
                  <span className="text-slate">Vulnerability index</span>
                  <span className="text-ink tabular-nums font-medium">
                    {demo.vulnerability_index.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between py-1">
                  <span className="text-slate">Vulnerability rank</span>
                  <span className="text-ink tabular-nums font-medium">
                    {demo.vulnerability_rank} of 48
                  </span>
                </div>
                <p className="text-[11px] text-slate pt-1">
                  Outdoor-worker figure is a proxy.
                </p>
              </div>
            </div>
          )}

          {/* Section 6: Recommended actions */}
          <div className="p-5">
            <h3 className="text-xs font-semibold text-ink mb-2">
              Recommended actions
            </h3>
            <ul className="divide-y divide-river/40 text-xs text-ink">
              {(ward.recommendations || []).map((rec, i) => (
                <li key={i} className="py-1.5 first:pt-0 last:pb-0">
                  {rec}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </aside>
  );
}

