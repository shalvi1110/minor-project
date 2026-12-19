import React, { useMemo, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { heatColor, hexA } from '../lib/risk';
import Logo from '../components/Logo';

const COLS = 12;
const ROWS = 8;

/** Decorative thermal field: smooth, deterministic, not real data. */
function useThermalTiles() {
  return useMemo(() => {
    const tiles = [];
    for (let y = 0; y < ROWS; y += 1) {
      for (let x = 0; x < COLS; x += 1) {
        const v =
          (Math.sin(x * 0.62 + 0.8) + Math.cos(y * 0.85 - 0.4) + Math.sin((x + y) * 0.35) + 3) / 6;
        tiles.push(heatColor(Math.max(0, Math.min(1, v * 1.15 - 0.05))));
      }
    }
    return tiles;
  }, []);
}

export default function LoginPage() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const tiles = useThermalTiles();

  const from = location.state?.from?.pathname || '/dashboard';

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await login(username.trim(), password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err.message || 'Could not sign in. Check your username and password.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid min-h-screen bg-paper text-ink lg:grid-cols-[1.1fr_1fr]">
      {/* Brand side */}
      <section className="hero relative hidden flex-col justify-between overflow-hidden border-r border-river p-12 lg:flex"
        style={{ '--glow': '226 61 85', '--glow2': '91 191 174' }}
      >
        <div className="flex items-center gap-3">
          <Logo size={38} />
          <span className="font-heading text-xl font-semibold">HeatWatch</span>
        </div>

        <div>
          <div
            className="mb-10 grid gap-1.5"
            style={{ gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))`, maxWidth: 520 }}
            aria-hidden="true"
          >
            {tiles.map((c, i) => (
              <span
                key={i}
                className="tile-in aspect-square rounded-[7px]"
                style={{
                  '--i': i,
                  backgroundColor: hexA(c, 0.9),
                  boxShadow: `0 0 12px ${hexA(c, 0.18)}`,
                }}
              />
            ))}
          </div>
          <h1 className="max-w-lg font-heading text-5xl font-semibold leading-[1.05] tracking-tight">
            Heat risk for every Ahmedabad ward, five days ahead.
          </h1>
          <p className="mt-5 max-w-md text-sm leading-relaxed text-slate">
            Ward-level forecasts, the reasons behind each score, and a reviewed
            path from forecast to advisory.
          </p>
        </div>

        <p className="text-xs text-slate">
          48 wards, refreshed every three hours.
        </p>
      </section>

      {/* Form side */}
      <section className="flex items-center justify-center p-6 sm:p-12">
        <div className="rise w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <Logo size={34} />
            <span className="font-heading text-lg font-semibold">HeatWatch Ahmedabad</span>
          </div>

          <h2 className="font-heading text-3xl font-semibold tracking-tight">Sign in</h2>
          <p className="mt-1.5 text-sm text-slate">
            Approvers can approve and send advisories. Viewers can read everything.
          </p>

          {error && (
            <div
              role="alert"
              className="slide-down mt-6 rounded-control border border-risk-extreme/50 bg-risk-extreme/10 p-3 text-xs text-ink"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label htmlFor="username" className="mb-1.5 block text-xs text-slate">
                Username
              </label>
              <input
                id="username"
                type="text"
                required
                autoFocus
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="field w-full"
                placeholder="viewer or approver"
              />
            </div>
            <div>
              <label htmlFor="password" className="mb-1.5 block text-xs text-slate">
                Password
              </label>
              <input
                id="password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="field w-full"
              />
            </div>
            <button type="submit" disabled={loading} className="btn btn-primary w-full">
              {loading ? 'Signing in...' : 'Sign in'}
            </button>
          </form>

          <div className="mt-6 border-t border-river pt-6">
            <button
              type="button"
              onClick={() => navigate('/dashboard', { replace: true })}
              className="text-xs text-slate transition-colors hover:text-ink"
            >
              Continue as viewer without signing in
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
