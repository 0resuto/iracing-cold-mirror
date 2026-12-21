import React from 'react';
import { Select } from '@0resuto/ui-kit';

const MAP_MODE_OPTIONS = [
  { value: 'gps', label: 'GPS' },
  { value: 'schematic', label: 'Schematic' },
];

const COLOR_MODE_OPTIONS = [
  { value: 'default', label: 'Default' },
  { value: 'speed', label: 'Speed' },
  { value: 'delta', label: 'Delta' },
];

/**
 * Track map toolbar: map mode (GPS / Schematic) and color mode selectors plus
 * the speed/delta legend when a color mode is active.
 */
export function MapControls({ mapMode, onMapModeChange, colorMode, onColorModeChange }) {
  return (
    <div className="w-full flex justify-between items-center px-2 pt-1 pb-0.5">
      <div className="flex items-center gap-2">
        <Select
          size="sm"
          value={mapMode}
          onChange={onMapModeChange}
          options={MAP_MODE_OPTIONS}
          className="w-28"
        />
        <Select
          size="sm"
          value={colorMode}
          onChange={onColorModeChange}
          options={COLOR_MODE_OPTIONS}
          className="w-28"
        />
      </div>
      {colorMode !== 'default' && (
        <div className="flex items-center gap-2 text-[10px] text-brand-10/80 font-mono">
          {colorMode === 'speed' ? (
            <>
              <span className="text-red-400 font-bold">Slow</span>
              <div className="w-16 h-2 rounded bg-gradient-to-r from-red-500 via-yellow-500 to-green-500"></div>
              <span className="text-green-400 font-bold">Fast</span>
            </>
          ) : (
            <>
              <span className="text-red-400 font-bold">+ Δ</span>
              <div className="w-16 h-2 rounded bg-gradient-to-r from-red-500 via-yellow-500 to-green-500"></div>
              <span className="text-green-400 font-bold">- Δ</span>
            </>
          )}
        </div>
      )}
    </div>
  );
}
