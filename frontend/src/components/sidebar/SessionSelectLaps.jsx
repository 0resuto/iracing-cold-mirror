import React from 'react';
import { Button, Badge } from '@0resuto/ui-kit';
import { Check } from 'lucide-react';
import { formatLapTime } from './utils';
import { getLapRowMeta, getLapLabel } from './sessionSelectUtils';

export function SessionSelectLaps({
  activeSession,
  laps,
  selectedLap,
  onSelectLap
}) {
  return (
    /* Right Column: Laps Detail Table */
    <div className="w-1/2 min-w-0 min-h-0 flex flex-col rounded-xl border border-brand-10/10 bg-brand-bg-deep/30 overflow-hidden">
      <div className="px-3 py-2 border-b border-brand-10/10 flex items-center justify-between flex-none bg-black/20 shrink-0">
        <div className="flex items-center gap-2 truncate">
          <span className="text-xs font-bold text-brand-10/80 uppercase tracking-wider">
            Laps in Session
          </span>
          {activeSession && (
            <span className="text-[11px] text-brand-30 font-medium truncate">
              ({activeSession.trackName})
            </span>
          )}
        </div>
        <span className="text-[10px] font-mono text-brand-10/50 flex-none">
          {laps.length} Laps
        </span>
      </div>

      <div className="flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden custom-scrollbar overscroll-contain">
        {!activeSession ? (
          <div className="p-8 text-center text-xs text-brand-10/40">
            Select a session from the table to view its laps.
          </div>
        ) : laps.length === 0 ? (
          <div className="p-8 text-center text-xs text-brand-10/40">
            No valid laps recorded in this session.
          </div>
        ) : (
          <table className="w-full table-fixed text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-brand-bg-deep border-b border-brand-10/10 text-[10px] font-mono text-brand-10/40 uppercase tracking-wider select-none z-10">
              <tr>
                <th className="py-2 px-3 w-[22%]">Lap</th>
                <th className="py-2 px-2 w-[20%] text-right">Time</th>
                <th className="py-2 px-2 w-[18%] text-right">Delta</th>
                <th className="py-2 px-2 w-[24%] text-center">Sectors</th>
                <th className="py-2 px-3 w-[16%] text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-10/5">
              {laps.map(lap => {
                const { isSelected, isBest, isOutlap, delta } = getLapRowMeta(lap, activeSession, selectedLap);

                return (
                  <tr
                    key={lap.id}
                    onClick={() => onSelectLap(lap, activeSession)}
                    className={`cursor-pointer transition-colors border-l-2 ${
                      isSelected
                        ? 'bg-brand-30/20 text-brand-10 font-bold border-brand-30'
                        : isOutlap
                        ? 'border-transparent text-brand-10/40 hover:bg-brand-10/5'
                        : 'border-transparent hover:bg-brand-10/5 text-brand-10/90'
                    }`}
                  >
                    <td className="py-2.5 px-3 min-w-0 truncate">
                      <div className="flex items-center gap-1.5 min-w-0 truncate">
                        <span className="font-semibold text-xs truncate">
                          {getLapLabel(lap)}
                        </span>
                        {isBest && (
                          <Badge color="purple" active size="sm" className="text-[9px] py-0 px-1 font-mono shrink-0">
                            BEST
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-bold text-xs whitespace-nowrap">
                      <span className={isBest ? 'text-purple-300' : 'text-brand-10'}>
                        {formatLapTime(lap.lap_time)}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono text-[11px] whitespace-nowrap">
                      {isOutlap ? (
                        <span className="text-brand-10/30">—</span>
                      ) : isBest ? (
                        <span className="text-purple-400 font-bold">0.00s</span>
                      ) : delta !== null ? (
                        <span className="text-amber-400">+{delta.toFixed(2)}s</span>
                      ) : (
                        <span className="text-brand-10/30">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-2 text-center whitespace-nowrap">
                      {lap.sectors && lap.sectors.length > 0 ? (
                        <div className="flex items-center justify-center gap-1">
                          {lap.sectors.slice(0, 3).map((s, idx) => (
                            <span
                              key={s.id || idx}
                              className="text-[9px] font-mono px-1 py-0.5 rounded bg-black/40 text-brand-10/60"
                              title={`Sector ${s.sector_number}: ${typeof s.sector_time === 'number' ? s.sector_time.toFixed(2) : '—'}s`}
                            >
                              {typeof s.sector_time === 'number' ? s.sector_time.toFixed(1) : '—'}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[10px] text-brand-10/30 font-mono">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      {isSelected ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono text-brand-30 font-bold px-2 py-0.5 rounded bg-brand-30/15">
                          <Check size={11} /> Loaded
                        </span>
                      ) : (
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectLap(lap, activeSession);
                          }}
                          className="text-[10px] h-6 px-2 py-0 text-brand-10/70 hover:text-brand-10 border border-brand-10/10 hover:border-brand-30/40"
                        >
                          Select
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
