import React, { useEffect, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  ReferenceLine,
  Cell,
  LabelList,
} from 'recharts';
import { getRiskMap, getWard } from '../api/client';
import {
  formatDate,
  formatShortDay,
  CATEGORY_COLORS,
  CATEGORY_ORDER,
  WARD_ZONES,
} from '../lib/risk';

// In-memory module cache for the 5 parallel requests
let cachedGridData = null;
const wardDetailCache = {};

export default function ForecastPage() {
  const [data, setData] = useState(cachedGridData);
  const [loading, setLoading] = useState(!cachedGridData);
  const [error, setError] = useState(null);

  // Filters & Sorting
  const [search, setSearch] = useState('');
  const [minLevel, setMinLevel] = useState('All');
  const [sortBy, setSortBy] = useState('ward');

  // Selected ward for below-grid chart
  const [selectedWardId, setSelectedWardId] = useState(null);
  const [wardDetail, setWardDetail] = useState(null);
  const [wardLoading, setWardLoading] = useState(false);
  const [wardError, setWardError] = useState(null);

  useEffect(() => {
    if (cachedGridData) {
      setData(cachedGridData);
      setLoading(false);
      return;
    }

    let isMounted = true;
    setLoading(true);
    setError(null);

    Promise.all([0, 1, 2, 3, 4].map((day) => getRiskMap(day)))
      .then((results) => {
        if (!isMounted) return;

        const dates = results.map((r) => r.date);
        const wardsMap = {};

        results.forEach((r, dayIdx) => {
          (r.features || []).forEach((f) => {
            const props = f.properties || {};
            const wid = props.ward_id;
            if (!wid) return;

            if (!wardsMap[wid]) {
              wardsMap[wid] = {
                ward_id: wid,
                ward_name: props.ward_name || `Ward ${wid}`,
                zone: WARD_ZONES[wid] || 'Unknown',
                days: [],
              };
            }

            wardsMap[wid].days[dayIdx] = {
              day: r.day,
              date: r.date,
              risk_score: props.risk_score || 0,
              category: props.category || 'Low',
              utci_max: props.utci_max || 0,
              tmax: props.tmax || 0,
            };
          });
        });

        const rows = Object.values(wardsMap);
        const gridData = { dates, rows };
        cachedGridData = gridData;

        setData(gridData);
        setLoading(false);
      })
      .catch((err) => {
        if (isMounted) {
          setError(err.message || 'Could not load forecast data.');
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  // Fetch detail when selectedWardId changes
  useEffect(() => {
    if (!selectedWardId) {
      setWardDetail(null);
      return;
    }

    if (wardDetailCache[selectedWardId]) {
      setWardDetail(wardDetailCache[selectedWardId]);
      return;
    }

    let isMounted = true;
    setWardLoading(true);
    setWardError(null);

    getWard(selectedWardId)
      .then((detail) => {
        if (!isMounted) return;
        wardDetailCache[selectedWardId] = detail;
        setWardDetail(detail);
        setWardLoading(false);
      })
      .catch((err) => {
        if (!isMounted) return;
        setWardError(err.message || 'Could not load ward detail.');
        setWardLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [selectedWardId]);

  if (loading) {
    return (
      <div className="py-8 text-xs text-slate">
        Loading 5-day forecast grid...
      </div>
    );
  }

  if (error) {
    return (
      <div className="py-8 text-xs text-risk-extreme">
        {error}
      </div>
    );
  }

  if (!data || !data.rows || data.rows.length === 0) {
    return (
      <div className="py-8 text-xs text-slate">
        No forecast data available.
      </div>
    );
  }

  // Filter rows
  const filteredRows = data.rows.filter((row) => {
    // 1. Search text filter
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const matchName = row.ward_name.toLowerCase().includes(q);
      const matchId = row.ward_id.toLowerCase().includes(q);
      const matchZone = row.zone.toLowerCase().includes(q);
      if (!matchName && !matchId && !matchZone) return false;
    }

    // 2. Minimum level filter
    if (minLevel !== 'All') {
      const minIndex = CATEGORY_ORDER.indexOf(minLevel);
      const hasMinLevel = row.days.some((d) => {
        if (!d) return false;
        const catIndex = CATEGORY_ORDER.indexOf(d.category);
        return catIndex >= minIndex;
      });
      if (!hasMinLevel) return false;
    }

    return true;
  });

  // Sort rows
  const sortedRows = [...filteredRows].sort((a, b) => {
    if (sortBy === 'ward') {
      return a.ward_name.localeCompare(b.ward_name);
    }
    if (sortBy === 'score') {
      const scoreA = a.days[0]?.risk_score || 0;
      const scoreB = b.days[0]?.risk_score || 0;
      return scoreB - scoreA;
    }
    return 0;
  });

  // Chart data for selected ward
  const chartData = (wardDetail?.forecast || []).map((f, idx) => ({
    lead_days: f.lead_days !== undefined ? f.lead_days : idx,
    date: f.date,
    shortDay: formatShortDay(f.date),
    risk_score: Math.round(f.risk_score),
    category: f.category,
  }));

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div>
        <h1 className="font-heading text-2xl font-bold text-ink">Forecast</h1>
        <p className="text-xs text-slate mt-0.5">
          5-day ward-level risk categories and scores across Ahmedabad.
        </p>
      </div>

      {/* Filter Row */}
      <div className="flex flex-wrap items-center gap-3">
        <input
          type="text"
          placeholder="Search by ward name..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="px-3 py-1.5 bg-paper border border-river rounded-control text-xs text-ink placeholder:text-slate w-64"
        />

        <select
          value={minLevel}
          onChange={(e) => setMinLevel(e.target.value)}
          className="px-3 py-1.5 bg-paper border border-river rounded-control text-xs text-ink cursor-pointer"
        >
          <option value="All">Minimum level: All</option>
          <option value="Low">Minimum level: Low</option>
          <option value="Moderate">Minimum level: Moderate</option>
          <option value="High">Minimum level: High</option>
          <option value="Extreme">Minimum level: Extreme</option>
        </select>

        <select
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
          className="px-3 py-1.5 bg-paper border border-river rounded-control text-xs text-ink cursor-pointer"
        >
          <option value="ward">Sort: Ward name</option>
          <option value="score">Sort: Day 0 score</option>
        </select>

        <span className="text-xs text-slate ml-auto">
          <span className="tabular-nums">{sortedRows.length}</span> of{' '}
          <span className="tabular-nums">{data.rows.length}</span> wards
        </span>
      </div>

      {/* Ward by Day Grid (48 rows x 5 columns) with sticky header and sticky first column */}
      <div className="border border-river bg-paper overflow-auto max-h-[580px]">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className="sticky top-0 left-0 z-30 bg-paper p-3 text-left font-normal text-xs text-slate border-b border-r border-river min-w-[200px]">
                Ward and zone
              </th>
              {data.dates.map((dateStr, idx) => (
                <th
                  key={idx}
                  className="sticky top-0 z-20 bg-paper p-3 text-left font-normal text-xs text-slate border-b border-r border-river min-w-[130px] last:border-r-0"
                >
                  <span className="tabular-nums">{formatDate(dateStr)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sortedRows.length === 0 ? (
              <tr>
                <td
                  colSpan={data.dates.length + 1}
                  className="p-8 text-left text-xs text-slate"
                >
                  No wards match the current filter criteria.
                </td>
              </tr>
            ) : (
              sortedRows.map((row) => {
                const isSelected = selectedWardId === row.ward_id;
                return (
                  <tr
                    key={row.ward_id}
                    onClick={() => setSelectedWardId(row.ward_id)}
                    className={`cursor-pointer transition-none ${
                      isSelected ? 'ring-2 ring-ink ring-inset' : ''
                    }`}
                  >
                    {/* Sticky first column: Ward name and Zone */}
                    <td className="sticky left-0 z-10 bg-paper p-3 border-b border-r border-river min-w-[200px] text-left">
                      <div className="font-medium text-sm text-ink">
                        {row.ward_name}
                      </div>
                      <div className="text-xs text-slate mt-0.5">
                        {row.zone} zone, ward{' '}
                        <span className="tabular-nums">{row.ward_id}</span>
                      </div>
                    </td>

                    {/* 5 columns: Square cells with flat category fill */}
                    {row.days.map((cell, idx) => {
                      if (!cell) {
                        return (
                          <td
                            key={idx}
                            className="p-0 border-b border-r border-river h-16 min-w-[130px] bg-paper last:border-r-0"
                          />
                        );
                      }

                      const isDark =
                        cell.category === 'High' || cell.category === 'Extreme';
                      const textColor = isDark ? 'text-paper' : 'text-ink';
                      const bgColor =
                        CATEGORY_COLORS[cell.category] || '#BFD8D2';

                      return (
                        <td
                          key={idx}
                          style={{ backgroundColor: bgColor }}
                          className="p-0 border-b border-r border-river h-16 min-w-[130px] last:border-r-0"
                        >
                          <div
                            className={`flex flex-col items-center justify-center h-full w-full p-2 select-none ${textColor}`}
                          >
                            <span className="font-heading font-semibold text-base tabular-nums leading-tight">
                              {Math.round(cell.risk_score)}
                            </span>
                            <span className="text-[11px] leading-tight mt-0.5 opacity-90">
                              {cell.category}
                            </span>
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

      {/* Selected Ward Detail Chart (Below the grid) */}
      {selectedWardId && (
        <div className="border border-river p-6 space-y-4">
          <div className="flex items-start justify-between">
            <div>
              <span className="text-xs text-slate block">
                Ward detail for 5-day horizon
              </span>
              <h2 className="font-heading text-lg font-bold text-ink">
                {wardDetail?.ward_name || `Ward ${selectedWardId}`}
              </h2>
              {wardDetail?.zone && (
                <div className="text-xs text-slate mt-0.5">
                  {wardDetail.zone} zone, ward{' '}
                  <span className="tabular-nums">{selectedWardId}</span>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSelectedWardId(null)}
              className="text-xs text-slate hover:text-ink hover:underline"
            >
              Hide chart
            </button>
          </div>

          {wardLoading && (
            <div className="py-4 text-xs text-slate">
              Loading ward forecast chart...
            </div>
          )}

          {wardError && (
            <div className="py-4 text-xs text-risk-extreme">
              {wardError}
            </div>
          )}

          {!wardLoading && !wardError && wardDetail && (
            <div className="space-y-4">
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={chartData}
                    margin={{ top: 20, right: 10, left: -24, bottom: 0 }}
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
                    <Bar dataKey="risk_score">
                      <LabelList
                        dataKey="risk_score"
                        position="top"
                        fill="#22303A"
                        fontSize={11}
                        className="tabular-nums"
                      />
                      {chartData.map((entry, index) => (
                        <Cell
                          key={`cell-${index}`}
                          fill={CATEGORY_COLORS[entry.category] || '#BFD8D2'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Quick summary metrics */}
              {wardDetail.forecast?.[0] && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-3 border-t border-river text-xs">
                  <div>
                    <span className="text-slate block">Today feels-like</span>
                    <span className="text-ink font-medium tabular-nums">
                      {wardDetail.forecast[0].utci_max.toFixed(1)} °C
                    </span>
                  </div>
                  <div>
                    <span className="text-slate block">Today max temp</span>
                    <span className="text-ink font-medium tabular-nums">
                      {wardDetail.forecast[0].tmax.toFixed(1)} °C
                    </span>
                  </div>
                  <div>
                    <span className="text-slate block">WBGT</span>
                    <span className="text-ink font-medium tabular-nums">
                      {wardDetail.forecast[0].wbgt_max.toFixed(1)} °C
                    </span>
                  </div>
                  <div>
                    <span className="text-slate block">Excess deaths est.</span>
                    <span className="text-ink font-medium tabular-nums">
                      {wardDetail.forecast[0].excess_deaths_est?.low}–
                      {wardDetail.forecast[0].excess_deaths_est?.high}{' '}
                      <span className="text-slate font-normal">(indicative)</span>
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

