import React from 'react';

/**
 * Dynamic map scale bar (top-left HUD) shown in GPS mode.
 */
export function ScaleBarOverlay({ info }) {
  if (!info) return null;
  return (
    <div className="absolute top-1 left-2 pointer-events-none flex flex-col items-start select-none z-10">
      <span className="text-[10px] font-bold text-slate-200 leading-none mb-1">{info.label}</span>
      <div
        className="h-1 bg-white/40 rounded-xs flex items-center justify-between"
        style={{ width: `${info.widthPx}px` }}
      >
        <div className="w-0.5 h-2.5 bg-brand-30 -ml-0.5 rounded-full"></div>
        <div className="w-0.5 h-2.5 bg-brand-30 -mr-0.5 rounded-full"></div>
      </div>
    </div>
  );
}

/**
 * Track name badge shown in schematic mode.
 */
export function SchematicModeBadge({ label }) {
  return (
    <div className="absolute top-3 left-3 bg-brand-bg/90 backdrop-blur-md border border-brand-60 px-3 py-1.5 rounded-md text-[10px] text-brand-10/80 font-mono shadow-md pointer-events-none z-10">
      {label || 'Schematic Map'}
    </div>
  );
}
