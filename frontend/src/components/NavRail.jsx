import React from 'react';
import { NavLink, Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Map,
  Calendar,
  Bell,
  SlidersHorizontal,
  LogIn,
  LogOut,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import Logo from './Logo';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/map', label: 'Risk map', icon: Map },
  { to: '/forecast', label: 'Forecast', icon: Calendar },
  { to: '/alerts', label: 'Alerts', icon: Bell },
  { to: '/whatif', label: 'What-if', icon: SlidersHorizontal },
];

const ITEM_H = 44;
const ITEM_GAP = 4;

function activeIndex(pathname) {
  return NAV_ITEMS.findIndex((item) =>
    item.to === '/dashboard' ? pathname === '/dashboard' : pathname.startsWith(item.to),
  );
}

export default function NavRail() {
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const idx = activeIndex(pathname);

  const handleSignOut = () => {
    logout();
    navigate('/login');
  };

  return (
    <aside className="hidden md:flex w-[232px] shrink-0 flex-col justify-between border-r border-river bg-panel/60 select-none">
      <div>
        <Link to="/" className="flex items-center gap-3 px-5 pt-6 pb-7">
          <Logo size={34} />
          <span>
            <span className="block font-heading text-lg font-semibold leading-tight text-ink">
              HeatWatch
            </span>
            <span className="block text-xs text-slate">Ahmedabad</span>
          </span>
        </Link>

        <nav className="relative px-3" aria-label="Main">
          {/* Single pill that glides to the active item */}
          <span
            aria-hidden="true"
            className="absolute left-3 right-3 top-0 rounded-control border border-river bg-raise transition-[transform,opacity] duration-300 ease-emphasized"
            style={{
              height: ITEM_H,
              transform: `translateY(${Math.max(idx, 0) * (ITEM_H + ITEM_GAP)}px)`,
              opacity: idx >= 0 ? 1 : 0,
            }}
          />
          <span
            aria-hidden="true"
            className="absolute left-3 top-0 w-[3px] rounded-full bg-ink transition-[transform,opacity] duration-300 ease-emphasized"
            style={{
              height: 20,
              marginTop: (ITEM_H - 20) / 2,
              marginLeft: -1,
              transform: `translateY(${Math.max(idx, 0) * (ITEM_H + ITEM_GAP)}px)`,
              opacity: idx >= 0 ? 1 : 0,
            }}
          />
          <div className="relative flex flex-col" style={{ gap: ITEM_GAP }}>
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to === '/dashboard'}
                  style={{ height: ITEM_H }}
                  className={({ isActive }) =>
                    `flex items-center gap-3 rounded-control px-4 text-sm transition-colors duration-200 ${
                      isActive
                        ? 'font-medium text-ink'
                        : 'text-slate hover:text-ink'
                    }`
                  }
                >
                  <Icon size={18} strokeWidth={1.75} className="shrink-0" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </div>
        </nav>
      </div>

      <div className="border-t border-river p-4">
        {isAuthenticated && user ? (
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-river bg-raise font-heading text-sm font-semibold text-ink">
              {user.username?.[0]?.toUpperCase() || '?'}
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium text-ink">
                {user.username}
              </div>
              <div className="text-xs capitalize text-slate">{user.role}</div>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sign out"
              className="btn btn-quiet !p-2"
            >
              <LogOut size={16} strokeWidth={1.75} />
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm text-ink">Viewer mode</div>
              <div className="text-xs text-slate">Read-only access</div>
            </div>
            <Link to="/login" className="btn btn-secondary !px-3 !py-1.5">
              <LogIn size={15} strokeWidth={1.75} />
              Sign in
            </Link>
          </div>
        )}
      </div>
    </aside>
  );
}

export function MobileNav() {
  return (
    <nav
      aria-label="Main"
      className="md:hidden flex shrink-0 items-stretch justify-around border-t border-river bg-panel/95 backdrop-blur-xl pb-[env(safe-area-inset-bottom)]"
    >
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) =>
              `flex flex-1 flex-col items-center gap-1 py-2.5 text-[10px] transition-colors duration-200 ${
                isActive ? 'font-medium text-ink' : 'text-slate'
              }`
            }
          >
            <Icon size={19} strokeWidth={1.75} />
            <span>{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}
