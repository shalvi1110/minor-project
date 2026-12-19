import React from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import NavRail, { MobileNav } from './NavRail';
import StatusLine from './StatusLine';
import ChatbotWidget from './ChatbotWidget';

export default function AppLayout() {
  const { pathname } = useLocation();
  const fullBleed = pathname === '/map';

  return (
    <div className="flex h-screen overflow-hidden bg-paper text-ink">
      <NavRail />
      <div className="flex min-w-0 flex-1 flex-col">
        <StatusLine />
        <main
          className={`min-h-0 flex-1 ${
            fullBleed ? 'relative overflow-hidden' : 'overflow-y-auto'
          }`}
        >
          {fullBleed ? (
            <div className="fade-in absolute inset-0">
              <Outlet />
            </div>
          ) : (
            <div
              key={pathname}
              className="page-in mx-auto w-full max-w-[1280px] px-5 py-8 md:px-10 md:py-10"
            >
              <Outlet />
            </div>
          )}
        </main>
        <MobileNav />
      </div>
      <ChatbotWidget />
    </div>
  );
}
