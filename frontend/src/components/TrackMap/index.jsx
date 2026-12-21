import React, { useMemo, useState } from 'react';
import { useAppStore } from '../../store/useAppStore';
import { useTelemetryData } from '../../features/telemetry/useTelemetryData';
import { useTrackQuery } from '../../api/queries';
import { ProgressBar } from '@0resuto/ui-kit';
import { buildTrackScene } from '../../utils/trackScene';
import { buildColorSegments } from './colorSegments';
import { useCarPosition } from './useCarPosition';
import { getPathBounds, createTrackSampler } from '../../features/tracks/trackGeometry';
import { MapControls } from './MapControls';
import { TrackMapScene } from './TrackMapScene';
import { useTrackMapZoom } from './useTrackMapZoom';
import {
  extractGpsPoints,
  resolvePrimaryCar,
  resolveReferenceCar,
  computeSectorBoundaries,
  computeTurnMarkers,
  computeUnderlayTransform,
  resolveSchematicCarState,
  resolveSchematicRefCarState,
  computeHoverProgress,
} from './mapGeometry';
import { computeScaleBarInfo } from './mapScale';

export const TrackMap = React.memo(function TrackMap() {
  const [colorMode, setColorMode] = useState('default');
  const [mapMode, setMapMode] = useState('gps'); // 'gps' | 'schematic'
  const hoveredData = useAppStore((state) => state.hoveredData);
  const { lapData, referenceData, deltaData, selectedLap, isLive, currentSession } = useTelemetryData();
  const lapTime = selectedLap ? selectedLap.lap_time : null;

  const trackName = currentSession?.track_name || selectedLap?.track_name || (lapData && lapData[0]?.track_name) || null;
  const { data: trackDef } = useTrackQuery(trackName);

  const refGpsPoints = useMemo(() => extractGpsPoints(referenceData), [referenceData]);
  const lapGpsPoints = useMemo(() => extractGpsPoints(lapData), [lapData]);

  const svgData = useMemo(() => {
    return buildTrackScene({
      refGpsPoints,
      lapGpsPoints,
      trackWidthM: trackDef?.track_width_m,
      isLive,
    });
  }, [refGpsPoints, lapGpsPoints, trackDef, isLive]);

  // Resolve current + previous lap point for the primary car
  const resolvedCar = useMemo(
    () => resolvePrimaryCar(lapData, hoveredData, svgData),
    [hoveredData, lapData, svgData]
  );
  const carState = useCarPosition(resolvedCar?.currentData, resolvedCar?.prevData, svgData, refGpsPoints);

  // Resolve current + previous reference point for the ghost car
  const resolvedRefCar = useMemo(
    () => resolveReferenceCar(referenceData, hoveredData, svgData),
    [hoveredData, referenceData, svgData]
  );
  const refCarState = useCarPosition(resolvedRefCar?.currentData, resolvedRefCar?.prevData, svgData, refGpsPoints);

  const trackBounds = useMemo(() => {
    return trackDef?.svg_path ? getPathBounds(trackDef.svg_path) : null;
  }, [trackDef]);

  const trackSampler = useMemo(() => {
    return trackDef ? createTrackSampler(trackDef) : null;
  }, [trackDef]);

  const schematicCarState = useMemo(
    () => resolveSchematicCarState(trackSampler, hoveredData, lapData),
    [trackSampler, hoveredData, lapData]
  );

  const schematicRefCarState = useMemo(
    () => resolveSchematicRefCarState(trackSampler, referenceData, hoveredData, lapData),
    [trackSampler, referenceData, hoveredData, lapData]
  );

  const underlayTransform = useMemo(
    () => computeUnderlayTransform({ trackDef, trackSampler, svgData, lapGpsPoints }),
    [trackDef, trackSampler, svgData, lapGpsPoints]
  );

  const sectorBoundaries = useMemo(
    () => computeSectorBoundaries(selectedLap, lapData, svgData),
    [selectedLap, lapData, svgData]
  );

  const turnMarkers = useMemo(
    () => computeTurnMarkers(trackDef, lapData, svgData),
    [trackDef, lapData, svgData]
  );

  const lapSegments = useMemo(() => {
    return buildColorSegments({ colorMode, lapGpsPoints, svgData, deltaData });
  }, [colorMode, lapGpsPoints, svgData, deltaData]);

  const { svgRef, gRef, containerRef, zoomK, containerWidth, handleMapModeChange } = useTrackMapZoom({
    svgData,
    isLive,
    mapMode,
    setMapMode,
    trackBounds,
    carState,
  });

  const { progress, displayTime } = computeHoverProgress({ hoveredData, lapData, lapTime });

  // Compute dynamic scale bar (e.g. 25m, 50m, 100m, 250m) based on current zoom and track projection
  const scaleBarInfo = useMemo(
    () => computeScaleBarInfo({ svgData, zoomK, containerWidth }),
    [svgData, zoomK, containerWidth]
  );

  return (
    <div className="flex flex-col items-center h-full">
      <MapControls
        mapMode={mapMode}
        onMapModeChange={handleMapModeChange}
        colorMode={colorMode}
        onColorModeChange={setColorMode}
      />

      <div ref={containerRef} className="flex-1 w-full relative overflow-hidden mt-1 bg-brand-bg-deep rounded-xl border border-white/10 shadow-inner">
        {isLive && (!lapData || lapData.length === 0) ? (
          <div className="w-full h-full flex flex-col items-center justify-center text-brand-10/40 gap-4">
            <ProgressBar value={100} pulse size="sm" className="w-40" />
            <span>Waiting for live GPS data...</span>
          </div>
        ) : (!isLive && (lapTime === undefined || lapTime === null)) ? (
          <div className="w-full h-full flex items-center justify-center text-brand-10/60 text-sm font-mono tracking-widest">
            Select a lap to view map
          </div>
        ) : (svgData || (mapMode === 'schematic' && trackBounds)) ? (
          <TrackMapScene
            svgRef={svgRef}
            gRef={gRef}
            mapMode={mapMode}
            colorMode={colorMode}
            svgData={svgData}
            trackDef={trackDef}
            trackBounds={trackBounds}
            underlayTransform={underlayTransform}
            lapSegments={lapSegments}
            sectorBoundaries={sectorBoundaries}
            turnMarkers={turnMarkers}
            scaleBarInfo={scaleBarInfo}
            carState={carState}
            refCarState={refCarState}
            schematicCarState={schematicCarState}
            schematicRefCarState={schematicRefCarState}
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center text-brand-10/60 text-sm font-mono tracking-widest text-center px-4">
            <span className="text-accent-red mb-2">Track data is missing</span>
            <span className="text-xs">No GPS or centerline map available for this track</span>
          </div>
        )}
      </div>

      <div className="mt-2 text-xs text-brand-10/60 text-center font-mono font-bold px-3 py-1 rounded-full">
        Progress: {(progress * 100).toFixed(1)}% <span className="mx-2 text-brand-10/40">|</span> <span className="text-xs">Time: {displayTime.toFixed(1)}s / {lapTime ? lapTime.toFixed(1) : '0.0'}s</span>
      </div>
    </div>
  );
});
