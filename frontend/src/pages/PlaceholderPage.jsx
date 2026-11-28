import React from 'react';

export default function PlaceholderPage({ title, description }) {
  return (
    <div className="space-y-2">
      <h1 className="font-heading text-2xl font-semibold text-ink">{title}</h1>
      {description && <p className="text-sm text-slate">{description}</p>}
    </div>
  );
}

