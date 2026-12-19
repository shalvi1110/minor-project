import React from 'react';
import { Link } from 'react-router-dom';
import { Sun, Moon } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import Logo from '../Logo';

export default function LandingTopBar({ scrolled }) {
  const { theme, toggle } = useTheme();
  return (
    <header
      className={`fixed inset-x-0 top-0 z-30 border-b transition-[background-color,border-color] duration-300 ${
        scrolled
          ? 'border-river bg-paper/75 backdrop-blur-xl'
          : 'border-transparent bg-transparent'
      }`}
    >
      <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between px-5 md:px-10">
        <Link to="/" className="flex items-center gap-3" aria-label="HeatWatch Ahmedabad, home">
          <Logo size={32} />
          <span className="font-heading text-lg font-semibold text-ink">HeatWatch</span>
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-1 sm:flex">
          {[
            ['/dashboard', 'Dashboard'],
            ['/map', 'Risk map'],
            ['/forecast', 'Forecast'],
          ].map(([to, label]) => (
            <Link key={to} to={to} className="btn btn-quiet !text-[13px]">
              {label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggle}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="btn btn-quiet !p-2.5"
          >
            {theme === 'dark' ? <Sun size={17} strokeWidth={1.75} /> : <Moon size={17} strokeWidth={1.75} />}
          </button>
          <Link to="/login" className="btn btn-secondary !px-4 !py-2">
            Sign in
          </Link>
        </div>
      </div>
    </header>
  );
}
