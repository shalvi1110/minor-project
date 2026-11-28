import React from 'react';
import { NavLink, Link, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Map,
  Calendar,
  Bell,
  Cpu,
  SlidersHorizontal,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/map', label: 'Risk map', icon: Map },
  { to: '/forecast', label: 'Forecast', icon: Calendar },
  { to: '/alerts', label: 'Alerts', icon: Bell },
  { to: '/model', label: 'Model', icon: Cpu },
  { to: '/whatif', label: 'What-if', icon: SlidersHorizontal },
];

export default function NavRail() {
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();

  const handleSignOut = () => {
    logout();
    navigate('/login');
  };

  return (
    <aside className="w-[200px] shrink-0 min-h-screen bg-paper border-r border-river flex flex-col justify-between select-none">
      <div>
        <div className="p-4 border-b border-river">
          <span className="font-heading font-semibold text-ink text-base block">
            HeatWatch
          </span>
          <span className="text-xs text-slate block">
            Ahmedabad
          </span>
        </div>

        <nav className="py-2 flex flex-col">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 px-4 py-2.5 text-sm transition-none border-l-2 ${
                    isActive
                      ? 'border-ink text-ink font-medium'
                      : 'border-transparent text-slate hover:text-ink'
                  }`
                }
              >
                <Icon size={18} strokeWidth={1.75} className="shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>

      <div className="p-4 border-t border-river text-xs text-slate space-y-2">
        {isAuthenticated && user ? (
          <div>
            <div className="text-ink font-medium truncate">{user.username}</div>
            <div className="text-slate capitalize">{user.role}</div>
            <button
              type="button"
              onClick={handleSignOut}
              className="mt-2 text-ink hover:underline text-xs block text-left"
            >
              Sign out
            </button>
          </div>
        ) : (
          <div>
            <div className="text-slate">Viewer mode</div>
            <Link
              to="/login"
              className="mt-2 text-ink hover:underline text-xs block"
            >
              Sign in
            </Link>
          </div>
        )}
      </div>
    </aside>
  );
}

