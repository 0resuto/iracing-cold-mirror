import React from 'react';
import { Button, Badge } from '@0resuto/ui-kit';
import { MapPin, Zap, ChevronRight, ArrowLeft } from 'lucide-react';
import { formatLapTime } from './utils';
import {
  MOBILE_STEPS,
  getLapRowMeta,
  getLapLabel,
  sessionHasCurrentLap
} from './sessionSelectUtils';

export function SessionSelectMobile({
  mobileStep,
  sessions,
  activeSession,
  activeLaps,
  selectedLap,
  onSelectSession,
  onBack,
  onSelectLap,
  onSelectBestLap
}) {
  return (
    /* MOBILE VIEW (2-Step Drill-Down Flow) */
    <div className="md:hidden flex flex-col flex-1 min-h-0 overflow-hidden rounded-xl border border-brand-10/10 bg-brand-bg-deep/30">

      {/* Step 1: Sessions Card List */}
      {mobileStep === MOBILE_STEPS.SESSIONS && (
        <div className="flex flex-col flex-1 min-h-0">
          <div className="px-3 py-2 border-b border-brand-10/10 flex items-center justify-between flex-none bg-black/20">
            <span className="text-xs font-bold text-brand-10/80 uppercase tracking-wider">
              Sessions ({sessions.length})
            </span>
            <span className="text-[10px] text-brand-10/40">Tap session to see laps</span>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-2 flex flex-col gap-2 custom-scrollbar overscroll-contain">
            {sessions.length === 0 ? (
              <div className="p-6 text-center text-xs text-brand-10/40">
                No matching sessions found.
              </div>
            ) : (
              sessions.map(session => {
                const hasCurrentLap = sessionHasCurrentLap(session, selectedLap);

                return (
                  <div
                    key={session.id}
                    onClick={() => onSelectSession(session.id)}
                    className="p-3 rounded-lg border border-brand-10/10 bg-black/30 hover:bg-black/50 transition-colors flex flex-col gap-1.5 cursor-pointer active:scale-[0.99]"
                  >
                    {/* Line 1: Track & Best Lap */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 truncate">
                        <MapPin size={13} className="text-brand-30 flex-none" />
                        <span className="font-bold text-xs text-brand-10 truncate">{session.trackName}</span>
                        {hasCurrentLap && (
                          <Badge color="brand" size="sm" className="text-[9px] py-0 px-1">ACTIVE</Badge>
                        )}
                      </div>
                      {session.bestTime && (
                        <span className="font-mono font-bold text-xs text-purple-300 flex-none">
                          {formatLapTime(session.bestTime)} ★
                        </span>
                      )}
                    </div>

                    {/* Line 2: Driver, Car, Date */}
                    <div className="flex items-center justify-between text-[11px] text-brand-10/60 truncate">
                      <span className="truncate">{session.playerName} · {session.carName}</span>
                      <span className="font-mono text-[10px] text-brand-10/40 flex-none ml-2">{session.date}</span>
                    </div>

                    {/* Line 3: Actions & Lap Count */}
                    <div className="flex items-center justify-between pt-1 border-t border-brand-10/5">
                      <span className="text-[10px] font-mono text-brand-10/50">
                        {session.validLapsCount} recorded laps
                      </span>
                      <div className="flex items-center gap-1.5">
                        {session.bestLap && (
                          <Button
                            variant="secondary"
                            size="xs"
                            onClick={(e) => onSelectBestLap(session, e)}
                            leftIcon={<Zap size={11} className="text-amber-400" />}
                            className="text-[10px] h-6 px-2"
                          >
                            Best
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="xs"
                          rightIcon={<ChevronRight size={12} />}
                          className="text-[10px] h-6 px-2 text-brand-30"
                        >
                          Laps
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Step 2: Laps List for Selected Session */}
      {mobileStep === MOBILE_STEPS.LAPS && (
        <div className="flex flex-col flex-1 min-h-0">
          {/* Header with Back Button */}
          <div className="px-3 py-2 border-b border-brand-10/10 flex items-center justify-between flex-none bg-black/30">
            <Button
              variant="ghost"
              size="xs"
              onClick={onBack}
              leftIcon={<ArrowLeft size={13} />}
              className="text-xs h-7 px-2 text-brand-10/80 hover:text-brand-10"
            >
              Sessions
            </Button>
            {activeSession && (
              <span className="text-xs font-bold text-brand-10 truncate px-2">
                {activeSession.trackName}
              </span>
            )}
            <span className="text-[10px] font-mono text-brand-10/50 flex-none">
              {activeLaps.length} Laps
            </span>
          </div>

          {/* Laps List */}
          <div className="flex-1 min-h-0 overflow-y-auto p-2 flex flex-col gap-1.5 custom-scrollbar overscroll-contain">
            {activeLaps.length === 0 ? (
              <div className="p-6 text-center text-xs text-brand-10/40">
                No laps in this session.
              </div>
            ) : (
              activeLaps.map(lap => {
                const { isSelected, isBest, isOutlap, delta } = getLapRowMeta(lap, activeSession, selectedLap);

                return (
                  <div
                    key={lap.id}
                    onClick={() => onSelectLap(lap, activeSession)}
                    className={`p-2.5 rounded-lg border transition-colors flex flex-col gap-1 cursor-pointer active:scale-[0.99] ${
                      isSelected
                        ? 'bg-brand-30/20 border-brand-30/60 text-brand-10'
                        : 'bg-black/30 border-brand-10/10 hover:bg-black/50 text-brand-10/80'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="font-bold text-xs">
                          {getLapLabel(lap)}
                        </span>
                        {isBest && (
                          <Badge color="purple" active size="sm" className="text-[9px] py-0 px-1 font-mono">
                            BEST
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`font-mono font-bold text-xs ${isBest ? 'text-purple-300' : 'text-brand-10'}`}>
                          {formatLapTime(lap.lap_time)}
                        </span>
                        {!isOutlap && delta !== null && delta > 0 && (
                          <span className="text-[10px] font-mono text-amber-400">
                            +{delta.toFixed(2)}s
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Sectors micro-bar */}
                    {lap.sectors && lap.sectors.length > 0 && (
                      <div className="flex items-center gap-1.5 pt-1 text-[10px] font-mono text-brand-10/50">
                        {lap.sectors.slice(0, 3).map((s, idx) => (
                          <span key={s.id || idx} className="bg-black/40 px-1 py-0.5 rounded">
                            S{s.sector_number}: {s.sector_time.toFixed(2)}s
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
