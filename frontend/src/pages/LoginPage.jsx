import React, { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function LoginPage() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const from = location.state?.from?.pathname || '/';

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

  const handleContinueAsViewer = () => {
    navigate('/', { replace: true });
  };

  return (
    <div className="min-h-screen bg-paper text-ink p-8 sm:p-16 flex flex-col justify-start items-start">
      <div className="w-full max-w-sm">
        <div className="mb-8">
          <span className="text-xs text-slate block mb-1">HeatWatch Ahmedabad</span>
          <h1 className="font-heading text-2xl font-semibold text-ink">Sign in</h1>
        </div>

        {error && (
          <div className="mb-6 p-3 border border-river text-xs text-risk-extreme bg-paper">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="username"
              className="block text-xs text-slate mb-1"
            >
              Username
            </label>
            <input
              id="username"
              type="text"
              required
              autoFocus
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full px-3 py-2 bg-paper border border-river rounded-control text-ink text-sm"
              placeholder="viewer or approver"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="block text-xs text-slate mb-1"
            >
              Password
            </label>
            <input
              id="password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 bg-paper border border-river rounded-control text-ink text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2 px-4 bg-ink text-paper text-sm font-medium rounded-control hover:opacity-90 transition-none disabled:opacity-50"
          >
            {loading ? 'Signing in...' : 'Sign in'}
          </button>
        </form>

        <div className="mt-6 pt-6 border-t border-river">
          <button
            type="button"
            onClick={handleContinueAsViewer}
            className="text-xs text-slate hover:text-ink hover:underline text-left block"
          >
            Continue as viewer without signing in
          </button>
        </div>
      </div>
    </div>
  );
}

