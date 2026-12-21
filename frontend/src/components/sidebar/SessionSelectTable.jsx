import React from 'react';
import { Button, Badge } from '@0resuto/ui-kit';
import { MapPin, Zap } from 'lucide-react';
import { formatLapTime } from './utils';
import { getSessionRowMeta } from './sessionSelectUtils';

export function SessionSelectTable({
  sessions,
  activeSessionId,
  selectedLap,
  onSelectSession,
  onSelectBestLap
}) {
  return (
    /* Left Column: Sessions Master Table */
    <div className="w-1/2 min-w-0 min-h-0 flex flex-col rounded-xl border border-brand-10/10 bg-brand-bg-deep/30 overflow-hidden">
      <div className="px-3 py-2 border-b border-brand-10/10 flex items-center justify-between flex-none bg-black/20 shrink-0">
        <span className="text-xs font-bold text-brand-10/80 uppercase tracking-wider">
          Recorded Sessions
        </span>
        <span className="text-[10px] font-mono text-brand-10/50 flex-none">
          {sessions.length} Sessions
        </span>
      </div>

      <div className="flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden custom-scrollbar overscroll-contain">
        {sessions.length === 0 ? (
          <div className="p-8 text-center text-xs text-brand-10/40">
            No matching sessions found. Try adjusting your search or filters.
          </div>
        ) : (
          <table className="w-full table-fixed text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-brand-bg-deep border-b border-brand-10/10 text-[10px] font-mono text-brand-10/40 uppercase tracking-wider select-none z-10">
              <tr>
                <th className="py-2 px-3 w-[30%]">Track</th>
                <th className="py-2 px-2 w-[26%]">Driver / Car</th>
                <th className="py-2 px-2 w-[16%]">Date</th>
                <th className="py-2 px-2 w-[8%] text-center">Laps</th>
                <th className="py-2 px-2 w-[11%] text-right">Best Lap</th>
                <th className="py-2 px-3 w-[9%] text-center">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-10/5">
              {sessions.map(session => {
                const { isActive, hasCurrentLap } = getSessionRowMeta(session, activeSessionId, selectedLap);

                return (
                  <tr
                    key={session.id}
                    onClick={() => onSelectSession(session.id)}
                    className={`cursor-pointer transition-colors border-l-2 ${
                      isActive
                        ? 'bg-brand-30/20 text-brand-10 font-medium border-brand-30'
                        : 'border-transparent hover:bg-brand-10/5 text-brand-10/80'
                    }`}
                  >
                    <td className="py-2.5 px-3 min-w-0 truncate">
                      <div className="flex items-center gap-1.5 min-w-0 truncate">
                        <MapPin size={13} className={isActive ? 'text-brand-30 shrink-0' : 'text-brand-10/40 shrink-0'} />
                        <span className="truncate font-semibold text-brand-10 text-xs" title={session.trackName}>
                          {session.trackName}
                        </span>
                        {hasCurrentLap && (
                          <Badge color="brand" size="sm" className="text-[9px] py-0 px-1 font-mono shrink-0">
                            ACTIVE
                          </Badge>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 min-w-0 truncate">
                      <div className="flex flex-col min-w-0 truncate">
                        <span className="truncate font-medium text-xs text-brand-10/90" title={session.playerName}>
                          {session.playerName}
                        </span>
                        <span className="truncate text-[10px] text-brand-10/50 font-mono" title={session.carName}>
                          {session.carName}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-2 font-mono text-[11px] text-brand-10/60 whitespace-nowrap truncate">
                      {session.date}
                    </td>
                    <td className="py-2.5 px-2 text-center font-mono text-xs text-brand-10/70 whitespace-nowrap">
                      {session.validLapsCount}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono font-bold text-xs whitespace-nowrap">
                      {session.bestTime ? (
                        <span className="text-purple-300">
                          {formatLapTime(session.bestTime)}
                        </span>
                      ) : (
                        <span className="text-brand-10/30">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-center whitespace-nowrap">
                      {session.bestLap && (
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={(e) => onSelectBestLap(session, e)}
                          leftIcon={<Zap size={11} className="text-amber-400" />}
                          title="Load fastest lap directly"
                          className="text-[10px] h-6 px-2 py-0 text-brand-10/70 hover:text-brand-10 border border-brand-10/10 hover:border-brand-30/40"
                        >
                          Best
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
