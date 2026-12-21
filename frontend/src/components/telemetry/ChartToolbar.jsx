import React from 'react';
import { Select, Button } from '@0resuto/ui-kit';
import { Search, ChevronDown } from 'lucide-react';
import { CHART_TOGGLES } from './chartData';

export function ChartToolbar({
  selectedLap,
  onOpenSelectModal,
  refOptions,
  activeRefId,
  onReferenceChange,
  brushRange,
  onResetZoom,
  visibleCharts,
  onToggleChart,
}) {
  return (
    <div className="flex flex-wrap justify-between items-center mb-0 pb-0 border-b-0 flex-none gap-1 min-w-0">
      <div className="flex items-center gap-2 flex-wrap min-h-[38px]">
          {selectedLap ? (
            <button
              type="button"
              onClick={onOpenSelectModal}
              className="flex items-center gap-2 flex-none px-2.5 py-1 rounded-lg bg-brand-60/80 hover:bg-brand-60 border border-brand-10/10 hover:border-brand-30/50 text-brand-10 transition-all cursor-pointer group active:scale-[0.98] shadow-sm"
              title="Select track, session or lap"
            >
              <div className="flex items-center gap-1.5">
                <span className="text-xs sm:text-sm font-bold text-brand-10 flex-none">
                  Lap {selectedLap.lap_number}
                </span>
                <span className="text-[11px] font-mono font-bold text-brand-10/80 flex-none">
                  {selectedLap.lap_time > 0 ? selectedLap.lap_time.toFixed(2) + 's' : 'Outlap'}
                </span>
              </div>
              <ChevronDown size={14} className="text-brand-10/50 group-hover:text-brand-10 transition-colors" />
            </button>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              onClick={onOpenSelectModal}
              rightIcon={<ChevronDown size={14} />}
              className="text-xs font-bold uppercase tracking-wider"
            >
              Select Track & Session
            </Button>
          )}
          {refOptions.length > 0 && (
              <div className="flex items-center gap-1.5 flex-none w-52">
                  <span className="text-xs text-brand-10/60 font-bold flex-none">Ref:</span>
                  <Select
                      size="sm"
                      value={activeRefId || ''}
                      onChange={(val) => onReferenceChange(val ? Number(val) : null)}
                      options={refOptions}
                      placeholder="Select Ref Lap..."
                      className="flex-1 min-w-0"
                  />
              </div>
          )}
      </div>

      {/* Buttons & High-Target Toggles */}
      <div className="flex items-center gap-2 flex-wrap">
        {brushRange && (
          <Button
            variant="glass"
            size="sm"
            leftIcon={<Search size={12} />}
            onClick={onResetZoom}
            className="flex-none"
            title="Reset zoom"
          >
            Reset
          </Button>
        )}

        {/* Toggle Pills */}
        <div className="flex items-center gap-1 flex-none flex-wrap">
          {CHART_TOGGLES.map(c => (
            <Button
              key={c.id}
              variant="ghost"
              size="sm"
              onClick={() => onToggleChart(c.id)}
              className={`px-2 min-w-8 ${visibleCharts[c.id] ? 'font-extrabold' : 'opacity-40 hover:opacity-80'}`}
              title={`Toggle ${c.id} chart`}
            >
              <span className={visibleCharts[c.id] ? c.color : undefined}>{c.label}</span>
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}
