import React, { useEffect, useState } from 'react';
import { getSummary } from '../api/client';
import { formatDate } from '../lib/risk';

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

export default function StatusLine() {
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let isMounted = true;
    getSummary()
      .then((data) => {
        if (isMounted) {
          setSummary(data);
          setError(null);
        }
      })
      .catch((err) => {
        if (isMounted) {
          setError(err.message);
        }
      });

    return () => {
      isMounted = false;
    };
  }, []);

  if (error) {
    return (
      <div className="py-2.5 px-6 border-b border-river text-xs text-slate flex items-center justify-between">
        <span>Status unavailable: {error}</span>
      </div>
    );
  }

  if (!summary) {
    return (
      <div className="py-2.5 px-6 border-b border-river text-xs text-slate">
        <span>Loading forecast status...</span>
      </div>
    );
  }

  const timeStr = formatIssuedTime(summary.issued_at) || '6:00 am';
  const dayCounts = summary.day_counts || [];
  const startDay = dayCounts[0]?.date ? formatDate(dayCounts[0].date) : '';
  const endDay = dayCounts.length > 0 ? formatDate(dayCounts[dayCounts.length - 1].date) : '';
  const coversStr = startDay && endDay ? `, covers ${startDay} to ${endDay}` : '';

  return (
    <div className="py-2.5 px-6 border-b border-river text-xs text-ink flex items-center justify-between select-none">
      <div>
        <span>
          Forecast issued <span className="tabular-nums">{timeStr}</span>
          {coversStr && (
            <span>
              , covers <span className="tabular-nums">{startDay}</span> to{' '}
              <span className="tabular-nums">{endDay}</span>
            </span>
          )}
        </span>
      </div>
      {summary.data_status === 'stale' && (
        <span className="text-risk-high font-medium">
          Data may be out of date
        </span>
      )}
    </div>
  );
}

