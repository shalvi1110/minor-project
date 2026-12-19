import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUp, ArrowDown, ChevronRight } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
} from 'recharts';
import { getSummary } from '../api/client';
import { loadForecastGrid, peekForecastGrid } from '../lib/forecastCache';
import {
  formatDate,
  formatShortDay,
  CATEGORY_COLORS,
  CATEGORY_ORDER,
  fmt,
} from '../lib/risk';
import { useTheme } from '../context/ThemeContext';
import AnimatedNumber from '../components/AnimatedNumber';
import HeatMosaic from '../components/HeatMosaic';
import RiskGauge from '../components/RiskGauge';
import RiskBadge from '../components/RiskBadge';
import SlidingTabs from '../components/SlidingTabs';
import Skeleton from '../components/Skeleton';

function formatIssuedTime(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  let hours = d.getHours();
  const minutes = d.getMinutes().toString().padStart(2, '0');
  const ampm = hours >= 12 ? 'pm' : 'am';
  hours = hours % 12 || 12;
  return `${hours}:${minutes} ${ampm}`;
}

function glowFor(counts) {
  if (!counts) return '91 191 174';
  if (counts.Extreme > 0) return '226 61 85';
  if (counts.High > 0) return '242 138 58';
  if (counts.Moderate > 0) return '244 200 78';
  return '91 191 174';
}

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload || !payload.length) return null;
  const rows = [...payload].reverse();
  return (
    <div className="rounded-control border border-river bg-panel px-3 py-2 text-xs shadow-xl">
      <div className="mb-1.5 font-medium text-ink">{label}</div>
      {rows.map((p) => (
        <div key={p.dataKey} className="flex items-center justify-between gap-6 py-0.5">
          <span className="flex items-center gap-2 text-slate">
            <span
              className="inline-block h-2 w-2 rounded-full"
              style={{ backgroundColor: p.color }}
            />
            {p.dataKey}
          </span>
          <span className="tabular-nums text-ink">{p.value}</span>
        </div>
      ))}
    </div>
  );
}

function SortHeader({ label, column, sortColumn, sortDirection, onSort, align = 'left' }) {
  const active = sortColumn === column;
  return (
    <th
      scope="col"
      aria-sort={active ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={`px-4 py-3 font-normal ${align === 'right' ? 'text-right' : 'text-left'}`}
    >
      <button
        type="button"
        onClick={() => onSort(column)}
        className={`inline-flex items-center gap-1 text-xs transition-colors hover:text-ink ${
          active ? 'text-ink' : 'text-slate'
        }`}
      >
        {label}
        {active &&
          (sortDirection === 'asc' ? (
            <ArrowUp size={13} strokeWidth={1.75} />
          ) : (
            <ArrowDown size={13} strokeWidth={1.75} />
          ))}
      </button>
    </th>
  );
}

export default function DashboardPage() {
  const [summary, setSummary] = useState(null);
  const [grid, setGrid] = useState(peekForecastGrid());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [day, setDay] = useState(0);
  const [sortColumn, setSortColumn] = useState('rank');
  const [sortDirection, setSortDirection] = useState('asc');

  const navigate = useNavigate();
  const { colors } = useTheme();

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    getSummary()
      .then((data) => {
        if (!mounted) return;
        setSummary(data);
        setLoading(false);
      })
      .catch((err) => {
        if (!mounted) return;
        setError(err.message || 'Could not load summary data.');
        setLoading(false);
      });
    // The mosaic is a bonus: if it fails the rest of the page still works.
    loadForecastGrid()
      .then((g) => mounted && setGrid(g))
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  const dayCounts = summary?.day_counts || [];

  const chartData = useMemo(
    () =>
      dayCounts.map((d) => ({
        label: formatShortDay(d.date),
        Low: d.Low || 0,
        Moderate: d.Moderate || 0,
        High: d.High || 0,
        Extreme: d.Extreme || 0,
      })),
    [dayCounts],
  );

  const sortedWards = useMemo(() => {
    const initial = (summary?.top_wards || []).map((w, i) => ({ ...w, initialRank: i + 1 }));
    const pick = {
      rank: (w) => w.initialRank,
      ward: (w) => w.ward_name.toLowerCase(),
      zone: (w) => w.zone.toLowerCase(),
      score: (w) => w.risk_score,
      category: (w) => CATEGORY_ORDER.indexOf(w.category),
      utci: (w) => w.utci_max,
      tmax: (w) => w.tmax,
    }[sortColumn];
    if (!pick) return initial;
    return initial.sort((a, b) => {
      const A = pick(a);
      const B = pick(b);
      if (A < B) return sortDirection === 'asc' ? -1 : 1;
      if (A > B) return sortDirection === 'asc' ? 1 : -1;
      return 0;
    });
  }, [summary, sortColumn, sortDirection]);

  const handleSort = (column) => {
    if (sortColumn === column) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortColumn(column);
      setSortDirection('asc');
    }
  };

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true">
        <Skeleton className="h-[420px] w-full !rounded-panel" />
        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <Skeleton className="h-72 !rounded-panel" />
          <Skeleton className="h-72 !rounded-panel" />
        </div>
        <Skeleton className="h-96 w-full !rounded-panel" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="panel p-6 text-sm text-ink" role="alert">
        <div className="font-medium">The dashboard could not load.</div>
        <div className="mt-1 text-slate">{error}</div>
      </div>
    );
  }

  if (!summary || dayCounts.length === 0) {
    return (
      <div className="panel p-6 text-sm text-slate">
        No forecast data is available yet. Check back after the next scheduled update.
      </div>
    );
  }

  const selected = dayCounts[Math.min(day, dayCounts.length - 1)];
  const highExtreme = (selected.High || 0) + (selected.Extreme || 0);
  const totalWards = CATEGORY_ORDER.reduce((n, c) => n + (selected[c] || 0), 0) || 48;
  const dayLabel = day === 0 ? 'today' : `on ${formatDate(selected.date)}`;

  const peak = dayCounts.reduce(
    (best, d) =>
      (d.High || 0) + (d.Extreme || 0) > (best.High || 0) + (best.Extreme || 0) ? d : best,
    dayCounts[0],
  );
  const peakCount = (peak.High || 0) + (peak.Extreme || 0);
  const topWard = (summary.top_wards || [])[0];

  const dayTabs = dayCounts.map((d, i) => ({
    value: i,
    label: i === 0 ? 'Today' : formatShortDay(d.date),
  }));

  return (
    <div className="space-y-6">
      {/* Hero: the count, the days, and every ward at once */}
      <section
        className="panel hero rise p-6 md:p-9"
        style={{ '--glow': glowFor(selected), '--glow2': '91 191 174', '--i': 0 }}
      >
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div>
            <h1 className="flex flex-wrap items-end gap-x-5 gap-y-2">
              <AnimatedNumber
                value={highExtreme}
                animateOnMount
                duration={1100}
                className="font-heading text-[88px] font-bold leading-[0.82] tracking-[-0.04em] text-ink md:text-[132px]"
              />
              <span className="pb-1 font-heading text-xl font-medium leading-tight text-ink md:pb-3 md:text-2xl">
                wards at High or Extreme
                <span className="block text-slate">{dayLabel}</span>
              </span>
            </h1>
            <p className="mt-5 text-sm text-slate">
              Forecast issued{' '}
              <span className="tabular-nums text-ink">
                {formatIssuedTime(summary.issued_at) || '6:00 am'}
              </span>
              , data status {summary.data_status}.
            </p>
          </div>

          <div className="max-w-full overflow-x-auto">
            <SlidingTabs
              tabs={dayTabs}
              value={day}
              onChange={setDay}
              ariaLabel="Forecast day"
            />
          </div>
        </div>

        <div className="mt-9 grid gap-9 lg:grid-cols-[1fr_250px]">
          <div>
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

          <div className="space-y-3.5 self-start">
            {[...CATEGORY_ORDER].reverse().map((cat) => {
              const n = selected[cat] || 0;
              return (
                <div key={cat}>
                  <div className="mb-1.5 flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2 text-ink">
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: CATEGORY_COLORS[cat] }}
                      />
                      {cat}
                    </span>
                    <AnimatedNumber value={n} className="font-medium text-ink" />
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-river/60">
                    <div
                      className="h-full rounded-full transition-[width] duration-700 ease-emphasized"
                      style={{
                        width: `${(n / totalWards) * 100}%`,
                        backgroundColor: CATEGORY_COLORS[cat],
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Outlook + spotlight */}
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <section className="panel rise p-6" style={{ '--i': 1 }}>
          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="font-heading text-lg font-semibold text-ink">Five-day outlook</h2>
              <p className="mt-0.5 text-xs text-slate">Wards in each risk level, by day.</p>
            </div>
            <p className="text-xs text-slate">
              Peak: <span className="text-ink">{formatDate(peak.date)}</span> with{' '}
              <span className="tabular-nums text-ink">{peakCount}</span> wards at High or Extreme
            </p>
          </div>
          <div className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate">
            {CATEGORY_ORDER.map((c) => (
              <span key={c} className="flex items-center gap-1.5">
                <span
                  className="inline-block h-2 w-2 rounded-full"
                  style={{ backgroundColor: CATEGORY_COLORS[c] }}
                />
                {c}
              </span>
            ))}
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 6, right: 4, left: 4, bottom: 0 }} barCategoryGap="26%">
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={{ stroke: colors.river }}
                  tick={{ fill: colors.slate, fontSize: 12 }}
                />
                <YAxis hide domain={[0, 'dataMax']} />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: colors.river, fillOpacity: 0.35 }} />
                <Bar dataKey="Low" stackId="a" fill={CATEGORY_COLORS.Low} animationDuration={900} />
                <Bar dataKey="Moderate" stackId="a" fill={CATEGORY_COLORS.Moderate} animationDuration={900} />
                <Bar dataKey="High" stackId="a" fill={CATEGORY_COLORS.High} animationDuration={900} />
                <Bar
                  dataKey="Extreme"
                  stackId="a"
                  fill={CATEGORY_COLORS.Extreme}
                  radius={[6, 6, 0, 0]}
                  animationDuration={900}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        {topWard && (
          <section className="panel rise flex flex-col items-center p-6 text-center" style={{ '--i': 2 }}>
            <h2 className="self-start font-heading text-lg font-semibold text-ink">
              Highest score today
            </h2>
            <div className="my-4">
              <RiskGauge score={topWard.risk_score} category={topWard.category} size={176} />
            </div>
            <div className="font-heading text-xl font-semibold text-ink">{topWard.ward_name}</div>
            <div className="mt-0.5 text-xs text-slate">{topWard.zone} zone</div>
            <div className="mt-3 flex items-center gap-3 text-xs text-slate">
              <span>
                Feels like <span className="tabular-nums text-ink">{fmt(topWard.utci_max)} °C</span>
              </span>
              <span>
                Max <span className="tabular-nums text-ink">{fmt(topWard.tmax)} °C</span>
              </span>
            </div>
            <button
              type="button"
              onClick={() => navigate(`/map?ward=${encodeURIComponent(topWard.ward_id)}`)}
              className="btn btn-secondary mt-5 w-full"
            >
              Open on map
              <ChevronRight size={15} strokeWidth={1.75} />
            </button>
          </section>
        )}
      </div>

      {/* Top wards */}
      <section className="panel rise overflow-hidden" style={{ '--i': 3 }}>
        <div className="flex items-baseline justify-between px-6 pt-6 pb-4">
          <h2 className="font-heading text-lg font-semibold text-ink">Top 10 wards today</h2>
          <span className="text-xs text-slate">Select a row to open the ward on the map</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] border-collapse text-left">
            <thead>
              <tr className="border-y border-river bg-raise/60">
                <SortHeader label="Rank" column="rank" {...{ sortColumn, sortDirection }} onSort={handleSort} />
                <SortHeader label="Ward" column="ward" {...{ sortColumn, sortDirection }} onSort={handleSort} />
                <SortHeader label="Zone" column="zone" {...{ sortColumn, sortDirection }} onSort={handleSort} />
                <SortHeader label="Score" column="score" {...{ sortColumn, sortDirection }} onSort={handleSort} />
                <SortHeader label="Level" column="category" {...{ sortColumn, sortDirection }} onSort={handleSort} />
                <SortHeader label="Feels like (UTCI)" column="utci" align="right" {...{ sortColumn, sortDirection }} onSort={handleSort} />
                <SortHeader label="Max temp" column="tmax" align="right" {...{ sortColumn, sortDirection }} onSort={handleSort} />
              </tr>
            </thead>
            <tbody>
              {sortedWards.map((w) => (
                <tr
                  key={w.ward_id}
                  onClick={() => navigate(`/map?ward=${encodeURIComponent(w.ward_id)}`)}
                  className="cursor-pointer border-b border-river/70 text-sm text-ink transition-colors duration-150 last:border-b-0 hover:bg-raise"
                >
                  <td className="px-4 py-3 tabular-nums text-slate">{w.initialRank}</td>
                  <td className="px-4 py-3 font-medium">{w.ward_name}</td>
                  <td className="px-4 py-3 text-slate">{w.zone}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <span className="w-8 tabular-nums font-medium">{Math.round(w.risk_score)}</span>
                      <div className="h-1.5 w-24 overflow-hidden rounded-full bg-river/60">
                        <div
                          className="grow-x h-full rounded-full"
                          style={{
                            '--i': w.initialRank,
                            width: `${Math.min(100, w.risk_score)}%`,
                            backgroundColor: CATEGORY_COLORS[w.category] || CATEGORY_COLORS.Low,
                          }}
                        />
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <RiskBadge category={w.category} />
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{fmt(w.utci_max)} °C</td>
                  <td className="px-4 py-3 text-right tabular-nums">{fmt(w.tmax)} °C</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
