import React, { useMemo, useState } from 'react';
import { useAppStore } from '../store/useAppStore';
import { useTelemetryData } from '../features/telemetry/useTelemetryData';
import { TelemetrySubChart } from './TelemetrySubChart';
import { SessionSelectModal } from './sidebar/SessionSelectModal';
import { ChartToolbar } from './telemetry/ChartToolbar';
import { CustomTooltip } from './telemetry/CustomTooltip';
import { DeltaBrushOverlay } from './telemetry/DeltaBrushOverlay';
import { DeltaMinimapChart } from './telemetry/DeltaMinimapChart';
import { FastDot } from './telemetry/FastDot';
import {
  SUB_CHARTS_CONFIG,
  UNIFIED_CHART_HEIGHT,
  buildAvailableLaps,
  buildReferenceOptions,
  computeSectorBoundaries,
  getLastVisibleChartId,
  mergeLapWithReference,
  processLap,
  zoomMergedData,
} from './telemetry/chartData';

export const TelemetryChart = React.memo(function TelemetryChart() {
  const [activeChart, setActiveChart] = React.useState('speed');
  const [isSelectModalOpen, setIsSelectModalOpen] = useState(false);
  const setIsUserHovering = useAppStore(state => state.setIsUserHovering);
  const setReferenceLapId = useAppStore(state => state.setReferenceLapId);
  const { lapData, referenceData, deltaData, selectedLap, activeRefId, players } = useTelemetryData();

  const availableLaps = useMemo(
    () => buildAvailableLaps(selectedLap, players),
    [selectedLap, players]
  );

  const refOptions = useMemo(
    () => buildReferenceOptions(availableLaps),
    [availableLaps]
  );

  const { data: processedLap, lapTime: currentLapTime } = useMemo(() => processLap(lapData), [lapData]);
  const { data: processedRef } = useMemo(() => processLap(referenceData), [referenceData]);

  const sectorBoundaries = useMemo(
    () => computeSectorBoundaries(selectedLap, currentLapTime),
    [selectedLap, currentLapTime]
  );

  const mergedData = useMemo(
    () => mergeLapWithReference(processedLap, processedRef, deltaData),
    [processedLap, processedRef, deltaData]
  );

  const [brushRange, setBrushRange] = useState(null);
  const [visibleCharts, setVisibleCharts] = useState({
    delta: true,
    speed: true,
    throttle: true,
    brake: true,
    steering: true,
    slip: true,
  });

  const toggleChart = (key) => {
    setVisibleCharts(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const zoomedData = useMemo(
    () => zoomMergedData(mergedData, brushRange),
    [mergedData, brushRange]
  );

  const lastVisibleChartId = useMemo(
    () => getLastVisibleChartId(SUB_CHARTS_CONFIG, visibleCharts),
    [visibleCharts]
  );

  if (!lapData?.length) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <p className="text-brand-10/40 font-mono text-xs tracking-widest">NO TELEMETRY DATA AVAILABLE</p>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col h-full bg-brand-bg min-w-0">
      {/* Controls Header (High Tap Targets for Mobile) */}
      <ChartToolbar
        selectedLap={selectedLap}
        onOpenSelectModal={() => setIsSelectModalOpen(true)}
        refOptions={refOptions}
        activeRefId={activeRefId}
        onReferenceChange={setReferenceLapId}
        brushRange={brushRange}
        onResetZoom={() => setBrushRange(null)}
        visibleCharts={visibleCharts}
        onToggleChart={toggleChart}
      />

      {/* Charts Scroll Container */}
      <div
        className="w-full flex-1 flex flex-col gap-1 overflow-x-hidden overflow-y-auto custom-scrollbar pr-1 min-w-0"
        onMouseEnter={() => setIsUserHovering(true)}
        onMouseLeave={() => setIsUserHovering(false)}
        onTouchStart={() => setIsUserHovering(true)}
        onTouchEnd={() => setIsUserHovering(false)}
      >
        {/* Delta Chart */}
        {visibleCharts.delta && deltaData?.length > 0 && (
          <div
            className="flex-1 flex flex-col relative group min-w-0"
            style={{ minHeight: `${UNIFIED_CHART_HEIGHT}px` }}
          >
            <div className="absolute left-10 top-0 text-[9px] text-brand-10/40 font-bold tracking-widest z-10 group-hover:text-brand-10/80 transition-colors">
              DELTA (s)
            </div>
            <div className="flex-1 mt-2 flex flex-col relative min-h-0">
              <div className="flex-1 min-h-0">
                <DeltaMinimapChart
                  mergedData={mergedData}
                  sectorBoundaries={sectorBoundaries}
                  activeChart={activeChart}
                  onChartActive={setActiveChart}
                />
              </div>
              <div className="h-[20px] shrink-0 mt-1 pointer-events-none [&_.recharts-brush]:pointer-events-auto">
                <DeltaBrushOverlay
                  mergedData={mergedData}
                  setBrushRange={setBrushRange}
                />
              </div>
            </div>
          </div>
        )}

        {/* Chart Configuration Array */}
        {SUB_CHARTS_CONFIG.map(chart => visibleCharts[chart.id] && (
          <TelemetrySubChart
            key={chart.id}
            title={chart.title}
            data={zoomedData}
            chartId={chart.id}
            activeChart={activeChart}
            onChartActive={setActiveChart}
            sectorBoundaries={sectorBoundaries}
            CustomTooltip={CustomTooltip}
            FastDot={FastDot}
            dataKey={chart.dataKey}
            refDataKey={chart.refDataKey}
            stroke={chart.stroke}
            type={chart.type}
            domain={chart.domain}
            tickFormatter={chart.tickFormatter}
            minHeight={UNIFIED_CHART_HEIGHT}
            showXAxis={lastVisibleChartId === chart.id}
            extraAreas={chart.extraAreas}
          />
        ))}

      </div>

      <SessionSelectModal
        isOpen={isSelectModalOpen}
        onClose={() => setIsSelectModalOpen(false)}
      />
    </div>
  );
});
