import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Sun, Moon } from 'lucide-react';
import { getSummary } from '../api/client';
import { formatDate } from '../lib/risk';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';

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

export default function StatusLine() {
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState(null);
  const { theme, toggle } = useTheme();
  const { isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    let mounted = true;
    getSummary()
      .then((data) => mounted && setSummary(data))
      .catch((err) => mounted && setError(err.message || 'unavailable'));
    return () => {
      mounted = false;
    };
  }, []);

  const dayCounts = summary?.day_counts || [];
  const start = dayCounts[0]?.date ? formatDate(dayCounts[0].date) : '';
  const end = dayCounts.length ? formatDate(dayCounts[dayCounts.length - 1].date) : '';
  const stale = summary?.data_status === 'stale';

  return (
    <header className="relative z-20 flex h-12 shrink-0 items-center justify-between gap-4 border-b border-river bg-paper/80 px-5 text-xs backdrop-blur-xl md:px-8">
      <div className="flex min-w-0 items-center gap-3 text-ink">
        {error ? (
          <span className="truncate text-slate">Status unavailable: {error}</span>
        ) : !summary ? (
          <span className="text-slate">Loading forecast status...</span>
        ) : (
          <>
            <span
              className="live-dot shrink-0"
              style={stale ? { background: '#F28A3A', animation: 'none' } : undefined}
              aria-hidden="true"
            />
            <span className="truncate">
              Forecast issued{' '}
              <span className="tabular-nums">
                {formatIssuedTime(summary.issued_at) || '6:00 am'}
              </span>
              {start && end && (
                <span className="hidden sm:inline text-slate">
                  , covers <span className="tabular-nums text-ink">{start}</span> to{' '}
                  <span className="tabular-nums text-ink">{end}</span>
                </span>
              )}
            </span>
          </>
        )}
        {stale && (
          <span className="slide-down shrink-0 rounded-full border border-risk-high/50 bg-risk-high/10 px-2.5 py-0.5 font-medium text-risk-high">
            Data may be out of date
          </span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <span className="md:hidden">
          {isAuthenticated ? (
            <button
              type="button"
              className="btn btn-quiet !text-xs"
              onClick={() => {
                logout();
                navigate('/login');
              }}
            >
              Sign out
            </button>
          ) : (
            <Link to="/login" className="btn btn-quiet !text-xs">
              Sign in
            </Link>
          )}
        </span>
        <button
          type="button"
          onClick={toggle}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          className="btn btn-quiet !p-2"
        >
          {theme === 'dark' ? (
            <Sun size={17} strokeWidth={1.75} />
          ) : (
            <Moon size={17} strokeWidth={1.75} />
          )}
        </button>
      </div>
    </header>
  );
}
