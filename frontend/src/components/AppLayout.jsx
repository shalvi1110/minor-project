import React from 'react';
import { Outlet } from 'react-router-dom';
import NavRail from './NavRail';
import StatusLine from './StatusLine';

export default function AppLayout() {
  return (
    <div className="flex min-h-screen bg-paper text-ink font-sans">
      <NavRail />
      <div className="flex-1 flex flex-col min-w-0">
        <StatusLine />
        <main className="flex-1 p-6 overflow-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

