import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUp, ArrowDown } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  LabelList,
} from 'recharts';
import { getSummary } from '../api/client';
import { formatDate, CATEGORY_COLORS, CATEGORY_ORDER } from '../lib/risk';

function formatIssuedTime(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (isNaN(d.getTime())) return '';
  let hours = d.getHours();
  const minutes = d.getMinutes().toString().padStart(2, '0');
  const ampm = hours >= 12 ? 'pm' : 'am';
  hours = hours % 12;
  hours = hours ? hours : 12;
  return `${hours}:${minutes} ${ampm}`;
}

export default function DashboardPage() {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [sortColumn, setSortColumn] = useState('rank');
  const [sortDirection, setSortDirection] = useState('asc');

  const navigate = useNavigate();

  useEffect(() => {
    let isMounted = true;
    setLoading(true);
    setError(null);

    getSummary()
      .then((data) => {
        if (isMounted) {
          setSummary(data);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (isMounted) {
          setError(err.message || 'Could not load summary data.');
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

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
      <div className="py-8 text-xs text-slate">
        Loading dashboard data...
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

  if (!summary || !summary.day_counts || summary.day_counts.length === 0) {
    return (
      <div className="py-8 text-xs text-slate">
        No forecast data currently available.
      </div>
    );
  }

  // 1. Headline calculation
  const todayCounts = summary.day_counts[0];
  const highExtremeToday =
    (todayCounts?.High || 0) + (todayCounts?.Extreme || 0);
  const issueTime = formatIssuedTime(summary.issued_at) || '6:00 am';

  // 3. Chart data for High + Extreme counts across the 5 days
  const chartData = summary.day_counts.map((day) => ({
    date: day.date,
    label: formatDate(day.date),
    total: (day.High || 0) + (day.Extreme || 0),
  }));

  // 4. Sortable top wards
  const initialWards = (summary.top_wards || []).map((w, index) => ({
    ...w,
    initialRank: index + 1,
  }));

  const sortedWards = [...initialWards].sort((a, b) => {
    let valA;
    let valB;
    switch (sortColumn) {
      case 'rank':
        valA = a.initialRank;
        valB = b.initialRank;
        break;
      case 'ward':
        valA = a.ward_name.toLowerCase();
        valB = b.ward_name.toLowerCase();
        break;
      case 'zone':
        valA = a.zone.toLowerCase();
        valB = b.zone.toLowerCase();
        break;
      case 'score':
        valA = a.risk_score;
        valB = b.risk_score;
        break;
      case 'category':
        valA = CATEGORY_ORDER.indexOf(a.category);
        valB = CATEGORY_ORDER.indexOf(b.category);
        break;
      case 'utci':
        valA = a.utci_max;
        valB = b.utci_max;
        break;
      case 'tmax':
        valA = a.tmax;
        valB = b.tmax;
        break;
      default:
        return 0;
    }

    if (valA < valB) return sortDirection === 'asc' ? -1 : 1;
    if (valA > valB) return sortDirection === 'asc' ? 1 : -1;
    return 0;
  });

  const renderSortIcon = (column) => {
    if (sortColumn !== column) return null;
    return sortDirection === 'asc' ? (
      <ArrowUp size={14} strokeWidth={1.75} className="inline ml-1 shrink-0" />
    ) : (
      <ArrowDown size={14} strokeWidth={1.75} className="inline ml-1 shrink-0" />
    );
  };

  return (
    <div className="space-y-10 max-w-5xl">
      {/* 1. Large Sentence in Bricolage Grotesque */}
      <div>
        <h1 className="font-heading text-3xl font-bold text-ink">
          <span className="tabular-nums">{highExtremeToday}</span> wards at High or Extreme today
        </h1>
        <div className="text-sm text-slate mt-1">
          Forecast issued <span className="tabular-nums">{issueTime}</span>, data status: {summary.data_status}
        </div>
      </div>

      {/* 2 & 3. 5-Day Ruled Table and Recharts Chart */}
      <div className="space-y-4">
        <h2 className="font-heading text-base font-semibold text-ink">
          Five-day outlook
        </h2>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
          {/* 2. Ruled table of the five days */}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-river text-xs text-slate">
                  <th className="py-2.5 font-normal">Date</th>
                  <th className="py-2.5 font-normal text-right">Low</th>
                  <th className="py-2.5 font-normal text-right">Moderate</th>
                  <th className="py-2.5 font-normal text-right">High</th>
                  <th className="py-2.5 font-normal text-right">Extreme</th>
                </tr>
              </thead>
              <tbody>
                {summary.day_counts.map((day) => (
                  <tr
                    key={day.date}
                    className="border-b border-river text-sm text-ink"
                  >
                    <td className="py-2.5">{formatDate(day.date)}</td>
                    <td className="py-2.5 text-right tabular-nums">
                      {day.Low}
                    </td>
                    <td className="py-2.5 text-right tabular-nums">
                      {day.Moderate}
                    </td>
                    <td className="py-2.5 text-right tabular-nums text-risk-high font-medium">
                      {day.High}
                    </td>
                    <td className="py-2.5 text-right tabular-nums text-risk-extreme font-medium">
                      {day.Extreme}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* 3. Small Recharts bar chart of High + Extreme counts */}
          <div>
            <div className="text-xs text-slate mb-1">
              Wards at High or Extreme by day
            </div>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  margin={{ top: 20, right: 10, left: 10, bottom: 0 }}
                >
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={{ stroke: '#C9D6DB' }}
                    tick={{ fill: '#5E7079', fontSize: 11 }}
                  />
                  <YAxis hide domain={[0, 'dataMax + 6']} />
                  <Bar dataKey="total" fill="#22303A">
                    <LabelList
                      dataKey="total"
                      position="top"
                      fill="#22303A"
                      fontSize={11}
                      className="tabular-nums"
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>

      {/* 4. Sortable table of the top 10 wards today */}
      <div className="space-y-3">
        <h2 className="font-heading text-base font-semibold text-ink">
          Top 10 wards today
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-river text-xs text-slate select-none">
                <th
                  onClick={() => handleSort('rank')}
                  className="py-2.5 font-normal cursor-pointer hover:text-ink w-14"
                >
                  Rank {renderSortIcon('rank')}
                </th>
                <th
                  onClick={() => handleSort('ward')}
                  className="py-2.5 font-normal cursor-pointer hover:text-ink"
                >
                  Ward {renderSortIcon('ward')}
                </th>
                <th
                  onClick={() => handleSort('zone')}
                  className="py-2.5 font-normal cursor-pointer hover:text-ink"
                >
                  Zone {renderSortIcon('zone')}
                </th>
                <th
                  onClick={() => handleSort('score')}
                  className="py-2.5 font-normal cursor-pointer hover:text-ink text-right"
                >
                  Score {renderSortIcon('score')}
                </th>
                <th
                  onClick={() => handleSort('category')}
                  className="py-2.5 font-normal cursor-pointer hover:text-ink"
                >
                  Level {renderSortIcon('category')}
                </th>
                <th
                  onClick={() => handleSort('utci')}
                  className="py-2.5 font-normal cursor-pointer hover:text-ink text-right"
                >
                  Feels-like (UTCI) {renderSortIcon('utci')}
                </th>
                <th
                  onClick={() => handleSort('tmax')}
                  className="py-2.5 font-normal cursor-pointer hover:text-ink text-right"
                >
                  Max temp {renderSortIcon('tmax')}
                </th>
              </tr>
            </thead>
            <tbody>
              {sortedWards.map((w) => (
                <tr
                  key={w.ward_id}
                  onClick={() =>
                    navigate(`/map?ward=${encodeURIComponent(w.ward_id)}`)
                  }
                  className="border-b border-river text-sm text-ink cursor-pointer hover:bg-river/20 transition-none"
                >
                  <td className="py-2.5 tabular-nums text-slate">
                    {w.initialRank}
                  </td>
                  <td className="py-2.5 font-medium">{w.ward_name}</td>
                  <td className="py-2.5 text-slate">{w.zone}</td>
                  <td className="py-2.5 text-right tabular-nums font-medium">
                    {Math.round(w.risk_score)}
                  </td>
                  <td className="py-2.5">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="inline-block w-2.5 h-2.5 shrink-0"
                        style={{
                          backgroundColor:
                            CATEGORY_COLORS[w.category] || '#BFD8D2',
                        }}
                      />
                      <span>{w.category}</span>
                    </div>
                  </td>
                  <td className="py-2.5 text-right tabular-nums">
                    {w.utci_max.toFixed(1)} °C
                  </td>
                  <td className="py-2.5 text-right tabular-nums">
                    {w.tmax.toFixed(1)} °C
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

