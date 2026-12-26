import React from 'react';

export function LoadingSkeleton({ lines = 4 }) {
  return (
    <div className="space-y-3 animate-pulse" role="status" aria-label="Loading content">
      {Array.from({ length: lines }).map((_, idx) => (
        <div
          key={idx}
          className={`h-4 rounded bg-slate-200 ${idx === lines - 1 ? 'w-2/3' : 'w-full'}`}
        />
      ))}
      <span className="sr-only">Loading...</span>
    </div>
  );
}
