import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  ReferenceLine,
  Tooltip,
} from 'recharts';
import { getWard } from '../api/client';
import { loadForecastGrid, peekForecastGrid } from '../lib/forecastCache';
import {
  formatDate,
  formatShortDay,
  CATEGORY_COLORS,
  CATEGORY_ORDER,
  hexA,
  fmt,
} from '../lib/risk';
import { useTheme } from '../context/ThemeContext';
import useReducedMotion from '../hooks/useReducedMotion';
import PageHeader from '../components/PageHeader';
import SlidingTabs from '../components/SlidingTabs';
import RiskBadge from '../components/RiskBadge';
import Skeleton from '../components/Skeleton';

const wardDetailCache = {};

const LEVEL_TABS = [
  { value: 'All', label: 'All wards' },
  { value: 'Moderate', label: 'Moderate+' },
  { value: 'High', label: 'High+' },
  { value: 'Extreme', label: 'Extreme' },
];

const SORT_TABS = [
  { value: 'ward', label: 'Ward name' },
  { value: 'score', label: "Today's score" },
];

function TrendTooltip({ active, payload }) {
  if (!active || !payload || !payload.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-control border border-river bg-panel px-3 py-2 text-xs shadow-xl">
      <div className="font-medium text-ink">{formatDate(p.date)}</div>
      <div className="mt-1 flex items-center gap-2 text-slate">
        <span
          className="inline-block h-2 w-2 rounded-full"
          style={{ backgroundColor: CATEGORY_COLORS[p.category] }}
        />
        <span className="tabular-nums text-ink">{p.risk_score}</span>, {p.category}
      </div>
    </div>
  );
}

export default function ForecastPage() {
  const initial = peekForecastGrid();
  const [data, setData] = useState(initial);
  const [loading, setLoading] = useState(!initial);
  const [error, setError] = useState(null);

  const [search, setSearch] = useState('');
  const [minLevel, setMinLevel] = useState('All');
  const [sortBy, setSortBy] = useState('ward');

  const [selectedWardId, setSelectedWardId] = useState(null);
  const [wardDetail, setWardDetail] = useState(null);
  const [wardLoading, setWardLoading] = useState(false);
  const [wardError, setWardError] = useState(null);

  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const detailRef = useRef(null);

  useEffect(() => {
    if (data) return undefined;
    let mounted = true;
    setLoading(true);
    loadForecastGrid()
      .then((grid) => {
        if (!mounted) return;
        setData(grid);
        setLoading(false);
      })
      .catch((err) => {
        if (!mounted) return;
        setError(err.message || 'Could not load forecast data.');
        setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [data]);

  useEffect(() => {
    if (!selectedWardId) {
      setWardDetail(null);
      return undefined;
    }
    if (wardDetailCache[selectedWardId]) {
      setWardDetail(wardDetailCache[selectedWardId]);
      setWardError(null);
      return undefined;
    }
    let mounted = true;
    setWardLoading(true);
    setWardError(null);
    getWard(selectedWardId)
      .then((detail) => {
        if (!mounted) return;
        wardDetailCache[selectedWardId] = detail;
        setWardDetail(detail);
        setWardLoading(false);
      })
      .catch((err) => {
        if (!mounted) return;
        setWardError(err.message || 'Could not load ward detail.');
        setWardLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [selectedWardId]);

  // Bring the detail panel into view when a ward is picked
  useEffect(() => {
    if (selectedWardId && detailRef.current) {
      detailRef.current.scrollIntoView({
        behavior: reduced ? 'auto' : 'smooth',
        block: 'nearest',
      });
    }
  }, [selectedWardId, reduced]);

  const sortedRows = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    const minIndex = CATEGORY_ORDER.indexOf(minLevel);
    const rows = data.rows.filter((row) => {
      if (q) {
        const hit =
          row.ward_name.toLowerCase().includes(q) ||
          row.ward_id.toLowerCase().includes(q) ||
          row.zone.toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (minLevel !== 'All') {
        return row.days.some((d) => d && CATEGORY_ORDER.indexOf(d.category) >= minIndex);
      }
      return true;
    });
    return rows.sort((a, b) =>
      sortBy === 'score'
        ? (b.days[0]?.risk_score || 0) - (a.days[0]?.risk_score || 0)
        : a.ward_name.localeCompare(b.ward_name),
    );
  }, [data, search, minLevel, sortBy]);

  if (loading) {
    return (
      <div aria-busy="true">
        <PageHeader title="Forecast" subtitle="Five-day ward-level risk across Ahmedabad." />
        <Skeleton className="mb-4 h-14 w-full !rounded-panel" />
        <Skeleton className="h-[520px] w-full !rounded-panel" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="panel p-6 text-sm" role="alert">
        <div className="font-medium text-ink">The forecast grid could not load.</div>
        <div className="mt-1 text-slate">{error}</div>
      </div>
    );
  }

  if (!data || !data.rows || data.rows.length === 0) {
    return <div className="panel p-6 text-sm text-slate">No forecast data is available yet.</div>;
  }

  const chartData = (wardDetail?.forecast || []).map((f, idx) => ({
    lead_days: f.lead_days !== undefined ? f.lead_days : idx,
    date: f.date,
    shortDay: formatShortDay(f.date),
    risk_score: Math.round(f.risk_score),
    category: f.category,
  }));
  const today = wardDetail?.forecast?.[0];

  return (
    <div>
      <PageHeader
        title="Forecast"
        subtitle="Five-day risk level and score for every ward. Select a row for its trend."
      />

      {/* Filters */}
      <div className="panel mb-4 flex flex-wrap items-center gap-3 p-3">
        <div className="relative">
          <Search
            size={15}
            strokeWidth={1.75}
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate"
          />
          <input
            type="text"
            placeholder="Search ward, zone or number"
            aria-label="Search wards"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="field w-64 !pl-9"
          />
        </div>
        <SlidingTabs
          tabs={LEVEL_TABS}
          value={minLevel}
          onChange={setMinLevel}
          ariaLabel="Minimum level on any day"
          size="sm"
        />
        <SlidingTabs
          tabs={SORT_TABS}
          value={sortBy}
          onChange={setSortBy}
          ariaLabel="Sort order"
          size="sm"
        />
        <span className="ml-auto text-xs text-slate">
          <span className="tabular-nums text-ink">{sortedRows.length}</span> of{' '}
          <span className="tabular-nums">{data.rows.length}</span> wards
        </span>
      </div>

      {/* Grid */}
      <div className="panel max-h-[620px] overflow-auto">
        <table className="w-full border-separate border-spacing-0">
          <thead>
            <tr>
              <th className="sticky left-0 top-0 z-30 min-w-[210px] border-b border-r border-river bg-panel p-3 text-left text-xs font-normal text-slate">
                Ward and zone
              </th>
              {data.dates.map((d, i) => (
                <th
                  key={d || i}
                  className="sticky top-0 z-20 min-w-[132px] border-b border-river bg-panel p-3 text-left text-xs font-normal text-slate"
                >
                  <span className="tabular-nums">{i === 0 ? 'Today, ' : ''}{formatDate(d)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sortedRows.length === 0 ? (
              <tr>
                <td colSpan={data.dates.length + 1} className="p-8 text-sm text-slate">
                  No wards match these filters. Clear the search or choose a lower level.
                </td>
              </tr>
            ) : (
              sortedRows.map((row) => {
                const isSelected = selectedWardId === row.ward_id;
                return (
                  <tr
                    key={row.ward_id}
                    onClick={() => setSelectedWardId(row.ward_id)}
                    className="group cursor-pointer"
                  >
                    <td
                      className={`sticky left-0 z-10 min-w-[210px] border-b border-r border-river p-3 text-left transition-colors duration-150 ${
                        isSelected ? 'bg-raise' : 'bg-panel group-hover:bg-raise'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-5 w-[3px] rounded-full bg-ink transition-opacity duration-200 ${
                            isSelected ? 'opacity-100' : 'opacity-0'
                          }`}
                        />
                        <div>
                          <div className="text-sm font-medium text-ink">{row.ward_name}</div>
                          <div className="mt-0.5 text-xs text-slate">
                            {row.zone} zone, ward <span className="tabular-nums">{row.ward_id}</span>
                          </div>
                        </div>
                      </div>
                    </td>
                    {row.days.map((cell, idx) => {
                      if (!cell) {
                        return <td key={idx} className="h-[68px] border-b border-river" />;
                      }
                      const color = CATEGORY_COLORS[cell.category] || CATEGORY_COLORS.Low;
                      return (
                        <td
                          key={idx}
                          className="h-[68px] border-b border-river p-1.5 transition-colors duration-150 group-hover:bg-raise/60"
                        >
                          <div
                            className="relative flex h-full w-full flex-col justify-center overflow-hidden rounded-[8px] px-3"
                            style={{
                              backgroundColor: hexA(color, cell.category === 'Extreme' ? 0.26 : 0.17),
                              boxShadow: `inset 3px 0 0 ${color}`,
                            }}
                          >
                            <span className="font-heading text-lg font-semibold leading-none tabular-nums text-ink">
                              {Math.round(cell.risk_score)}
                            </span>
                            <span className="mt-1 text-[11px] text-slate">{cell.category}</span>
                            <span
                              aria-hidden="true"
                              className="absolute bottom-0 left-0 h-[3px] rounded-r-full"
                              style={{
                                width: `${Math.min(100, cell.risk_score)}%`,
                                backgroundColor: color,
                              }}
                            />
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Ward trend */}
      {selectedWardId && (
        <section ref={detailRef} className="panel slide-down mt-6 p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-xs text-slate">Five-day trend</div>
              <h2 className="font-heading text-2xl font-semibold text-ink">
                {wardDetail?.ward_name || `Ward ${selectedWardId}`}
              </h2>
              {wardDetail?.zone && (
                <div className="mt-0.5 text-xs text-slate">
                  {wardDetail.zone} zone, ward <span className="tabular-nums">{selectedWardId}</span>
                </div>
              )}
            </div>
            <button type="button" onClick={() => setSelectedWardId(null)} className="btn btn-quiet">
              Hide trend
            </button>
          </div>

          {wardLoading && <Skeleton className="mt-5 h-52 w-full" />}
          {wardError && (
            <div className="mt-5 rounded-control border border-risk-extreme/50 bg-risk-extreme/10 p-3 text-xs text-ink" role="alert">
              {wardError}
            </div>
          )}

          {!wardLoading && !wardError && wardDetail && (
            <div className="mt-4">
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 16, right: 16, left: -16, bottom: 0 }}>
                    <defs>
                      <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={colors.ink} stopOpacity={0.28} />
                        <stop offset="100%" stopColor={colors.ink} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <XAxis
                      dataKey="shortDay"
                      tickLine={false}
                      axisLine={{ stroke: colors.river }}
                      tick={{ fill: colors.slate, fontSize: 12 }}
                    />
                    <YAxis
                      domain={[0, 100]}
                      ticks={[0, 25, 50, 75, 100]}
                      tickLine={false}
                      axisLine={false}
                      tick={{ fill: colors.slate, fontSize: 11 }}
                    />
                    {[25, 50, 75].map((y) => (
                      <ReferenceLine key={y} y={y} stroke={colors.river} strokeDasharray="3 4" />
                    ))}
                    <Tooltip content={<TrendTooltip />} cursor={{ stroke: colors.slate, strokeOpacity: 0.4 }} />
                    <Area
                      type="monotone"
                      dataKey="risk_score"
                      stroke={colors.ink}
                      strokeWidth={2}
                      fill="url(#trendFill)"
                      animationDuration={900}
                      dot={(props) => {
                        const { cx, cy, payload, index } = props;
                        if (cx == null || cy == null) return null;
                        return (
                          <circle
                            key={`dot-${index}`}
                            cx={cx}
                            cy={cy}
                            r={6}
                            fill={CATEGORY_COLORS[payload.category]}
                            stroke={colors.panel}
                            strokeWidth={2.5}
                          />
                        );
                      }}
                      activeDot={{ r: 8, strokeWidth: 0 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              {today && (
                <div className="mt-4 grid grid-cols-2 gap-3 border-t border-river pt-4 sm:grid-cols-4">
                  {[
                    ['Today feels like', `${fmt(today.utci_max)} °C`],
                    ['Today max temperature', `${fmt(today.tmax)} °C`],
                    ['WBGT', `${fmt(today.wbgt_max)} °C`],
                    [
                      'Excess deaths estimate',
                      `${today.excess_deaths_est?.low ?? '–'}–${today.excess_deaths_est?.high ?? '–'}`,
                    ],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <div className="text-xs text-slate">{label}</div>
                      <div className="mt-0.5 font-heading text-lg font-semibold tabular-nums text-ink">
                        {value}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {today && (
                <div className="mt-3 flex items-center gap-2 text-xs text-slate">
                  Today: <RiskBadge category={today.category} />
                  <span>Estimates are indicative only.</span>
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
